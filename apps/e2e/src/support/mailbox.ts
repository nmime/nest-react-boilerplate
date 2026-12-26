import { type APIRequestContext, expect } from '@playwright/test';

/** Mailpit of compose.yaml. */
const api = 'http://127.0.0.1:58025/api/v1';

interface Summary {
  ID: string;
  Subject: string;
}

/** The ids of the mails to one address with exactly this subject, the newest first. */
export async function findMails(request: APIRequestContext, to: string, subject: string): Promise<string[]> {
  const response = await request.get(`${api}/search`, { params: { query: `to:"${to}"` } });
  await expect(response).toBeOK();
  const { messages } = (await response.json()) as { messages: Summary[] };
  return messages.filter((message) => message.Subject === subject).map(({ ID }) => ID);
}

/** Waits for a mail and returns its plain text. The worker sends mails, so one takes a moment to arrive. */
export async function readMail(request: APIRequestContext, to: string, subject: string): Promise<string> {
  let id: string | undefined;
  await expect(async () => {
    [id] = await findMails(request, to, subject);
    expect(id, `mail "${subject}" to ${to}`).toBeDefined();
  }).toPass({ timeout: 30_000 });
  const response = await request.get(`${api}/message/${id}`);
  await expect(response).toBeOK();
  return ((await response.json()) as { Text: string }).Text;
}

export function linkIn(text: string): string {
  const link = /https?:\/\/\S+/.exec(text)?.[0];
  if (!link) throw new Error(`No link in the mail:\n${text}`);
  return link;
}
