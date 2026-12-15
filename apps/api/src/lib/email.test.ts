import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendVerificationEmail } from "./email.js";

const { sendMail, createTransport } = vi.hoisted(() => ({
  sendMail: vi.fn(),
  createTransport: vi.fn(),
}));
vi.mock("nodemailer", () => ({ createTransport }));
const fetchMock = vi.fn<typeof fetch>();
const token = "a".repeat(64);
const to = "learner@example.test";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("EMAIL_PROVIDER", undefined);
  vi.stubEnv("WEB_BASE_URL", "https://yume.example.test");
  vi.stubEnv("SMTP_HOST", "localhost");
  vi.stubEnv("SMTP_PORT", "1025");
  vi.stubEnv("SMTP_FROM", "noreply@localhost");
  vi.stubEnv("MAILJET_API_KEY", "test-key");
  vi.stubEnv("MAILJET_API_SECRET", "test-secret");
  vi.stubEnv("MAILJET_SENDER_EMAIL", "verified@example.test");
  createTransport.mockReturnValue({ sendMail });
  sendMail.mockResolvedValue({});
  fetchMock.mockResolvedValue(
    Response.json({ Messages: [{ Status: "success" }] }),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("verification email delivery", () => {
  it("keeps local SMTP/Mailpit and sends the Yume verification link", async () => {
    vi.stubEnv("WEB_BASE_URL", "http://localhost:5173");
    await sendVerificationEmail(to, token);
    expect(createTransport).toHaveBeenCalledWith({
      host: "localhost",
      port: 1025,
      secure: false,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: { name: "Yume", address: "noreply@localhost" },
        to,
        subject: expect.stringContaining("Yume"),
        text: expect.stringContaining(
          `http://localhost:5173/verify-email?token=${token}`,
        ),
        html: expect.stringContaining("Yume"),
      }),
    );
  });

  it("defaults production to Mailjet HTTPS with the existing sender and Yume branding", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await sendVerificationEmail(to, token);
    expect(createTransport).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.mailjet.com/v3.1/send");
    expect(options).toMatchObject({
      method: "POST",
      redirect: "error",
      signal: expect.any(AbortSignal),
    });
    expect(new Headers(options?.headers).get("Authorization")).toBe(
      `Basic ${Buffer.from("test-key:test-secret").toString("base64")}`,
    );
    const payload = JSON.parse(options?.body as string);
    expect(payload.Messages).toHaveLength(1);
    expect(payload.Messages[0]).toMatchObject({
      From: { Email: "verified@example.test", Name: "Yume" },
      To: [{ Email: to }],
      Subject: expect.stringContaining("Yume"),
      TextPart: expect.stringContaining(`/verify-email?token=${token}`),
      HTMLPart: expect.stringContaining("Yume"),
    });
    expect(payload.Messages[0].TextPart).toContain("30 phút");
  });

  it("allows explicit Mailjet selection outside production", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "mailjet");
    await sendVerificationEmail(to, token);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it.each([
    "MAILJET_API_KEY",
    "MAILJET_API_SECRET",
    "MAILJET_SENDER_EMAIL",
    "WEB_BASE_URL",
  ])("rejects missing %s before contacting a provider", async (key) => {
    vi.stubEnv("EMAIL_PROVIDER", "mailjet");
    vi.stubEnv(key, "");
    await expect(sendVerificationEmail(to, token)).rejects.toThrow(
      "configuration is incomplete",
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it.each(["invalid@example.test\r\nBcc: other@example.test", "not-an-email"])(
    "rejects an invalid sender without sending",
    async (sender) => {
      vi.stubEnv("EMAIL_PROVIDER", "mailjet");
      vi.stubEnv("MAILJET_SENDER_EMAIL", sender);
      await expect(sendVerificationEmail(to, token)).rejects.toThrow(
        "configuration is incomplete",
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it("does not send verification links over HTTP via Mailjet", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "mailjet");
    vi.stubEnv("WEB_BASE_URL", "http://yume.example.test");
    await expect(sendVerificationEmail(to, token)).rejects.toThrow(
      "configuration is incomplete",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    () => Response.json({ ErrorMessage: "test-secret" }, { status: 401 }),
    () =>
      Response.json({
        Messages: [{ Status: "error", Errors: [{ ErrorMessage: token }] }],
      }),
    () => Response.json({ Messages: [] }),
    () => Response.json(null),
    () => new Response("not JSON"),
  ])("sanitizes provider failures and never retries", async (response) => {
    vi.stubEnv("EMAIL_PROVIDER", "mailjet");
    fetchMock.mockResolvedValue(response());
    await expect(sendVerificationEmail(to, token)).rejects.toThrow(
      /^Verification email delivery failed\.$/,
    );
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("sanitizes network errors without retrying or falling back to SMTP", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "mailjet");
    fetchMock.mockRejectedValue(new Error(`test-secret ${token} ${to}`));
    await expect(sendVerificationEmail(to, token)).rejects.toThrow(
      /^Verification email delivery failed\.$/,
    );
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("aborts a stalled delivery after five seconds and sanitizes the timeout", async () => {
    vi.useFakeTimers();
    vi.stubEnv("EMAIL_PROVIDER", "mailjet");
    const controller = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation((ms) => {
        setTimeout(
          () =>
            controller.abort(
              new DOMException("Private provider detail", "TimeoutError"),
            ),
          ms,
        );
        return controller.signal;
      });
    fetchMock.mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          const signal = options?.signal;
          signal?.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        }),
    );
    const failure = expect(sendVerificationEmail(to, token)).rejects.toThrow(
      /^Verification email delivery failed\.$/,
    );
    await vi.advanceTimersByTimeAsync(4999);
    expect(controller.signal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await failure;
    expect(timeout).toHaveBeenCalledWith(5000);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("rejects unknown providers instead of falling back", async () => {
    vi.stubEnv("EMAIL_PROVIDER", "unknown");
    await expect(sendVerificationEmail(to, token)).rejects.toThrow(
      "configuration is incomplete",
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });
});
