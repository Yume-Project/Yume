import { setDefaultResultOrder } from "node:dns";
setDefaultResultOrder("ipv4first");
import "dotenv/config";
import { loadDictionary } from "@scriptin/jmdict-simplified-loader";
import * as deepl from "deepl-node";
import { prisma } from "../src/lib/prisma.js";

const DEEPL_KEY = process.env.DEEPL_AUTH_KEY;
if (!DEEPL_KEY) throw new Error("Missing DEEPL_AUTH_KEY");
const translator = new deepl.DeepLClient(DEEPL_KEY, {
  maxRetries: 1,
  minTimeout: 3000,
});

const JMDICT_PATH = process.env.JMDICT_PATH ?? "./jmdict-eng.json";
const LIMIT = Number(process.env.IMPORT_LIMIT ?? Infinity);
const BATCH_SIZE = 25;

// Rate limit DeepL Free tier: ~5-6 req/s thực tế (không phải 10 như doc).
// 700ms/batch = 1.4 req/s, an toàn.
const MIN_BATCH_INTERVAL_MS = 700;
const MAX_RETRIES = 5;
const RETRY_BASE_MS = 3000; // 3s, 6s, 12s, 24s, 48s

const SINGLE_CHAR_SKIP =
  /^[\u3000-\u303F\u309B-\u309F\u30FB-\u30FF\u25A0-\u25FF\uFF01-\uFF60]$/;
const PLACEHOLDER_RE = /^[_\-–—\u2010-\u2015\u30FC\s]*$/;

type JMdictEntry = {
  id: string;
  kanji?: { text: string }[];
  kana: { text: string; common?: boolean }[];
  sense: {
    partOfSpeech: string[];
    gloss: { lang: string; text: string }[];
  }[];
};

type PendingTranslation = {
  japanese: string;
  english: string;
  senseIds: number[];
};

let lastBatchTime = 0;

async function translateBatch(items: PendingTranslation[]): Promise<string[]> {
  if (items.length === 0) return [];

  // Rate limit: đảm bảo tối thiểu MIN_BATCH_INTERVAL_MS giữa 2 call DeepL.
  const wait = Math.max(
    0,
    MIN_BATCH_INTERVAL_MS - (Date.now() - lastBatchTime),
  );
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));

  const texts = items.map((it) => `${it.japanese}: ${it.english}`);
  const t = Date.now();

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    lastBatchTime = Date.now();
    try {
      const r = await translator.translateText(texts, "en", "vi");
      console.log(
        `  chunk ${items.length} OK in ${Date.now() - t}ms (attempt ${attempt + 1})`,
      );
      return r.map((res) => {
        const idx = res.text.indexOf(":");
        return idx > 0 ? res.text.slice(idx + 1).trim() : res.text;
      });
    } catch (err: unknown) {
      const httpStatus = (err as { httpStatusCode?: number }).httpStatusCode;
      if (httpStatus === 429 && attempt < MAX_RETRIES) {
        const backoff = RETRY_BASE_MS * Math.pow(2, attempt);
        console.log(
          `  429 rate limit, retry ${attempt + 1}/${MAX_RETRIES} in ${backoff}ms`,
        );
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }
      throw err;
    }
  }
  throw new Error("DeepL max retries exceeded");
}

