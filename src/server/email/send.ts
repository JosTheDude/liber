import "server-only";
import { Resend } from "resend";
import { env } from "~/env";

type Attachment = { filename: string; content: string; contentType?: string };

export async function sendEmail(msg: {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  attachments?: Attachment[];
}) {
  if (!env.RESEND_API_KEY) {
    console.log(`[email:dry-run] to=${msg.to} subject=${msg.subject}\n${msg.text}`);
    return;
  }
  const resend = new Resend(env.RESEND_API_KEY);
  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to: msg.to,
    subject: msg.subject,
    html: msg.html,
    text: msg.text,
    replyTo: msg.replyTo,
    attachments: msg.attachments?.map((a) => ({
      filename: a.filename,
      content: btoa(unescape(encodeURIComponent(a.content))),
      contentType: a.contentType,
    })),
  });
  if (error) console.error("[email] resend error", error);
}
