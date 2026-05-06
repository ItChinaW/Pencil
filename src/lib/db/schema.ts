import Dexie, { type Table } from 'dexie';
import type { Conversation, Credential, Message } from '@/types';

export interface SettingRow {
  key: string;
  value: unknown;
}

export class PencilDB extends Dexie {
  conversations!: Table<Conversation, string>;
  messages!: Table<Message, string>;
  credentials!: Table<Credential, string>;
  settings!: Table<SettingRow, string>;

  constructor() {
    super('pencil');
    this.version(1).stores({
      conversations: 'id, updatedAt',
      messages: 'id, conversationId, createdAt, [conversationId+createdAt]',
      credentials: 'providerId',
      settings: 'key',
    });
  }
}
