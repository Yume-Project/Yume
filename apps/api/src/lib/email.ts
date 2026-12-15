import { createTransport } from "nodemailer";
import { z } from "zod";

const deliveryResponse = z.object({
  Messages: z.array(z.object({ Status: z.literal("success") })).length(1),
});

function verificationMessage(link: string) {
  const escapedLink = link.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return {
    subject: "Yume — Xác minh địa chỉ email",
    text: [
      "Chào mừng bạn đến với Yume!",
      "Vui lòng mở liên kết sau để xác minh email của bạn:",
      link,
      "Liên kết có hiệu lực trong 30 phút.",
      "Nếu bạn không yêu cầu xác minh, hãy bỏ qua email này.",
    ].join("\n"),
    html: `
      <h1>Yume</h1>
      <p>Chào mừng bạn đến với Yume!</p>
      <p>Vui lòng xác minh email để tiếp tục học tiếng Nhật.</p>
      <p><a href="${escapedLink}">Xác minh email</a></p>
      <p>Liên kết có hiệu lực trong 30 phút.</p>
      <p>Nếu bạn không yêu cầu xác minh, hãy bỏ qua email này.</p>
    `,
  };
}

export async function sendVerificationEmail(
  to: string,
  token: string,
): Promise<void> {
  const { WEB_BASE_URL, SMTP_HOST, SMTP_PORT, SMTP_FROM } = process.env;
  const provider =
    process.env.EMAIL_PROVIDER ??
    (process.env.NODE_ENV === "production" ? "mailjet" : "smtp");
  if (!WEB_BASE_URL || !["smtp", "mailjet"].includes(provider)) {
    throw new Error("Verification email configuration is incomplete.");
  }

  const verificationUrl = new URL("/verify-email", WEB_BASE_URL);
  verificationUrl.searchParams.set("token", token);
  const message = verificationMessage(verificationUrl.toString());

  if (provider === "mailjet") {
    const key = process.env.MAILJET_API_KEY?.trim();
    const secret = process.env.MAILJET_API_SECRET?.trim();
    const sender = process.env.MAILJET_SENDER_EMAIL?.trim();
    if (
      !key ||
      !secret ||
      !z.email().safeParse(sender).success ||
      verificationUrl.protocol !== "https:"
    ) {
      throw new Error("Verification email configuration is incomplete.");
    }
    try {
      const response = await fetch("https://api.mailjet.com/v3.1/send", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`,
        },
        body: JSON.stringify({
          Messages: [
            {
              From: { Email: sender, Name: "Yume" },
              To: [{ Email: to }],
              Subject: message.subject,
              TextPart: message.text,
              HTMLPart: message.html,
            },
          ],
        }),
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (
        !response.ok ||
        !deliveryResponse.safeParse(await response.json()).success
      ) {
        throw new Error("Mailjet did not accept the message.");
      }
    } catch {
      // Provider errors may contain credentials, recipients, or verification links.
      throw new Error("Verification email delivery failed.");
    }
    return;
  }

  if (!SMTP_HOST || !SMTP_PORT || !SMTP_FROM) {
    throw new Error("Verification email configuration is incomplete.");
  }

  const transporter = createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: false,
  });
  await transporter.sendMail({
    from: { name: "Yume", address: SMTP_FROM },
    to,
    ...message,
  });
}
