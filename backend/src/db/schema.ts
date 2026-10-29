import { sql } from 'drizzle-orm';
import { boolean, check, index, pgTable, primaryKey, smallint, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core';

const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();

export const users = pgTable('users', {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  name: text().notNull().default(''),
  passwordHash: text().notNull(),
  role: text({ enum: ['admin', 'user'] }).notNull().default('user'),
  active: boolean().notNull().default(true),
  createdAt: createdAt(),
});

export const accounts = pgTable(
  'accounts',
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: uuid().notNull().references(() => users.id),
    url: text().notNull(),
    // Exact origin used for autofill matching; derived from url on every write.
    origin: text().notNull(),
    // Page opened by "quick login"; set to url when the client does not provide one.
    loginUrl: text().notNull().default(''),
    username: text().notNull().default(''),
    email: text().notNull().default(''),
    passwordEnc: text().notNull(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index().on(t.origin), index().on(t.ownerId)],
);

export const groups = pgTable('groups', {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  createdAt: createdAt(),
});

// permission: 1 view, 2 edit, 3 manage (delete + share). See src/access.ts.
export const groupMembers = pgTable(
  'group_members',
  {
    groupId: uuid().notNull().references(() => groups.id, { onDelete: 'cascade' }),
    userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
    permission: smallint().notNull(),
    isAdmin: boolean().notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] }), index().on(t.userId)],
);

export const accountShares = pgTable(
  'account_shares',
  {
    id: uuid().primaryKey().defaultRandom(),
    accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
    userId: uuid().references(() => users.id, { onDelete: 'cascade' }),
    groupId: uuid().references(() => groups.id, { onDelete: 'cascade' }),
    permission: smallint().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique().on(t.accountId, t.userId),
    unique().on(t.accountId, t.groupId),
    index().on(t.userId),
    index().on(t.groupId),
    check('share_target', sql`(${t.userId} is null) <> (${t.groupId} is null)`),
  ],
);

export const loginEvents = pgTable(
  'login_events',
  {
    id: uuid().primaryKey().defaultRandom(),
    // Kept after the account is deleted so the audit trail survives.
    accountId: uuid().references(() => accounts.id, { onDelete: 'set null' }),
    userId: uuid().notNull().references(() => users.id),
    url: text().notNull(),
    ip: text().notNull().default(''),
    userAgent: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.createdAt), index().on(t.accountId), index().on(t.userId)],
);
