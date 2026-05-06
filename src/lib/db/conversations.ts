import { v4 as uuid } from 'uuid';
import type { Conversation, ModelRef } from '@/types';
import { getDB } from './index';

export async function createConversation(input: {
  title: string;
  modelRef: ModelRef;
}): Promise<Conversation> {
  const now = Date.now();
  const c: Conversation = {
    id: uuid(),
    title: input.title,
    modelRef: input.modelRef,
    createdAt: now,
    updatedAt: now,
  };
  await getDB().conversations.add(c);
  return c;
}

export async function listConversations(): Promise<Conversation[]> {
  return getDB().conversations.orderBy('updatedAt').reverse().toArray();
}

export async function renameConversation(id: string, title: string): Promise<void> {
  await getDB().conversations.update(id, { title, updatedAt: Date.now() });
}

export async function deleteConversation(id: string): Promise<void> {
  const db = getDB();
  await db.transaction('rw', db.conversations, db.messages, async () => {
    await db.conversations.delete(id);
    await db.messages.where('conversationId').equals(id).delete();
  });
}

export async function touchConversation(id: string): Promise<void> {
  await getDB().conversations.update(id, { updatedAt: Date.now() });
}