async function main() {
  let processed = 0;
  let scanned = 0;
  let skippedPlaceholder = 0;
  let skippedSpecialChar = 0;
  let failedBatches = 0;
  const pendingTranslations = new Map<string, PendingTranslation>();

  async function flushTranslations() {
    if (pendingTranslations.size === 0) return;

    const entries = [...pendingTranslations.entries()];
    console.log(`Translating ${entries.length} glosses...`);

    const CHUNK = 25;
    for (let i = 0; i < entries.length; i += CHUNK) {
      const slice = entries.slice(i, i + CHUNK);
      try {
        const translations = await translateBatch(slice.map(([, p]) => p));

        for (let j = 0; j < slice.length; j++) {
          const [key, pending] = slice[j];
          const viText = translations[j]?.trim();

          if (!viText || PLACEHOLDER_RE.test(viText)) {
            skippedPlaceholder++;
            pendingTranslations.delete(key);
            continue;
          }

          for (const senseId of pending.senseIds) {
            await prisma.gloss.create({
              data: { senseId, lang: "vi", text: viText, source: "mt" },
            });
          }
          pendingTranslations.delete(key);
        }
      } catch (err) {
        failedBatches++;
        console.error(
          `  batch ${i} FAILED after retries: ${(err as Error).message}`,
        );
        // Giữ entries trong pendingTranslations — lần flush sau sẽ retry.
        // Nhưng phải ngắt vòng lặp để không spam tiếp 429.
        break;
      }
    }
  }

  async function handleEntry(entry: JMdictEntry) {
    scanned++;
    if (scanned % 10000 === 0) {
      console.log(
        `  scanned ${scanned} (processed ${processed}, skipped char=${skippedSpecialChar}, placeholder=${skippedPlaceholder}, failed batches=${failedBatches})`,
      );
    }

    if (processed >= LIMIT) return;

    const existing = await prisma.word.findUnique({
      where: { externalId: entry.id },
      select: {
        id: true,
        text: true,
        senses: { select: { id: true }, take: 1 },
      },
    });
    if (existing && existing.senses.length > 0) return;
    processed++;

    const word =
      existing ??
      (await prisma.word.create({
        data: {
          externalId: entry.id,
          text: entry.kanji?.[0]?.text ?? entry.kana[0].text,
        },
      }));

    const skipMT = word.text.length === 1 && SINGLE_CHAR_SKIP.test(word.text);
    if (skipMT) skippedSpecialChar++;

    for (const kana of entry.kana) {
      await prisma.reading.upsert({
        where: { wordId_kana: { wordId: word.id, kana: kana.text } },
        create: {
          wordId: word.id,
          kana: kana.text,
          isPrimary: kana.common ?? false,
        },
        update: {},
      });
    }

    for (let i = 0; i < entry.sense.length; i++) {
      const sense = entry.sense[i];
      const createdSense = await prisma.sense.create({
        data: {
          wordId: word.id,
          partOfSpeech: sense.partOfSpeech,
          position: i + 1,
        },
      });

      for (const gloss of sense.gloss) {
        if (gloss.lang !== "eng") continue;

        await prisma.gloss.create({
          data: {
            senseId: createdSense.id,
            lang: "eng",
            text: gloss.text,
            source: "jmdict",
          },
        });

        if (skipMT) continue;

        const key = `${word.text}|${gloss.text}`;
        const pending = pendingTranslations.get(key);
        if (pending) {
          pending.senseIds.push(createdSense.id);
        } else {
          pendingTranslations.set(key, {
            japanese: word.text,
            english: gloss.text,
            senseIds: [createdSense.id],
          });
        }
      }
    }

    if (pendingTranslations.size >= BATCH_SIZE) {
      await flushTranslations();
    }

    if (processed % 100 === 0) {
      console.log(
        `Processed ${processed} entries, pending: ${pendingTranslations.size}`,
      );
    }
  }

  await new Promise<void>((resolve, reject) => {
    let queue: Promise<void> = Promise.resolve();
    let failed = false;
    let enqueued = 0;
    const enqueueCap = LIMIT === Infinity ? Infinity : LIMIT;

    const loader = loadDictionary("jmdict", JMDICT_PATH);

    loader.parser.on("error", (err: Error) => {
      failed = true;
      reject(err);
    });

    loader
      .onEntry((entry: JMdictEntry) => {
        if (failed) return;
        if (enqueued >= enqueueCap) return;
        enqueued++;
        queue = queue
          .then(() => handleEntry(entry))
          .catch((err) => {
            console.error(`Entry ${entry.id} failed:`, err);
          });
      })
      .onEnd(() => {
        queue
          .then(() => flushTranslations())
          .then(() => {
            console.log(
              `Done. Total processed: ${processed} (scanned ${scanned}, skipped char=${skippedSpecialChar}, placeholder=${skippedPlaceholder}, failed batches=${failedBatches}, pending leftover=${pendingTranslations.size})`,
            );
            if (pendingTranslations.size > 0) {
              console.warn(
                `⚠️  ${pendingTranslations.size} glosses chưa dịch được — chạy lại script để retry.`,
              );
            }
            resolve();
          })
          .catch(reject);
      })
      .onMetadata(() => {});
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
