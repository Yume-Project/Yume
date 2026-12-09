import { forbidden, notFound } from "../../errors.js";
import {
  FLASHCARD_QUALITY_PAGE_SIZE,
  type FlashcardCardCreateInput,
  type FlashcardCardUpdateInput,
  type FlashcardDeckCreateInput,
  type FlashcardDeckDetailResponse,
  type FlashcardDeckListResponse,
  type FlashcardQualityFilter,
  type FlashcardQualityListResponse,
  type FlashcardQualityQuery,
} from "@app/shared";
import { Prisma } from "../../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";

const flashcardDeckListSelect = {
  id: true,
  name: true,
  description: true,
  visibility: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { cards: true } },
} satisfies Prisma.FlashcardDeckSelect;

const flashcardDeckDetailSelect = {
  ...flashcardDeckListSelect,
  cards: {
    select: {
      id: true,
      front: true,
      back: true,
      position: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: [{ position: "asc" }, { id: "asc" }],
  },
} satisfies Prisma.FlashcardDeckSelect;

type FlashcardDb = Pick<
  Prisma.TransactionClient,
  "flashcardDeck" | "flashcard" | "$queryRaw"
>;

const CREATE_FLASHCARD_RETRY_LIMIT = 3;

function isPrismaError(error: unknown, code: string) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

function mapDeck<T extends { createdAt: Date; updatedAt: Date }>(
  deck: T,
): Omit<T, "createdAt" | "updatedAt"> & {
  createdAt: string;
  updatedAt: string;
} {
  return {
    ...deck,
    createdAt: deck.createdAt.toISOString(),
    updatedAt: deck.updatedAt.toISOString(),
  };
}

function mapCard(card: {
  createdAt: Date;
  updatedAt: Date;
  id: number;
  front: string;
  back: string;
  position: number;
}) {
  return {
    ...card,
    createdAt: card.createdAt.toISOString(),
    updatedAt: card.updatedAt.toISOString(),
  };
}

export async function listFlashcardDecks(
  userId: number,
): Promise<FlashcardDeckListResponse> {
  const decks = await prisma.flashcardDeck.findMany({
    where: {
      OR: [{ visibility: "SHARED" }, { visibility: "PERSONAL", userId }],
    },
    select: flashcardDeckListSelect,
    orderBy: [{ visibility: "desc" }, { updatedAt: "desc" }, { id: "desc" }],
  });

  return {
    decks: decks.map(({ _count, ...deck }) => ({
      cardCount: _count.cards,
      ...mapDeck(deck),
    })),
  };
}

const nonWhitespace = "[^[:space:]\u3000]";
const edgeWhitespace = "^[[:space:]\u3000]+|[[:space:]\u3000]+$";
const deckQualityCounts = {
  "empty-deck": Prisma.sql`CASE WHEN NOT EXISTS (
    SELECT 1 FROM flashcards card WHERE card."deckId" = deck.id
  ) THEN 1 ELSE 0 END`,
  "incomplete-card": Prisma.sql`(
    SELECT count(*)::integer FROM flashcards card
    WHERE card."deckId" = deck.id
      AND (card.front !~ ${nonWhitespace} OR card.back !~ ${nonWhitespace})
  )`,
  "duplicate-card": Prisma.sql`(
    SELECT count(*)::integer FROM (
      SELECT 1 FROM flashcards card
      WHERE card."deckId" = deck.id
        AND card.front ~ ${nonWhitespace} AND card.back ~ ${nonWhitespace}
      GROUP BY regexp_replace(card.front, ${edgeWhitespace}, '', 'g'),
               regexp_replace(card.back, ${edgeWhitespace}, '', 'g')
      HAVING count(*) > 1
    ) duplicate_pairs
  )`,
} satisfies Record<FlashcardQualityFilter, Prisma.Sql>;

export async function listSharedDeckQuality({
  keyword,
  page,
  quality,
}: FlashcardQualityQuery): Promise<FlashcardQualityListResponse> {
  const pageSize = FLASHCARD_QUALITY_PAGE_SIZE;
  const search = keyword
    ? Prisma.sql`AND (
    strpos(lower(deck.name), lower(${keyword})) > 0
    OR strpos(lower(coalesce(deck.description, '')), lower(${keyword})) > 0
  )`
    : Prisma.empty;

  return prisma.$transaction(
    async (tx) => {
      const [result] = await tx.$queryRaw<
        {
          total: number;
          rows: { id: number; qualityIssueCount: number }[];
        }[]
      >`
      WITH checks AS (
        SELECT deck.id, deck."updatedAt", ${deckQualityCounts[quality]} AS issue_count
        FROM flashcard_decks deck
        WHERE deck.visibility = 'SHARED' AND deck."userId" IS NULL ${search}
      ), matches AS (
        SELECT id, "updatedAt", issue_count FROM checks WHERE issue_count > 0
      )
      SELECT (SELECT count(*)::integer FROM matches) AS total,
        COALESCE(json_agg(page_rows), '[]'::json) AS rows
      FROM (
        SELECT id, issue_count AS "qualityIssueCount"
        FROM matches ORDER BY "updatedAt" DESC, id DESC
        LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
      ) page_rows
    `;
      const issueCounts = new Map(
        result.rows.map(({ id, qualityIssueCount }) => [id, qualityIssueCount]),
      );
      const decks = await tx.flashcardDeck.findMany({
        where: {
          id: { in: [...issueCounts.keys()] },
          visibility: "SHARED",
          userId: null,
        },
        select: flashcardDeckListSelect,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      });

      return {
        decks: decks.map(({ _count, ...deck }) => ({
          cardCount: _count.cards,
          ...mapDeck(deck),
          qualityIssueCount: issueCounts.get(deck.id),
        })),
        total: result.total,
        page,
        pageSize,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

export async function getFlashcardDeck(
  userId: number,
  deckId: number,
): Promise<FlashcardDeckDetailResponse> {
  const deck = await prisma.flashcardDeck.findFirst({
    where: {
      id: deckId,
      OR: [{ visibility: "SHARED" }, { visibility: "PERSONAL", userId }],
    },
    select: flashcardDeckDetailSelect,
  });

  if (!deck) {
    throw notFound("Không tìm thấy bộ flashcard");
  }

  const { _count, ...deckWithoutCount } = deck;

  return {
    deck: {
      ...mapDeck(deckWithoutCount),
      cardCount: _count.cards,
      cards: deck.cards.map(mapCard),
    },
  };
}

export async function getFlashcardDeckForLearning(
  userId: number,
  deckId: number,
): Promise<FlashcardDeckDetailResponse> {
  const deck = await prisma.flashcardDeck.findFirst({
    where: {
      id: deckId,
      OR: [{ visibility: "SHARED" }, { visibility: "PERSONAL", userId }],
    },
    select: flashcardDeckDetailSelect,
  });

  if (!deck) {
    throw notFound("Không tìm thấy bộ flashcard");
  }

  const { _count, ...deckWithoutCount } = deck;
  return {
    deck: {
      ...mapDeck(deckWithoutCount),
      cardCount: _count.cards,
      cards: deck.cards.map(mapCard),
    },
  };
}

async function getPersonalDeck(
  db: FlashcardDb,
  userId: number,
  deckId: number,
) {
  // Every card mutation takes the same deck-row lock before reading positions.
  await db.$queryRaw`SELECT id FROM flashcard_decks WHERE id = ${deckId} FOR UPDATE`;
  const deck = await db.flashcardDeck.findUnique({
    where: { id: deckId },
    select: { id: true, userId: true, visibility: true },
  });

  if (!deck) {
    throw notFound("Không tìm thấy bộ flashcard");
  }
  if (deck.visibility !== "PERSONAL" || deck.userId !== userId) {
    throw forbidden("Bạn không có quyền chỉnh sửa bộ flashcard này");
  }

  return deck;
}

export async function createFlashcardDeck(
  userId: number,
  input: FlashcardDeckCreateInput,
) {
  const deck = await prisma.flashcardDeck.create({
    data: {
      userId,
      visibility: "PERSONAL",
      name: input.name,
      description: input.description ?? null,
    },
    select: flashcardDeckListSelect,
  });

  const { _count, ...deckWithoutCount } = deck;
  return {
    ...mapDeck(deckWithoutCount),
    cardCount: _count.cards,
  };
}

export async function createFlashcard(
  userId: number,
  deckId: number,
  input: FlashcardCardCreateInput,
) {
  for (let attempt = 0; attempt < CREATE_FLASHCARD_RETRY_LIMIT; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          await getPersonalDeck(tx, userId, deckId);
          const lastCard = await tx.flashcard.findFirst({
            where: { deckId },
            orderBy: [{ position: "desc" }, { id: "desc" }],
            select: { position: true },
          });

          const card = await tx.flashcard.create({
            data: {
              deckId,
              front: input.front,
              back: input.back,
              position: (lastCard?.position ?? 0) + 1,
            },
            select: {
              id: true,
              front: true,
              back: true,
              position: true,
              createdAt: true,
              updatedAt: true,
            },
          });
          return mapCard(card);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      const retryable =
        isPrismaError(error, "P2002") || isPrismaError(error, "P2034");
      if (!retryable || attempt === CREATE_FLASHCARD_RETRY_LIMIT - 1) {
        throw error;
      }
    }
  }

  throw new Error("Unable to create flashcard");
}

export async function updateFlashcard(
  userId: number,
  deckId: number,
  cardId: number,
  input: FlashcardCardUpdateInput,
) {
  return prisma.$transaction(async (tx) => {
    await getPersonalDeck(tx, userId, deckId);
    const existingCard = await tx.flashcard.findFirst({
      where: { id: cardId, deckId },
      select: { id: true },
    });
    if (!existingCard) {
      throw notFound("Không tìm thấy flashcard");
    }

    const card = await tx.flashcard.update({
      where: { id: cardId },
      data: {
        ...(input.front !== undefined && { front: input.front }),
        ...(input.back !== undefined && { back: input.back }),
      },
      select: {
        id: true,
        front: true,
        back: true,
        position: true,
        createdAt: true,
        updatedAt: true,
      },
    });
    return mapCard(card);
  });
}

export async function deleteFlashcard(
  userId: number,
  deckId: number,
  cardId: number,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await getPersonalDeck(tx, userId, deckId);
    const card = await tx.flashcard.findFirst({
      where: { id: cardId, deckId },
      select: { id: true, position: true },
    });
    if (!card) {
      throw notFound("Không tìm thấy flashcard");
    }

    await tx.flashcard.delete({ where: { id: cardId } });
    // Positions generated by create/import are positive. Move the tail into a
    // disjoint range first: a direct decrement can hit the immediate unique key
    // when PostgreSQL visits rows out of position order.
    await tx.$executeRaw`UPDATE flashcards
      SET position = -position, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "deckId" = ${deckId} AND position > ${card.position}`;
    await tx.$executeRaw`UPDATE flashcards
      SET position = -position - 1, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "deckId" = ${deckId} AND position < ${-card.position}`;
  });
}

export async function listSharedDeckDeletionCatalog(input: {
  keyword: string;
  page: number;
  quality?: FlashcardQualityFilter;
}): Promise<FlashcardQualityListResponse> {
  if (input.quality)
    return listSharedDeckQuality({ ...input, quality: input.quality });
  const where = {
    visibility: "SHARED",
    userId: null,
    ...(input.keyword
      ? {
          OR: [
            { name: { contains: input.keyword, mode: "insensitive" } },
            { description: { contains: input.keyword, mode: "insensitive" } },
          ],
        }
      : {}),
  } satisfies Prisma.FlashcardDeckWhereInput;
  return prisma.$transaction(
    async (tx) => {
      const total = await tx.flashcardDeck.count({ where });
      const rows = await tx.flashcardDeck.findMany({
        where,
        select: flashcardDeckListSelect,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
        take: 20,
        skip: (input.page - 1) * 20,
      });
      return {
        decks: rows.map(({ _count, ...deck }) => ({
          ...mapDeck(deck),
          cardCount: _count.cards,
        })),
        total,
        page: input.page,
        pageSize: 20,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
