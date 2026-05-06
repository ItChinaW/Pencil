import { getDB, resetDB } from './index';

export async function getSetting<T = unknown>(key: string): Promise<T | undefined> {
  const row = await getDB().settings.get(key);
  return row?.value as T | undefined;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await getDB().settings.put({ key, value });
}

export async function clearAllData(): Promise<void> {
  const db = getDB();
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
}

export async function clearAllConversations(): Promise<void> {
  const db = getDB();
  await db.transaction('rw', db.conversations, db.messages, async () => {
    await db.conversations.clear();
    await db.messages.clear();
  });
}

export async function clearAllCredentials(): Promise<void> {
  await getDB().credentials.clear();
}

export async function wipeEverything(): Promise<void> {
  await resetDB();
}
