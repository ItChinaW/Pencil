import { v4 as uuid } from 'uuid';
import type { DeployEvent } from '@/lib/deploy/events';
import type { Message, MessageStatus, ModelRef, Role } from '@/types';
import { getDB } from './index';

export async function appendMessage(input: {
  conversationId: string;
  role: Role;
  content: string;
  reasoningContent?: string;
  status: MessageStatus;
  modelRef?: ModelRef;
  errorMessage?: string;
  deployEvents?: DeployEvent[];
}): Promise<Message> {
  const m: Message = {
    id: uuid(),
    conversationId: input.conversationId,
    role: input.role,
    content: input.content,
    reasoningContent: input.reasoningContent,
    status: input.status,
    modelRef: input.modelRef,
    errorMessage: input.errorMessage,
    deployEvents: input.deployEvents,
    createdAt: Date.now(),
  };
  await getDB().messages.add(m);
  return m;
}

export async function listMessages(conversationId: string): Promise<Message[]> {
  return getDB()
    .messages.where('[conversationId+createdAt]')
    .between([conversationId, 0], [conversationId, Number.MAX_SAFE_INTEGER])
    .toArray();
}

export async function updateMessage(
  id: string,
  patch: Partial<
    Pick<Message, 'content' | 'reasoningContent' | 'status' | 'errorMessage' | 'deployEvents'>
  >,
): Promise<void> {
  await getDB().messages.update(id, patch);
}

export async function deleteMessage(id: string): Promise<void> {
  await getDB().messages.delete(id);
}
