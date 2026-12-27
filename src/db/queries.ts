import { and, asc, desc, eq, gte, ilike, inArray, lt, lte, ne, or, sql, TransactionRollbackError } from 'drizzle-orm';
import { db } from './index.ts';
import {
  authUser,
  bingoCells,
  collectionItems,
  collections,
  entries,
  habitLevels,
  habitLogs,
  habits,
  reflections,
  users,
} from './schema.ts';
import type { EntryStatus, EntryType, Locale, ThemeMode } from '../shared/types.ts';

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** The database itself, or the transaction a caller already opened. */
type Executor = typeof db | Transaction;

/**
 * Logs what failed without what was written: Drizzle's error carries the SQL
 * parameters, and those are journal text. The new error has no `cause` for the
 * same reason, because the routes log it.
 */
function wrapDbError(context: string, error: unknown): never {
  let source: unknown = error;
  while (source instanceof Error && source.cause) source = source.cause;
  const { code, constraint, table } = (source ?? {}) as Record<string, unknown>;
  console.error(`Database error (${context}):`, { code, constraint, table });
  throw new Error('Database operation failed. Please try again later.');
}

/**
 * Lets one request per person at a time run what follows, until the
 * transaction ends. Use it before "is there none yet? then create it".
 */
async function lockForUser(tx: Transaction, userId: number) {
  await tx.execute(sql`select pg_advisory_xact_lock(${userId})`);
}

const entryColumns = {
  id: entries.id,
  entryDate: entries.entryDate,
  type: entries.type,
  status: entries.status,
  priority: entries.priority,
  monthOnly: entries.monthOnly,
  content: entries.content,
  sortOrder: entries.sortOrder,
  createdAt: entries.createdAt,
  updatedAt: entries.updatedAt,
};

export async function getOrCreateUser(uid: string, email: string, displayName?: string | null) {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const current = existing[0];
      if (current.email !== email || (displayName && !current.displayName)) {
        const [updated] = await db
          .update(users)
          .set({
            email,
            displayName: current.displayName || displayName || null,
            updatedAt: new Date(),
          })
          .where(eq(users.id, current.id))
          .returning();
        return updated;
      }
      return current;
    }

    const [created] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();
    return created;
  } catch (error) {
    wrapDbError('getOrCreateUser', error);
  }
}

export async function updateUserPreferences(
  userId: number,
  data: {
    displayName?: string | null;
    locale?: Locale;
    theme?: ThemeMode;
    highContrastSymbols?: boolean;
  },
) {
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (data.displayName !== undefined) patch.displayName = data.displayName;
    if (data.locale !== undefined) patch.locale = data.locale;
    if (data.theme !== undefined) patch.theme = data.theme;
    if (data.highContrastSymbols !== undefined) {
      patch.highContrastSymbols = data.highContrastSymbols;
    }

    const [updated] = await db
      .update(users)
      .set(patch)
      .where(eq(users.id, userId))
      .returning();
    return updated;
  } catch (error) {
    wrapDbError('updateUserPreferences', error);
  }
}

/**
 * Deletes the sign-in identity. Sessions, linked Google accounts and the
 * journal user row (with all its data) are removed via ON DELETE CASCADE.
 */
