import { drizzle } from 'drizzle-orm/expo-sqlite';
import { openDatabaseSync } from 'expo-sqlite';

import * as schema from './schema';

// enableChangeListener lets useLiveQuery re-render when rows change.
const sqlite = openDatabaseSync('ramble.db', { enableChangeListener: true });

export const db = drizzle(sqlite, { schema });
