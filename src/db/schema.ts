import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// ---------------------------------------------------------------------------
// Auth tables (managed by Better Auth). Sessions and provider accounts live in
// our own Postgres, so no sign-in data is stored with a third-party auth host.
// ---------------------------------------------------------------------------

export const authUser = pgTable('auth_user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const authSession = pgTable(
  'auth_session',
  {
    id: text('id').primaryKey(),
    expiresAt: timestamp('expires_at').notNull(),
    token: text('token').notNull().unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
  },
  (table) => [index('auth_session_user_idx').on(table.userId)],
);

export const authAccount = pgTable(
  'auth_account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => authUser.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at'),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('auth_account_user_idx').on(table.userId)],
);

export const authVerification = pgTable(
  'auth_verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index('auth_verification_identifier_idx').on(table.identifier)],
);

// ---------------------------------------------------------------------------
// Journal data. users.uid is the Better Auth user id.
// ---------------------------------------------------------------------------

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid')
    .notNull()
    .unique()
    .references(() => authUser.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  displayName: text('display_name'),
  locale: text('locale').notNull().default('de'),
  theme: text('theme').notNull().default('light'),
  highContrastSymbols: boolean('high_contrast_symbols').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const entries = pgTable(
  'entries',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    entryDate: text('entry_date').notNull(), // YYYY-MM-DD
    type: text('type').notNull(), // 'task' | 'event' | 'note'
    status: text('status').notNull().default('open'), // 'open' | 'done' | 'migrated' | 'scheduled' | 'cancelled'
    priority: boolean('priority').notNull().default(false),
    // Future-log entry: belongs to the month of entryDate (stored as the 1st), no day yet.
    monthOnly: boolean('month_only').notNull().default(false),
    content: text('content').notNull(),
    // Made by the browser per entry, so sending the same entry twice saves it once.
    clientId: text('client_id'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('entries_user_date_idx').on(table.userId, table.entryDate),
    uniqueIndex('entries_user_client_id_uq').on(table.userId, table.clientId),
  ],
);

export const habits = pgTable(
  'habits',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    description: text('description'),
    sortOrder: integer('sort_order').notNull().default(0),
    archived: boolean('archived').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('habits_user_idx').on(table.userId),
  ],
);

export const habitLevels = pgTable(
  'habit_levels',
  {
    id: serial('id').primaryKey(),
    habitId: integer('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    rank: integer('rank').notNull(),
    label: text('label').notNull(),
    color: text('color').notNull(),
    symbol: text('symbol').notNull(),
  },
  (table) => [
    index('habit_levels_habit_idx').on(table.habitId),
  ],
);

export const habitLogs = pgTable(
  'habit_logs',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    habitId: integer('habit_id')
      .notNull()
      .references(() => habits.id, { onDelete: 'cascade' }),
    logDate: text('log_date').notNull(), // YYYY-MM-DD
    levelId: integer('level_id').references(() => habitLevels.id, { onDelete: 'set null' }),
    note: text('note'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('habit_logs_habit_date_uq').on(table.habitId, table.logDate),
    index('habit_logs_user_date_idx').on(table.userId, table.logDate),
  ],
);

export const bingoCells = pgTable(
  'bingo_cells',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    year: integer('year').notNull(),
    position: integer('position').notNull(), // 0..24
    title: text('title').notNull().default(''),
    note: text('note'),
    completed: boolean('completed').notNull().default(false),
    completedAt: text('completed_at'), // YYYY-MM-DD
    isFree: boolean('is_free').notNull().default(false),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('bingo_user_year_pos_uq').on(table.userId, table.year, table.position),
    index('bingo_user_year_idx').on(table.userId, table.year),
  ],
);

export const collections = pgTable(
  'collections',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('collections_user_idx').on(table.userId),
  ],
);

export const collectionItems = pgTable(
  'collection_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    collectionId: integer('collection_id')
      .notNull()
      .references(() => collections.id, { onDelete: 'cascade' }),
    content: text('content').notNull(),
    note: text('note'),
    done: boolean('done').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('collection_items_coll_idx').on(table.collectionId),
    index('collection_items_user_idx').on(table.userId),
  ],
);

// Daily reflection: a morning line (what matters today) and an evening line
// (what went well, what to keep). One row per user and day.
export const reflections = pgTable(
  'reflections',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reflectionDate: text('reflection_date').notNull(), // YYYY-MM-DD
    morning: text('morning').notNull().default(''),
    evening: text('evening').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('reflections_user_date_uq').on(table.userId, table.reflectionDate)],
);

export const usersRelations = relations(users, ({ many }) => ({
  entries: many(entries),
  habits: many(habits),
  habitLogs: many(habitLogs),
  bingoCells: many(bingoCells),
  collections: many(collections),
}));

export const entriesRelations = relations(entries, ({ one }) => ({
  user: one(users, {
    fields: [entries.userId],
    references: [users.id],
  }),
}));

export const habitsRelations = relations(habits, ({ one, many }) => ({
  user: one(users, {
    fields: [habits.userId],
    references: [users.id],
  }),
  levels: many(habitLevels),
  logs: many(habitLogs),
}));

export const habitLevelsRelations = relations(habitLevels, ({ one, many }) => ({
  habit: one(habits, {
    fields: [habitLevels.habitId],
    references: [habits.id],
  }),
  logs: many(habitLogs),
}));

export const habitLogsRelations = relations(habitLogs, ({ one }) => ({
  user: one(users, {
    fields: [habitLogs.userId],
    references: [users.id],
  }),
  habit: one(habits, {
    fields: [habitLogs.habitId],
    references: [habits.id],
  }),
  level: one(habitLevels, {
    fields: [habitLogs.levelId],
    references: [habitLevels.id],
  }),
}));

export const bingoCellsRelations = relations(bingoCells, ({ one }) => ({
  user: one(users, {
    fields: [bingoCells.userId],
    references: [users.id],
  }),
}));

export const collectionsRelations = relations(collections, ({ one, many }) => ({
  user: one(users, {
    fields: [collections.userId],
    references: [users.id],
  }),
  items: many(collectionItems),
}));

export const collectionItemsRelations = relations(collectionItems, ({ one }) => ({
  user: one(users, {
    fields: [collectionItems.userId],
    references: [users.id],
  }),
  collection: one(collections, {
    fields: [collectionItems.collectionId],
    references: [collections.id],
  }),
}));