export async function deleteUserAccount(authUserId: string) {
  try {
    const [deleted] = await db
      .delete(authUser)
      .where(eq(authUser.id, authUserId))
      .returning({ id: authUser.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteUserAccount', error);
  }
}

export async function listEntriesForDate(userId: number, entryDate: string) {
  try {
    return await db
      .select({
        id: entries.id,
        entryDate: entries.entryDate,
        type: entries.type,
        status: entries.status,
        priority: entries.priority,
        monthOnly: entries.monthOnly,
        content: entries.content,
        sortOrder: entries.sortOrder,
        createdAt: entries.createdAt,
        updatedAt: entries.updatedAt,
      })
      .from(entries)
      // Future-log entries belong to their month, not to the 1st.
      .where(
        and(eq(entries.userId, userId), eq(entries.entryDate, entryDate), eq(entries.monthOnly, false)),
      )
      .orderBy(asc(entries.sortOrder), asc(entries.id));
  } catch (error) {
    wrapDbError('listEntriesForDate', error);
  }
}

export async function listEntriesForMonth(userId: number, monthKey: string) {
  try {
    const startDate = `${monthKey}-01`;
    const endDate = `${monthKey}-31`;
    return await db
      .select({
        id: entries.id,
        entryDate: entries.entryDate,
        type: entries.type,
        status: entries.status,
        priority: entries.priority,
        monthOnly: entries.monthOnly,
        content: entries.content,
        sortOrder: entries.sortOrder,
        createdAt: entries.createdAt,
        updatedAt: entries.updatedAt,
      })
      .from(entries)
      .where(
        and(
          eq(entries.userId, userId),
          gte(entries.entryDate, startDate),
          lte(entries.entryDate, endDate),
        ),
      )
      .orderBy(asc(entries.entryDate), asc(entries.sortOrder), asc(entries.id));
  } catch (error) {
    wrapDbError('listEntriesForMonth', error);
  }
}

export async function listOpenTasksBefore(userId: number, beforeDate: string) {
  try {
    return await db
      .select({
        id: entries.id,
        entryDate: entries.entryDate,
        type: entries.type,
        status: entries.status,
        priority: entries.priority,
        monthOnly: entries.monthOnly,
        content: entries.content,
        sortOrder: entries.sortOrder,
        createdAt: entries.createdAt,
        updatedAt: entries.updatedAt,
      })
      .from(entries)
      .where(
        and(
          eq(entries.userId, userId),
          eq(entries.type, 'task'),
          eq(entries.status, 'open'),
          lt(entries.entryDate, beforeDate),
        ),
      )
      .orderBy(asc(entries.entryDate), asc(entries.id));
  } catch (error) {
    wrapDbError('listOpenTasksBefore', error);
  }
}

export async function createEntry(
  userId: number,
  input: {
    entryDate: string;
    type: EntryType;
    content: string;
    status?: EntryStatus;
    priority?: boolean;
    monthOnly?: boolean;
    clientId?: string;
  },
) {
  try {
    const [created] = await db
      .insert(entries)
      .values({
        userId,
        entryDate: input.entryDate,
        type: input.type,
        status: input.status ?? 'open',
        priority: Boolean(input.priority),
        monthOnly: Boolean(input.monthOnly),
        content: input.content,
        clientId: input.clientId,
      })
      .onConflictDoNothing({ target: [entries.userId, entries.clientId] })
      .returning(entryColumns);
    if (created || !input.clientId) return created;
    // Sent before, but the answer got lost: hand out the entry saved then.
    const [existing] = await db
      .select(entryColumns)
      .from(entries)
      .where(and(eq(entries.userId, userId), eq(entries.clientId, input.clientId)));
    return existing;
  } catch (error) {
    wrapDbError('createEntry', error);
  }
}

export async function updateEntry(
  userId: number,
  entryId: number,
  patch: {
    content?: string;
    status?: EntryStatus;
    type?: EntryType;
    priority?: boolean;
    entryDate?: string;
    monthOnly?: boolean;
  },
) {
  try {
    const updateSet: Record<string, unknown> = { updatedAt: new Date() };
    if (patch.content !== undefined) updateSet.content = patch.content;
    if (patch.status !== undefined) updateSet.status = patch.status;
    if (patch.type !== undefined) updateSet.type = patch.type;
    if (patch.priority !== undefined) updateSet.priority = patch.priority;
    if (patch.entryDate !== undefined) updateSet.entryDate = patch.entryDate;
    if (patch.monthOnly !== undefined) updateSet.monthOnly = patch.monthOnly;

    const [updated] = await db
      .update(entries)
      .set(updateSet)
      .where(and(eq(entries.id, entryId), eq(entries.userId, userId)))
      .returning({
        id: entries.id,
        entryDate: entries.entryDate,
        type: entries.type,
        status: entries.status,
        priority: entries.priority,
        monthOnly: entries.monthOnly,
        content: entries.content,
        sortOrder: entries.sortOrder,
        createdAt: entries.createdAt,
        updatedAt: entries.updatedAt,
      });
    return updated ?? null;
  } catch (error) {
    wrapDbError('updateEntry', error);
  }
}

export async function deleteEntry(userId: number, entryId: number) {
  try {
    const [deleted] = await db
      .delete(entries)
      .where(and(eq(entries.id, entryId), eq(entries.userId, userId)))
      .returning({ id: entries.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteEntry', error);
  }
}

export async function migrateTasksBulk(
  userId: number,
  taskIds: number[],
  targetDate: string,
  // 'scheduled' (<) when the task moves to a later month in the future log.
  markAs: 'migrated' | 'scheduled' = 'migrated',
) {
  try {
    return await db.transaction(async (tx) => {
      // Closing the open tasks also claims them: a second request for the same
      // task finds none open any more, so nothing is copied twice.
      const sourceTasks = await tx
        .update(entries)
        .set({ status: markAs, updatedAt: new Date() })
        .where(
          and(
            eq(entries.userId, userId),
            eq(entries.type, 'task'),
            eq(entries.status, 'open'),
            inArray(entries.id, taskIds),
          ),
        )
        .returning(entryColumns);

      if (sourceTasks.length === 0) return [];
      sourceTasks.sort((a, b) => a.id - b.id);

      const inserted = await tx
        .insert(entries)
        .values(
          sourceTasks.map((task) => ({
            userId,
            entryDate: targetDate,
            type: 'task',
            status: 'open',
            priority: task.priority,
            // Scheduled tasks go to the future log: the month, no day yet.
            monthOnly: markAs === 'scheduled',
            content: task.content,
          })),
        )
        .returning({
          id: entries.id,
          entryDate: entries.entryDate,
          type: entries.type,
          status: entries.status,
          priority: entries.priority,
        monthOnly: entries.monthOnly,
          content: entries.content,
          sortOrder: entries.sortOrder,
          createdAt: entries.createdAt,
          updatedAt: entries.updatedAt,
        });
      return inserted;
    });
  } catch (error) {
    wrapDbError('migrateTasksBulk', error);
  }
}

/** Habits with their levels and the logs from one day to another (both included). */
export async function listHabitsWithLogs(userId: number, from: string, to: string) {
  try {
    const userHabits = await db
      .select({
        id: habits.id,
        name: habits.name,
        description: habits.description,
        sortOrder: habits.sortOrder,
        archived: habits.archived,
        createdAt: habits.createdAt,
      })
      .from(habits)
      .where(eq(habits.userId, userId))
      .orderBy(asc(habits.archived), asc(habits.sortOrder), asc(habits.id));

    if (userHabits.length === 0) return [];

    const habitIds = userHabits.map((h) => h.id);
    const levels = await db
      .select({
        id: habitLevels.id,
        habitId: habitLevels.habitId,
        rank: habitLevels.rank,
        label: habitLevels.label,
        color: habitLevels.color,
        symbol: habitLevels.symbol,
      })
      .from(habitLevels)
      .where(inArray(habitLevels.habitId, habitIds))
      .orderBy(asc(habitLevels.rank), asc(habitLevels.id));

    const logs = await db
      .select({
        id: habitLogs.id,
        habitId: habitLogs.habitId,
        logDate: habitLogs.logDate,
        levelId: habitLogs.levelId,
        note: habitLogs.note,
      })
      .from(habitLogs)
      .where(
        and(
          eq(habitLogs.userId, userId),
          gte(habitLogs.logDate, from),
          lte(habitLogs.logDate, to),
        ),
      )
      .orderBy(asc(habitLogs.logDate));

    const levelsByHabit = new Map<number, typeof levels>();
    for (const lvl of levels) {
      const arr = levelsByHabit.get(lvl.habitId) ?? [];
      arr.push(lvl);
      levelsByHabit.set(lvl.habitId, arr);
    }

    const logsByHabit = new Map<number, typeof logs>();
    for (const log of logs) {
      const arr = logsByHabit.get(log.habitId) ?? [];
      arr.push(log);
      logsByHabit.set(log.habitId, arr);
    }

    return userHabits.map((h) => ({
      ...h,
      levels: levelsByHabit.get(h.id) ?? [],
      logs: logsByHabit.get(h.id) ?? [],
    }));
  } catch (error) {
    wrapDbError('listHabitsWithLogs', error);
  }
}

export async function createHabitWithLevels(
  userId: number,
  input: {
    name: string;
    description?: string | null;
    levels: Array<{ label: string; color: string; symbol: string }>;
  },
  executor: Executor = db,
) {
  try {
    return await executor.transaction(async (tx) => {
      const [habit] = await tx
        .insert(habits)
        .values({
          userId,
          name: input.name,
          description: input.description || null,
        })
        .returning({
          id: habits.id,
          name: habits.name,
          description: habits.description,
          sortOrder: habits.sortOrder,
          archived: habits.archived,
          createdAt: habits.createdAt,
        });

      const insertedLevels = await tx
        .insert(habitLevels)
        .values(
          input.levels.map((lvl, idx) => ({
            habitId: habit.id,
            rank: idx + 1,
            label: lvl.label,
            color: lvl.color,
            symbol: lvl.symbol,
          })),
        )
        .returning({
          id: habitLevels.id,
          habitId: habitLevels.habitId,
          rank: habitLevels.rank,
          label: habitLevels.label,
          color: habitLevels.color,
          symbol: habitLevels.symbol,
        });

      return {
        ...habit,
        levels: insertedLevels,
        logs: [],
      };
    });
  } catch (error) {
    wrapDbError('createHabitWithLevels', error);
  }
}

export async function updateHabitWithLevels(
  userId: number,
  habitId: number,
  input: {
    name?: string;
    description?: string | null;
    archived?: boolean;
    levels?: Array<{ id?: number; label: string; color: string; symbol: string }>;
  },
) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(habits)
        .where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
        .limit(1);

      if (existing.length === 0) return null;

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (input.name !== undefined) patch.name = input.name;
      if (input.description !== undefined) patch.description = input.description || null;
      if (input.archived !== undefined) patch.archived = input.archived;

      const [updated] = await tx
        .update(habits)
        .set(patch)
        .where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
        .returning({
          id: habits.id,
          name: habits.name,
          description: habits.description,
          sortOrder: habits.sortOrder,
          archived: habits.archived,
          createdAt: habits.createdAt,
        });

      let currentLevels = await tx
        .select()
        .from(habitLevels)
        .where(eq(habitLevels.habitId, habitId))
        .orderBy(asc(habitLevels.rank));

      if (input.levels) {
        const existingIds = new Set(currentLevels.map((l) => l.id));
        const keptIds = new Set<number>();

        for (let idx = 0; idx < input.levels.length; idx++) {
          const item = input.levels[idx];
          if (item.id && existingIds.has(item.id)) {
            keptIds.add(item.id);
            await tx
              .update(habitLevels)
              .set({
                rank: idx + 1,
                label: item.label,
                color: item.color,
                symbol: item.symbol,
              })
              .where(and(eq(habitLevels.id, item.id), eq(habitLevels.habitId, habitId)));
          } else {
            const [createdLvl] = await tx
              .insert(habitLevels)
              .values({
                habitId,
                rank: idx + 1,
                label: item.label,
                color: item.color,
                symbol: item.symbol,
              })
              .returning();
            keptIds.add(createdLvl.id);
          }
        }

        const toDelete = currentLevels.filter((l) => !keptIds.has(l.id)).map((l) => l.id);
        if (toDelete.length > 0) {
          await tx
            .delete(habitLevels)
            .where(and(eq(habitLevels.habitId, habitId), inArray(habitLevels.id, toDelete)));
        }

        currentLevels = await tx
          .select()
          .from(habitLevels)
          .where(eq(habitLevels.habitId, habitId))
          .orderBy(asc(habitLevels.rank));
      }

      return { ...updated, levels: currentLevels };
    });
  } catch (error) {
    wrapDbError('updateHabitWithLevels', error);
  }
}

