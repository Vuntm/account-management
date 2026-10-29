import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { db } from './index.ts';

await migrate(db, { migrationsFolder: 'drizzle' });
await db.$client.end();
console.log('migrations applied');
