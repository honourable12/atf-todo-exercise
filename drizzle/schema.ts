import { pgTable, uuid, text, timestamp, index, boolean, integer, date } from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  name: text("name"),
  role: text("role").notNull().default("user"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// A named to-do list. Every row belongs to exactly one user; every query in
// server/db.ts filters on ownerId, so one user can never see another's lists.
export const lists = pgTable(
  "lists",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("lists_owner_idx").on(t.ownerId)],
);

// One to-do item inside a list. `ownerId` is denormalised on purpose: it lets
// every item mutation be scoped by owner in a single WHERE, without trusting a
// listId the caller supplied. Deleting a list cascades to its items.
export const items = pgTable(
  "items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listId: uuid("list_id")
      .notNull()
      .references(() => lists.id, { onDelete: "cascade" }),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    done: boolean("done").notNull().default(false),
    position: integer("position").notNull().default(0),
    // Optional due date. A DATE — no time, no zone — on purpose: store a local
    // midnight as a timestamptz and the same item reads "due yesterday" or "due
    // tomorrow" depending on where the viewer sits. A calendar day is the thing
    // the user actually picked, so a calendar day is what is stored, and
    // "overdue" is decided against the viewer's own today.
    dueDate: date("due_date"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("items_list_idx").on(t.listId), index("items_owner_idx").on(t.ownerId)],
);