export async function deleteHabit(userId: number, habitId: number) {
  try {
    const [deleted] = await db
      .delete(habits)
      .where(and(eq(habits.id, habitId), eq(habits.userId, userId)))
      .returning({ id: habits.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteHabit', error);
  }
}

export async function upsertHabitLog(
  userId: number,
  input: {
    habitId: number;
    logDate: string;
    levelId: number | null;
    note?: string | null;
  },
) {
  try {
    // Verify habit ownership
    const habitRows = await db
      .select({ id: habits.id })
      .from(habits)
      .where(and(eq(habits.id, input.habitId), eq(habits.userId, userId)))
      .limit(1);

    if (habitRows.length === 0) return null;

    if (input.levelId !== null) {
      const levelRows = await db
        .select({ id: habitLevels.id })
        .from(habitLevels)
        .where(
          and(eq(habitLevels.id, input.levelId), eq(habitLevels.habitId, input.habitId)),
        )
        .limit(1);
      if (levelRows.length === 0) {
        return { invalidLevel: true as const };
      }
    }

    // A request without a note leaves the day's note alone; an empty one removes it.
    const keepNote = input.note === undefined;
    const thisDay = and(
      eq(habitLogs.userId, userId),
      eq(habitLogs.habitId, input.habitId),
      eq(habitLogs.logDate, input.logDate),
    );

    if (input.levelId === null && !input.note) {
      if (keepNote) {
        const [kept] = await db
          .update(habitLogs)
          .set({ levelId: null, updatedAt: new Date() })
          .where(and(thisDay, ne(habitLogs.note, '')))
          .returning({
            id: habitLogs.id,
            habitId: habitLogs.habitId,
            logDate: habitLogs.logDate,
            levelId: habitLogs.levelId,
            note: habitLogs.note,
          });
        if (kept) return kept;
      }
      await db.delete(habitLogs).where(thisDay);
      return { cleared: true as const, habitId: input.habitId, logDate: input.logDate };
    }

    const [saved] = await db
      .insert(habitLogs)
      .values({
        userId,
        habitId: input.habitId,
        logDate: input.logDate,
        levelId: input.levelId,
        note: input.note ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [habitLogs.habitId, habitLogs.logDate],
        set: {
          levelId: input.levelId,
          ...(keepNote ? {} : { note: input.note || null }),
          updatedAt: new Date(),
        },
      })
      .returning({
        id: habitLogs.id,
        habitId: habitLogs.habitId,
        logDate: habitLogs.logDate,
        levelId: habitLogs.levelId,
        note: habitLogs.note,
      });
    return saved;
  } catch (error) {
    wrapDbError('upsertHabitLog', error);
  }
}

export async function getAllUserDataForExport(userId: number) {
  try {
    const [user] = await db
      .select({
        email: users.email,
        displayName: users.displayName,
        locale: users.locale,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const allEntries = await db
      .select({
        id: entries.id,
        entryDate: entries.entryDate,
        type: entries.type,
        status: entries.status,
        priority: entries.priority,
        monthOnly: entries.monthOnly,
        content: entries.content,
        createdAt: entries.createdAt,
        updatedAt: entries.updatedAt,
      })
      .from(entries)
      .where(eq(entries.userId, userId))
      .orderBy(desc(entries.entryDate), asc(entries.id));

    const allHabits = await db
      .select({
        id: habits.id,
        name: habits.name,
        description: habits.description,
        archived: habits.archived,
        createdAt: habits.createdAt,
      })
      .from(habits)
      .where(eq(habits.userId, userId))
      .orderBy(asc(habits.sortOrder), asc(habits.id));

    const habitIds = allHabits.map((h) => h.id);
    const allLevels =
      habitIds.length > 0
        ? await db
            .select({
              id: habitLevels.id,
              habitId: habitLevels.habitId,
              rank: habitLevels.rank,
              label: habitLevels.label,
              color: habitLevels.color,
              symbol: habitLevels.symbol,
            })
            .from(habitLevels)
            .where(inArray(habitLevels.habitId, habitIds))
            .orderBy(asc(habitLevels.rank))
        : [];

    const allLogs = await db
      .select({
        habitId: habitLogs.habitId,
        logDate: habitLogs.logDate,
        levelId: habitLogs.levelId,
        note: habitLogs.note,
      })
      .from(habitLogs)
      .where(eq(habitLogs.userId, userId))
      .orderBy(desc(habitLogs.logDate));

    const allBingo = await db
      .select({
        year: bingoCells.year,
        position: bingoCells.position,
        title: bingoCells.title,
        note: bingoCells.note,
        completed: bingoCells.completed,
        completedAt: bingoCells.completedAt,
        isFree: bingoCells.isFree,
      })
      .from(bingoCells)
      .where(eq(bingoCells.userId, userId))
      .orderBy(desc(bingoCells.year), asc(bingoCells.position));

    const allCollections = await db
      .select({
        id: collections.id,
        title: collections.title,
        description: collections.description,
        sortOrder: collections.sortOrder,
      })
      .from(collections)
      .where(eq(collections.userId, userId))
      .orderBy(asc(collections.sortOrder), asc(collections.id));

    const allCollectionItems = await db
      .select({
        id: collectionItems.id,
        collectionId: collectionItems.collectionId,
        content: collectionItems.content,
        note: collectionItems.note,
        done: collectionItems.done,
        sortOrder: collectionItems.sortOrder,
      })
      .from(collectionItems)
      .where(eq(collectionItems.userId, userId))
      .orderBy(asc(collectionItems.sortOrder), asc(collectionItems.id));

    const allReflections = await db
      .select({
        reflectionDate: reflections.reflectionDate,
        morning: reflections.morning,
        evening: reflections.evening,
      })
      .from(reflections)
      .where(eq(reflections.userId, userId))
      .orderBy(desc(reflections.reflectionDate));

    return {
      user,
      reflections: allReflections,
      entries: allEntries,
      habits: allHabits,
      levels: allLevels,
      logs: allLogs,
      bingoCells: allBingo,
      collections: allCollections,
      collectionItems: allCollectionItems,
    };
  } catch (error) {
    wrapDbError('getAllUserDataForExport', error);
  }
}

export async function getReflection(userId: number, date: string) {
  try {
    const [row] = await db
      .select({
        reflectionDate: reflections.reflectionDate,
        morning: reflections.morning,
        evening: reflections.evening,
        updatedAt: reflections.updatedAt,
      })
      .from(reflections)
      .where(and(eq(reflections.userId, userId), eq(reflections.reflectionDate, date)))
      .limit(1);
    return row ?? { reflectionDate: date, morning: '', evening: '', updatedAt: null };
  } catch (error) {
    wrapDbError('getReflection', error);
  }
}

export async function saveReflection(
  userId: number,
  date: string,
  patch: { morning?: string; evening?: string },
) {
  try {
    const [row] = await db
      .insert(reflections)
      .values({ userId, reflectionDate: date, morning: patch.morning ?? '', evening: patch.evening ?? '' })
      .onConflictDoUpdate({
        target: [reflections.userId, reflections.reflectionDate],
        set: { ...patch, updatedAt: new Date() },
      })
      .returning({
        reflectionDate: reflections.reflectionDate,
        morning: reflections.morning,
        evening: reflections.evening,
        updatedAt: reflections.updatedAt,
      });
    return row;
  } catch (error) {
    wrapDbError('saveReflection', error);
  }
}

export async function createStarterHabitsForUser(userId: number, locale: Locale) {
  try {
    return await db.transaction(async (tx) => {
      await lockForUser(tx, userId);
      const existing = await tx
        .select({ id: habits.id })
        .from(habits)
        .where(eq(habits.userId, userId))
        .limit(1);

      if (existing.length > 0) {
        return [];
      }

      const templates =
        locale === 'en'
          ? [
              {
                name: 'Reading',
                description: 'Pages or minutes spent reading a book',
                levels: [
                  { label: '10 min', color: '#5FA599', symbol: '◐' },
                  { label: '30 min', color: '#264D47', symbol: '●' },
                  { label: '60+ min', color: '#8C6D46', symbol: '★' },
                ],
              },
              {
                name: 'Movement',
                description: 'Walk, stretch, or workout',
                levels: [
                  { label: 'Short walk', color: '#5FA599', symbol: '○' },
                  { label: 'Active session', color: '#3F5E78', symbol: '▲' },
                  { label: 'Full workout', color: '#264D47', symbol: '◆' },
                ],
              },
              {
                name: 'Deep Focus',
                description: 'Uninterrupted work without distractions',
                levels: [
                  { label: '1 block', color: '#B87D3B', symbol: '◐' },
                  { label: '2+ blocks', color: '#264D47', symbol: '■' },
                ],
              },
            ]
          : [
              {
                name: 'Lesen',
                description: 'Seiten oder Minuten mit einem Buch',
                levels: [
                  { label: '10 Min.', color: '#5FA599', symbol: '◐' },
                  { label: '30 Min.', color: '#264D47', symbol: '●' },
                  { label: '60+ Min.', color: '#8C6D46', symbol: '★' },
                ],
              },
              {
                name: 'Bewegung',
                description: 'Spaziergang, Dehnen oder Training',
                levels: [
                  { label: 'Kurz', color: '#5FA599', symbol: '○' },
                  { label: 'Aktiv', color: '#3F5E78', symbol: '▲' },
                  { label: 'Intensiv', color: '#264D47', symbol: '◆' },
                ],
              },
              {
                name: 'Fokuszeit',
                description: 'Konzentriertes Arbeiten ohne Ablenkung',
                levels: [
                  { label: '1 Block', color: '#B87D3B', symbol: '◐' },
                  { label: '2+ Blöcke', color: '#264D47', symbol: '■' },
                ],
              },
            ];

      const created = [];
      for (const tpl of templates) {
        const h = await createHabitWithLevels(userId, tpl, tx);
        created.push(h);
      }
      return created;
    });
  } catch (error) {
    wrapDbError('createStarterHabitsForUser', error);
  }
}

// ============================================================
// Year Bingo (5×5)
// ============================================================

export async function listBingoCellsForYear(userId: number, year: number) {
  try {
    return await db
      .select({
        id: bingoCells.id,
        year: bingoCells.year,
        position: bingoCells.position,
        title: bingoCells.title,
        note: bingoCells.note,
        completed: bingoCells.completed,
        completedAt: bingoCells.completedAt,
        isFree: bingoCells.isFree,
      })
      .from(bingoCells)
      .where(and(eq(bingoCells.userId, userId), eq(bingoCells.year, year)))
      .orderBy(asc(bingoCells.position));
  } catch (error) {
    wrapDbError('listBingoCellsForYear', error);
  }
}

export async function upsertBingoCell(
  userId: number,
  input: {
    year: number;
    position: number;
    title: string;
    note?: string | null;
    completed: boolean;
    completedAt?: string | null;
    isFree?: boolean;
  },
) {
  try {
    const [saved] = await db
      .insert(bingoCells)
      .values({
        userId,
        year: input.year,
        position: input.position,
        title: input.title,
        note: input.note ?? null,
        completed: input.completed,
        completedAt: input.completed ? input.completedAt ?? new Date().toISOString().slice(0, 10) : null,
        isFree: Boolean(input.isFree),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [bingoCells.userId, bingoCells.year, bingoCells.position],
        set: {
          title: input.title,
          note: input.note ?? null,
          completed: input.completed,
          completedAt: input.completed ? input.completedAt ?? new Date().toISOString().slice(0, 10) : null,
          isFree: Boolean(input.isFree),
          updatedAt: new Date(),
        },
      })
      .returning({
        id: bingoCells.id,
        year: bingoCells.year,
        position: bingoCells.position,
        title: bingoCells.title,
        note: bingoCells.note,
        completed: bingoCells.completed,
        completedAt: bingoCells.completedAt,
        isFree: bingoCells.isFree,
      });
    return saved;
  } catch (error) {
    wrapDbError('upsertBingoCell', error);
  }
}

export async function saveBingoBoardBulk(
  userId: number,
  year: number,
  cells: Array<{
    position: number;
    title: string;
    note?: string | null;
    completed: boolean;
    completedAt?: string | null;
    isFree?: boolean;
  }>,
) {
  try {
    return await db.transaction(async (tx) => {
      for (const cell of cells) {
        await tx
          .insert(bingoCells)
          .values({
            userId,
            year,
            position: cell.position,
            title: cell.title,
            note: cell.note ?? null,
            completed: cell.completed,
            completedAt: cell.completed ? cell.completedAt ?? new Date().toISOString().slice(0, 10) : null,
            isFree: Boolean(cell.isFree),
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [bingoCells.userId, bingoCells.year, bingoCells.position],
            set: {
              title: cell.title,
              note: cell.note ?? null,
              completed: cell.completed,
              completedAt: cell.completed ? cell.completedAt ?? new Date().toISOString().slice(0, 10) : null,
              isFree: Boolean(cell.isFree),
              updatedAt: new Date(),
            },
          });
      }
      return tx
        .select({
          id: bingoCells.id,
          year: bingoCells.year,
          position: bingoCells.position,
          title: bingoCells.title,
          note: bingoCells.note,
          completed: bingoCells.completed,
          completedAt: bingoCells.completedAt,
          isFree: bingoCells.isFree,
        })
        .from(bingoCells)
        .where(and(eq(bingoCells.userId, userId), eq(bingoCells.year, year)))
        .orderBy(asc(bingoCells.position));
    });
  } catch (error) {
    wrapDbError('saveBingoBoardBulk', error);
  }
}

/**
 * Puts ideas on the empty squares of a board, in order. What is empty is
 * decided here and not by the browser, whose copy of the board may be old:
 * a filled square is never overwritten. Returns null, and saves nothing,
 * when the ideas do not all fit.
 */
export async function fillEmptyBingoCells(
  userId: number,
  input: { year: number; titles: string[]; freeCenter: boolean; today: string },
) {
  const CENTER = 12;
  const { year, titles, freeCenter, today } = input;
  try {
    const saved = await db.transaction(async (tx) => {
      const filled = await tx
        .select({ position: bingoCells.position })
        .from(bingoCells)
        .where(
          and(
            eq(bingoCells.userId, userId),
            eq(bingoCells.year, year),
            or(ne(bingoCells.title, ''), eq(bingoCells.isFree, true)),
          ),
        );
      const taken = new Set(filled.map((cell) => cell.position));
      if (freeCenter && taken.has(CENTER)) return false;
      const targets = Array.from({ length: 25 }, (_, position) => position).filter(
        (position) => !taken.has(position) && !(freeCenter && position === CENTER),
      );
      if (titles.length > targets.length) return false;

      const rows = titles.map((title, index) => ({
        userId,
        year,
        position: targets[index],
        title,
        completed: false,
        completedAt: null as string | null,
        isFree: false,
      }));
      if (freeCenter) {
        rows.push({ userId, year, position: CENTER, title: '', completed: true, completedAt: today, isFree: true });
      }
      const written = await tx
        .insert(bingoCells)
        .values(rows)
        .onConflictDoUpdate({
          target: [bingoCells.userId, bingoCells.year, bingoCells.position],
          set: {
            title: sql`excluded.title`,
            completed: sql`excluded.completed`,
            completedAt: sql`excluded.completed_at`,
            isFree: sql`excluded.is_free`,
            updatedAt: new Date(),
          },
          // A square filled by another device since the check above stays as it is.
          setWhere: and(eq(bingoCells.title, ''), eq(bingoCells.isFree, false)),
        })
        .returning({ position: bingoCells.position });
      if (written.length < rows.length) tx.rollback();
      return true;
    }).catch((error: unknown) => {
      if (error instanceof TransactionRollbackError) return false;
      throw error;
    });
    return saved ? await listBingoCellsForYear(userId, year) : null;
  } catch (error) {
    wrapDbError('fillEmptyBingoCells', error);
  }
}

export async function clearBingoYear(userId: number, year: number) {
  try {
    await db
      .delete(bingoCells)
      .where(and(eq(bingoCells.userId, userId), eq(bingoCells.year, year)));
    return true;
  } catch (error) {
    wrapDbError('clearBingoYear', error);
  }
}

// ============================================================
// Collections (Sammlungen)
// ============================================================

export async function listCollectionsWithItems(userId: number) {
  try {
    const colls = await db
      .select({
        id: collections.id,
        title: collections.title,
        description: collections.description,
        sortOrder: collections.sortOrder,
        createdAt: collections.createdAt,
      })
      .from(collections)
      .where(eq(collections.userId, userId))
      .orderBy(asc(collections.sortOrder), asc(collections.id));

    if (colls.length === 0) return [];

    const items = await db
      .select({
        id: collectionItems.id,
        collectionId: collectionItems.collectionId,
        content: collectionItems.content,
        note: collectionItems.note,
        done: collectionItems.done,
        sortOrder: collectionItems.sortOrder,
        createdAt: collectionItems.createdAt,
      })
      .from(collectionItems)
      .where(eq(collectionItems.userId, userId))
      .orderBy(asc(collectionItems.done), asc(collectionItems.sortOrder), asc(collectionItems.id));

    const byColl = new Map<number, typeof items>();
    for (const item of items) {
      const list = byColl.get(item.collectionId) ?? [];
      list.push(item);
      byColl.set(item.collectionId, list);
    }

    return colls.map((c) => ({
      ...c,
      items: byColl.get(c.id) ?? [],
    }));
  } catch (error) {
    wrapDbError('listCollectionsWithItems', error);
  }
}

export async function createCollection(
  userId: number,
  input: { title: string; description?: string | null; items?: string[] },
  executor: Executor = db,
) {
  try {
    return await executor.transaction(async (tx) => {
      const [created] = await tx
        .insert(collections)
        .values({
          userId,
          title: input.title,
          description: input.description ?? null,
        })
        .returning({
          id: collections.id,
          title: collections.title,
          description: collections.description,
          sortOrder: collections.sortOrder,
          createdAt: collections.createdAt,
        });
      if (!input.items?.length) return { ...created, items: [] };

      const items = await tx
        .insert(collectionItems)
        .values(input.items.map((content) => ({ userId, collectionId: created.id, content })))
        .returning({
          id: collectionItems.id,
          collectionId: collectionItems.collectionId,
          content: collectionItems.content,
          note: collectionItems.note,
          done: collectionItems.done,
          sortOrder: collectionItems.sortOrder,
          createdAt: collectionItems.createdAt,
        });
      return { ...created, items };
    });
  } catch (error) {
    wrapDbError('createCollection', error);
  }
}

export async function updateCollection(
  userId: number,
  collectionId: number,
  input: { title?: string; description?: string | null },
) {
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (input.title !== undefined) patch.title = input.title;
    if (input.description !== undefined) patch.description = input.description ?? null;

    const [updated] = await db
      .update(collections)
      .set(patch)
      .where(and(eq(collections.id, collectionId), eq(collections.userId, userId)))
      .returning({
        id: collections.id,
        title: collections.title,
        description: collections.description,
        sortOrder: collections.sortOrder,
        createdAt: collections.createdAt,
      });
    return updated ?? null;
  } catch (error) {
    wrapDbError('updateCollection', error);
  }
}

export async function deleteCollection(userId: number, collectionId: number) {
  try {
    const [deleted] = await db
      .delete(collections)
      .where(and(eq(collections.id, collectionId), eq(collections.userId, userId)))
      .returning({ id: collections.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteCollection', error);
  }
}

export async function createCollectionItem(
  userId: number,
  collectionId: number,
  input: { content: string; note?: string | null },
) {
  try {
    const owner = await db
      .select({ id: collections.id })
      .from(collections)
      .where(and(eq(collections.id, collectionId), eq(collections.userId, userId)))
      .limit(1);
    if (owner.length === 0) return null;

    const [created] = await db
      .insert(collectionItems)
      .values({
        userId,
        collectionId,
        content: input.content,
        note: input.note ?? null,
      })
      .returning({
        id: collectionItems.id,
        collectionId: collectionItems.collectionId,
        content: collectionItems.content,
        note: collectionItems.note,
        done: collectionItems.done,
        sortOrder: collectionItems.sortOrder,
        createdAt: collectionItems.createdAt,
      });
    return created;
  } catch (error) {
    wrapDbError('createCollectionItem', error);
  }
}

export async function updateCollectionItem(
  userId: number,
  itemId: number,
  input: { content?: string; note?: string | null; done?: boolean },
) {
  try {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (input.content !== undefined) patch.content = input.content;
    if (input.note !== undefined) patch.note = input.note ?? null;
    if (input.done !== undefined) patch.done = input.done;

    const [updated] = await db
      .update(collectionItems)
      .set(patch)
      .where(and(eq(collectionItems.id, itemId), eq(collectionItems.userId, userId)))
      .returning({
        id: collectionItems.id,
        collectionId: collectionItems.collectionId,
        content: collectionItems.content,
        note: collectionItems.note,
        done: collectionItems.done,
        sortOrder: collectionItems.sortOrder,
        createdAt: collectionItems.createdAt,
      });
    return updated ?? null;
  } catch (error) {
    wrapDbError('updateCollectionItem', error);
  }
}

export async function deleteCollectionItem(userId: number, itemId: number) {
  try {
    const [deleted] = await db
      .delete(collectionItems)
      .where(and(eq(collectionItems.id, itemId), eq(collectionItems.userId, userId)))
      .returning({ id: collectionItems.id });
    return Boolean(deleted);
  } catch (error) {
    wrapDbError('deleteCollectionItem', error);
  }
}

export async function createStarterCollectionsForUser(userId: number, locale: Locale) {
  try {
    return await db.transaction(async (tx) => {
      await lockForUser(tx, userId);
      const existing = await tx
        .select({ id: collections.id })
        .from(collections)
        .where(eq(collections.userId, userId))
        .limit(1);
      if (existing.length > 0) return [];

      const templates =
        locale === 'en'
          ? [
              { title: 'Reading', description: 'Books, essays, and articles to read' },
              { title: 'To Buy', description: 'Household items, gifts, and tools' },
              { title: 'Ideas', description: 'Project sparks and weekend plans' },
            ]
          : [
              { title: 'Lesen', description: 'Bücher, Essays und Artikel' },
              { title: 'Kaufen', description: 'Anschaffungen, Geschenke und Werkzeug' },
              { title: 'Ideen', description: 'Projektideen und Pläne' },
            ];

      const created = [];
      for (const tpl of templates) {
        created.push(await createCollection(userId, tpl, tx));
      }
      return created;
    });
  } catch (error) {
    wrapDbError('createStarterCollectionsForUser', error);
  }
}

// ============================================================
// Global Search & Future Overview
// ============================================================

export async function searchUserData(userId: number, query: string) {
  try {
    // % and _ are wildcards in LIKE; here they are text like any other.
    const pattern = `%${query.replace(/[\\%_]/g, '\\$&')}%`;

    const matchedEntries = await db
      .select({
        id: entries.id,
        entryDate: entries.entryDate,
        type: entries.type,
        status: entries.status,
        content: entries.content,
      })
      .from(entries)
      .where(and(eq(entries.userId, userId), ilike(entries.content, pattern)))
      .orderBy(desc(entries.entryDate))
      .limit(10);

    const matchedHabits = await db
      .select({
        id: habits.id,
        name: habits.name,
        description: habits.description,
      })
      .from(habits)
      .where(
        and(
          eq(habits.userId, userId),
          or(ilike(habits.name, pattern), ilike(habits.description, pattern)),
        ),
      )
      .limit(6);

    const matchedBingo = await db
      .select({
        year: bingoCells.year,
        position: bingoCells.position,
        title: bingoCells.title,
        completed: bingoCells.completed,
      })
      .from(bingoCells)
      .where(
        and(
          eq(bingoCells.userId, userId),
          or(ilike(bingoCells.title, pattern), ilike(bingoCells.note, pattern)),
        ),
      )
      .orderBy(desc(bingoCells.year))
      .limit(8);

    const matchedCollItems = await db
      .select({
        id: collectionItems.id,
        collectionId: collectionItems.collectionId,
        collectionTitle: collections.title,
        content: collectionItems.content,
        done: collectionItems.done,
      })
      .from(collectionItems)
      .innerJoin(collections, eq(collectionItems.collectionId, collections.id))
      .where(and(eq(collectionItems.userId, userId), ilike(collectionItems.content, pattern)))
      .limit(8);

    return {
      entries: matchedEntries,
      habits: matchedHabits,
      bingo: matchedBingo,
      collections: matchedCollItems,
    };
  } catch (error) {
    wrapDbError('searchUserData', error);
  }
}

export async function getFutureMonthCounts(userId: number, startMonthKey: string, monthCount = 6) {
  try {
    const [sy, sm] = startMonthKey.split('-').map(Number);
    const months: string[] = [];
    for (let i = 0; i < monthCount; i++) {
      const dt = new Date(sy, sm - 1 + i, 1);
      months.push(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
    }
    const startDate = `${months[0]}-01`;
    const endDate = `${months[months.length - 1]}-31`;

    const rows = await db
      .select({
        id: entries.id,
        entryDate: entries.entryDate,
        type: entries.type,
        status: entries.status,
        priority: entries.priority,
        content: entries.content,
        monthOnly: entries.monthOnly,
      })
      .from(entries)
      .where(
        and(
          eq(entries.userId, userId),
          gte(entries.entryDate, startDate),
          lte(entries.entryDate, endDate),
        ),
      )
      .orderBy(asc(entries.entryDate), asc(entries.id));

    const summary = new Map<string, { total: number; openTasks: number }>();
    for (const mk of months) summary.set(mk, { total: 0, openTasks: 0 });
    for (const r of rows) {
      const mk = r.entryDate.slice(0, 7);
      const bucket = summary.get(mk);
      if (bucket) {
        bucket.total++;
        if (r.type === 'task' && r.status === 'open') bucket.openTasks++;
      }
    }

    return months.map((monthKey) => ({
      monthKey,
      total: summary.get(monthKey)?.total ?? 0,
      openTasks: summary.get(monthKey)?.openTasks ?? 0,
      // What the future log page lists: month entries plus dated events.
      items: rows
        .filter(
          (r) =>
            r.entryDate.startsWith(monthKey) &&
            r.status !== 'cancelled' &&
            r.status !== 'migrated' &&
            r.status !== 'scheduled' &&
            (r.monthOnly || r.type === 'event'),
        )
        .map((r) => ({
          id: r.id,
          entryDate: r.entryDate,
          type: r.type,
          status: r.status,
          priority: r.priority,
          content: r.content,
          monthOnly: r.monthOnly,
        })),
    }));
  } catch (error) {
    wrapDbError('getFutureMonthCounts', error);
  }
}
