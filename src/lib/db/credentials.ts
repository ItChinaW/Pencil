import type { Credential } from '@/types';
import { getDB } from './index';

export async function upsertCredential(c: Credential): Promise<void> {
  await getDB().credentials.put(c);
}

export async function getCredential(providerId: string): Promise<Credential | undefined> {
  return getDB().credentials.get(providerId);
}

export async function listCredentials(): Promise<Credential[]> {
  return getDB().credentials.toArray();
}

export async function deleteCredential(providerId: string): Promise<void> {
  await getDB().credentials.delete(providerId);
}
