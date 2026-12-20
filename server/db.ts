// ── AGENT-OWNED: business data-access ────────────────────────────────────────
// Every function here takes an `ownerId` and puts it in the WHERE clause. That
// is the single enforcement point for "one user can never read or change
// another user's data": a caller cannot reach a row by guessing an id, because
// the id alone never matches — the owner must match too.
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "./_core/db";
import { items, lists } from "../drizzle/schema";

export type ListSummary = {
  id: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  openCount: number;
  totalCount: number;
};

/** All of a user's lists, each with its open and total item counts. */
export async function listListsByOwner(ownerId: string): Promise<ListSummary[]> {
  const rows = await db
    .select({
      id: lists.id,
      name: lists.name,
      createdAt: lists.createdAt,
      updatedAt: lists.updatedAt,
      // count(...) over a LEFT JOIN: a list with no items still returns one row
      // with a null item, so `count(items.id)` is 0 and the CASE yields 0.
      openCount: sql<number>`count(case when ${items.done} = false then 1 end)`.mapWith(Number),
      totalCount: sql<number>`count(${items.id})`.mapWith(Number),
    })
    .from(lists)
    .leftJoin(items, eq(items.listId, lists.id))
    .where(eq(lists.ownerId, ownerId))
    .groupBy(lists.id)
    .orderBy(desc(lists.updatedAt));
  return rows;
}

/** One list, owner-scoped. Returns null when it does not exist OR is not yours. */
export async function getList(id: string, ownerId: string) {
  const [row] = await db
    .select()
    .from(lists)
    .where(and(eq(lists.id, id), eq(lists.ownerId, ownerId)))
    .limit(1);
  return row ?? null;
}

export async function createList(input: { ownerId: string; name: string }) {
  const [row] = await db
    .insert(lists)
    .values({ ownerId: input.ownerId, name: input.name })
    .returning();
  return row;
}

/** Rename, owner-scoped. Returns the row, or null when nothing matched. */
export async function renameList(id: string, ownerId: string, name: string) {
  const [row] = await db
    .update(lists)
    .set({ name, updatedAt: new Date() })
    .where(and(eq(lists.id, id), eq(lists.ownerId, ownerId)))
    .returning();
  return row ?? null;
}

/** Delete, owner-scoped. Items go with it via ON DELETE CASCADE. */
export async function deleteList(id: string, ownerId: string) {
  const rows = await db
    .delete(lists)
    .where(and(eq(lists.id, id), eq(lists.ownerId, ownerId)))
    .returning({ id: lists.id });
  return rows.length > 0;
}

/** Items in a list, open first then done, each group in insertion order. */
export async function listItems(listId: string, ownerId: string) {
  return db
    .select()
    .from(items)
    .where(and(eq(items.listId, listId), eq(items.ownerId, ownerId)))
    .orderBy(asc(items.done), asc(items.position), asc(items.createdAt));
}

export async function createItem(input: {
  listId: string;
  ownerId: string;
  text: string;
  dueDate?: string | null;
}) {
  // Append to the end: one statement reads the current max and inserts after it.
  const [row] = await db
    .insert(items)
    .values({
      listId: input.listId,
      ownerId: input.ownerId,
      text: input.text,
      dueDate: input.dueDate ?? null,
      position: sql`coalesce((select max(${items.position}) from ${items} where ${items.listId} = ${input.listId}), -1) + 1`,
    })
    .returning();
  return row;
}

/**
 * Edit an item's text and due date, owner-scoped.
 *
 * `dueDate` is REQUIRED and nullable rather than optional: the edit form always
 * submits the item's whole state, so `null` means "clear the date" and there is
 * no way to confuse it with "leave the date alone". An optional field would make
 * clearing and not-touching the same `undefined`.
 */
export async function updateItem(
  id: string,
  ownerId: string,
  patch: { text: string; dueDate: string | null },
) {
  const [row] = await db
    .update(items)
    .set({ text: patch.text, dueDate: patch.dueDate, updatedAt: new Date() })
    .where(and(eq(items.id, id), eq(items.ownerId, ownerId)))
    .returning();
  return row ?? null;
}

/** Toggle done, owner-scoped. */
export async function setItemDone(id: string, ownerId: string, done: boolean) {
  const [row] = await db
    .update(items)
    .set({ done, updatedAt: new Date() })
    .where(and(eq(items.id, id), eq(items.ownerId, ownerId)))
    .returning();
  return row ?? null;
}

/** Delete an item, owner-scoped. */
export async function deleteItem(id: string, ownerId: string) {
  const rows = await db
    .delete(items)
    .where(and(eq(items.id, id), eq(items.ownerId, ownerId)))
    .returning({ id: items.id });
  return rows.length > 0;
}

/**
 * Rewrite the order of a list's items.
 *
 * `orderedIds` must be EXACTLY the set of items in this list — no more, no
 * fewer, no duplicates. That check is the security boundary: without it a
 * caller could pass an id belonging to another user's list and have this
 * function write a `position` onto it. The set comparison happens against rows
 * already filtered by `ownerId`, so an id from someone else's list simply is
 * not in `existing` and the whole call is refused before any write.
 *
 * Returns false (never throws) when the set does not match, so the router can
 * answer BAD_REQUEST with a message the UI can show.
 */
export async function reorderItems(listId: string, ownerId: string, orderedIds: string[]) {
  const rows = await db
    .select({ id: items.id })
    .from(items)
    .where(and(eq(items.listId, listId), eq(items.ownerId, ownerId)));

  const existing = new Set(rows.map((r) => r.id));
  const unique = new Set(orderedIds);
  if (unique.size !== orderedIds.length) return false; // duplicate ids
  if (existing.size !== orderedIds.length) return false; // missing or extra
  for (const id of orderedIds) if (!existing.has(id)) return false;

  // ONE statement, not a loop: a half-applied reorder would leave two items
  // sharing a position and the list would render in an arbitrary order on the
  // next load. A single UPDATE with a CASE is atomic by construction, and it
  // avoids `db.transaction`, which the HTTP driver does not implement.
  const cases = orderedIds.map((id, i) => sql`when ${items.id} = ${id}::uuid then ${i}`);
  await db
    .update(items)
    .set({
      position: sql`case ${sql.join(cases, sql` `)} else ${items.position} end`,
    })
    .where(and(eq(items.listId, listId), eq(items.ownerId, ownerId)));
  return true;
}

/**
 * Delete every DONE item in a list, owner-scoped. Returns how many went.
 *
 * Scoped by listId AND ownerId AND done=true in one WHERE, so it can only ever
 * remove the caller's own finished items — never an open one, never another
 * user's row.
 */
export async function clearCompletedItems(listId: string, ownerId: string) {
  const rows = await db
    .delete(items)
    .where(and(eq(items.listId, listId), eq(items.ownerId, ownerId), eq(items.done, true)))
    .returning({ id: items.id });
  return rows.length;
}
