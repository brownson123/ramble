import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import * as schema from './schema';

// enableChangeListener lets useLiveQuery re-render when rows change.
const sqlite = openDatabaseSync('ramble.db', { enableChangeListener: true });

// Off by default in SQLite; deleting a note must also delete its transcript, summary and to-dos.
sqlite.execSync('PRAGMA foreign_keys = ON');

export const db = drizzle(sqlite, { schema });
