import { PencilDB } from './schema';

let _db: PencilDB | null = null;

export function getDB(): PencilDB {
  if (!_db) _db = new PencilDB();
  return _db;
}

export async function resetDB(): Promise<void> {
  if (_db) {
    await _db.delete();
    _db = null;
  }
}

export type { PencilDB } from './schema';
