import { describe, it, expect, afterEach } from 'vitest';
import { getDB, resetDB } from './index';

afterEach(async () => {
  await resetDB();
});

describe('PencilDB', () => {
  it('opens and reports table names', async () => {
    const db = getDB();
    await db.open();
    const names = db.tables.map((t) => t.name).sort();
    expect(names).toEqual(['conversations', 'credentials', 'messages', 'settings']);
  });

  it('puts and gets a setting row', async () => {
    const db = getDB();
    await db.settings.put({ key: 'theme', value: 'light' });
    const row = await db.settings.get('theme');
    expect(row?.value).toBe('light');
  });
});
