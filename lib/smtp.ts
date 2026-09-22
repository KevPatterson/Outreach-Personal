import nodemailer from "nodemailer";

/** Transporte SMTP (Gmail con app password por defecto). */
export function getTransport() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASS) {
    throw new Error("Faltan variables SMTP_* para el envío de correo.");
  }
  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT),
    secure: Number(SMTP_PORT) === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
}

export interface SendInput {
  to: string;
  subject: string;
  text: string; // texto plano
}

/** Envía un correo en texto plano. */
export async function sendEmail({ to, subject, text }: SendInput): Promise<void> {
  const transport = getTransport();
  await transport.sendMail({
    from: process.env.SMTP_USER,
    to,
    subject,
    text,
  });
}
