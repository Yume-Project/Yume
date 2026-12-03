import { createTransport } from "nodemailer";

export async function sendVerificationEmail(
  to: string,
  token: string,
): Promise<void> {
  const { WEB_BASE_URL, SMTP_HOST, SMTP_PORT, SMTP_FROM } = process.env;
  if (!WEB_BASE_URL || !SMTP_HOST || !SMTP_PORT || !SMTP_FROM) {
    throw new Error("Verification email configuration is incomplete.");
  }

  const verificationUrl = new URL("/verify-email", WEB_BASE_URL);
  verificationUrl.searchParams.set("token", token);

  const transporter = createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: false,
  });
  await transporter.sendMail({
    from: SMTP_FROM,
    to,
    subject: "Xác minh địa chỉ email",
    text: [
      "Xin chào!",
      "Vui lòng mở liên kết sau để xác minh email của bạn:",
      verificationUrl.toString(),
      "Liên kết có hiệu lực trong 30 phút.",
    ].join("\n"),
    html: `
      <p>Xin chào!</p>
      <p>Vui lòng nhấn liên kết bên dưới để xác minh email:</p>
      <p>
        <a href="${verificationUrl.toString()}">
          Xác minh email
        </a>
      </p>
      <p>Liên kết có hiệu lực trong 30 phút.</p>
    `,
  });
}
