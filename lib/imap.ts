import { ImapFlow } from "imapflow";

export interface FetchedReply {
  messageId: string;
  from: string;
  subject: string;
  body: string;
  date: Date;
}

/**
 * Lee los últimos N mensajes de INBOX por IMAP.
 * Solo se usan los encabezados estándar: from, subject, message-id, date.
 */
export async function fetchReplies(sinceDays = 7, maxMessages = 50): Promise<FetchedReply[]> {
  const { IMAP_HOST, IMAP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!IMAP_HOST || !IMAP_PORT || !SMTP_USER || !SMTP_PASS) {
    throw new Error("Faltan variables IMAP_*/SMTP_* para leer respuestas.");
  }
  const client = new ImapFlow({
    host: IMAP_HOST,
    port: Number(IMAP_PORT),
    secure: true,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    logger: false,
  });
  await client.connect();
  const lock = await client.getMailboxLock("INBOX");
  const replies: FetchedReply[] = [];
  try {
    const since = new Date(Date.now() - sinceDays * 24 * 60 * 60 * 1000);
    // Buscamos mensajes recientes; el filtrado fino (solo respuestas a nuestros envíos) se hace en BD.
    const uids = await client.search({ since });
    if (!uids.length) return replies;
    const uidList = uids.slice(-maxMessages);
    for await (const msg of client.fetch(uidList, { envelope: true, bodyParts: ["text"] })) {
      const from = msg.envelope?.from?.[0]?.address ?? "";
      const subject = msg.envelope?.subject ?? "";
      const body = typeof msg.bodyParts?.get("text") === "string"
        ? (msg.bodyParts.get("text") as string)
        : "";
      if (!from) continue;
      replies.push({
        messageId: msg.envelope?.messageId ?? "",
        from,
        subject,
        body: body.slice(0, 5000),
        date: msg.envelope?.date ?? new Date(),
      });
    }
  } finally {
    lock.release();
    await client.logout();
  }
  return replies;
}
