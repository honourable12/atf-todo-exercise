// ── AGENT-OWNED: tRPC API surface ────────────────────────────────────────────
// Compose the app's procedures here. Keep them thin: validate input with zod,
// call server/db.ts for data and server/services/* for external integrations.
// Auth is provided by _core — do NOT reimplement sessions. Access levels:
// publicProcedure (anyone) / protectedProcedure (ctx.user set) / adminProcedure.
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { router, publicProcedure, protectedProcedure } from "./_core/trpc";
import { authProvider, registerLocalUser, AuthError, EmailTakenError } from "./_core/auth";
import * as q from "./db";

// Auth: login/logout are provider-agnostic (go through the AuthProvider).
// signup is LOCAL-only (SSO signup happens at the IdP) — guard if you switch.
const authRouter = router({
  me: publicProcedure.query(({ ctx }) => ctx.user),

  signup: publicProcedure
    .input(z.object({ email: z.email(), password: z.string().min(8), name: z.string().optional() }))
    .mutation(async ({ ctx, input }) => {
      try {
        const user = await registerLocalUser(input.email, input.password, input.name);
        await authProvider().login(ctx.c, input.email, input.password); // set session cookie
        return user;
      } catch (e: unknown) {
        // CONFLICT, not a 500: the request was well-formed, the address is just
        // taken. registerLocalUser has already turned the driver's SQLSTATE
        // 23505 into this type — never pattern-match a DB error message here,
        // Drizzle hides it behind a "Failed query: <sql>" wrapper.
        if (e instanceof EmailTakenError) throw new TRPCError({ code: "CONFLICT", message: e.message });
        throw e;
      }
    }),

  login: publicProcedure
    .input(z.object({ email: z.email(), password: z.string() }))
    .mutation(async ({ ctx, input }) => {
      try {
        return await authProvider().login(ctx.c, input.email, input.password);
      } catch (e) {
        if (e instanceof AuthError) throw new TRPCError({ code: "UNAUTHORIZED", message: e.message });
        throw e;
      }
    }),

  logout: publicProcedure.mutation(async ({ ctx }) => {
    await authProvider().logout(ctx.c);
    return { ok: true };
  }),
});

// ── Lists ────────────────────────────────────────────────────────────────────
// Every procedure is protectedProcedure, so ctx.user is guaranteed. Every call
// passes ctx.user.id down to server/db.ts, which puts it in the WHERE clause.
// A list that exists but belongs to someone else is reported as NOT_FOUND, not
// FORBIDDEN: a 403 would confirm the id is real and let an attacker enumerate.
const listsRouter = router({
  list: protectedProcedure.query(({ ctx }) => q.listListsByOwner(ctx.user.id)),

  get: protectedProcedure.input(z.object({ id: z.uuid() })).query(async ({ ctx, input }) => {
    const list = await q.getList(input.id, ctx.user.id);
    if (!list) throw new TRPCError({ code: "NOT_FOUND", message: "That list does not exist." });
    const rows = await q.listItems(input.id, ctx.user.id);
    return { list, items: rows };
  }),

  create: protectedProcedure
    .input(z.object({ name: z.string().trim().min(1, "Give the list a name.").max(120) }))
    .mutation(({ ctx, input }) => q.createList({ ownerId: ctx.user.id, name: input.name })),

  rename: protectedProcedure
    .input(z.object({ id: z.uuid(), name: z.string().trim().min(1, "Give the list a name.").max(120) }))
    .mutation(async ({ ctx, input }) => {
      const row = await q.renameList(input.id, ctx.user.id, input.name);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "That list does not exist." });
      return row;
    }),

  remove: protectedProcedure.input(z.object({ id: z.uuid() })).mutation(async ({ ctx, input }) => {
    const ok = await q.deleteList(input.id, ctx.user.id);
    if (!ok) throw new TRPCError({ code: "NOT_FOUND", message: "That list does not exist." });
    return { ok: true };
  }),
});

// ── Items ────────────────────────────────────────────────────────────────────
// `dueDate` is a bare calendar day (YYYY-MM-DD), never an instant: the user
// picked a day, not a moment. Validated as a real ISO date so "2026-02-30" is
// refused at the boundary rather than silently becoming March 2nd in Postgres.
const dueDateSchema = z.iso.date({ error: "Pick a valid date." });

// Adding an item checks the parent list is the caller's first, so a caller
// cannot append items into someone else's list by supplying its id.
const itemsRouter = router({
  create: protectedProcedure
    .input(
      z.object({
        listId: z.uuid(),
        text: z.string().trim().min(1, "Type something first.").max(500),
        dueDate: dueDateSchema.nullish(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const list = await q.getList(input.listId, ctx.user.id);
      if (!list) throw new TRPCError({ code: "NOT_FOUND", message: "That list does not exist." });
      return q.createItem({
        listId: input.listId,
        ownerId: ctx.user.id,
        text: input.text,
        dueDate: input.dueDate ?? null,
      });
    }),

  // Text and due date move together, and `dueDate` is nullable-but-required:
  // the client always sends the item's full state, so null unambiguously means
  // "clear the date" rather than "I forgot to include it".
  update: protectedProcedure
    .input(
      z.object({
        id: z.uuid(),
        text: z.string().trim().min(1, "Type something first.").max(500),
        dueDate: dueDateSchema.nullable(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const row = await q.updateItem(input.id, ctx.user.id, {
        text: input.text,
        dueDate: input.dueDate,
      });
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "That item does not exist." });
      return row;
    }),

  setDone: protectedProcedure
    .input(z.object({ id: z.uuid(), done: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const row = await q.setItemDone(input.id, ctx.user.id, input.done);
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "That item does not exist." });
      return row;
    }),

  remove: protectedProcedure.input(z.object({ id: z.uuid() })).mutation(async ({ ctx, input }) => {
    const ok = await q.deleteItem(input.id, ctx.user.id);
    if (!ok) throw new TRPCError({ code: "NOT_FOUND", message: "That item does not exist." });
    return { ok: true };
  }),

  // Reorder. `orderedIds` must be exactly the list's current item set; db.ts
  // verifies that against owner-scoped rows, so an id from another user's list
  // is refused rather than silently written to.
  reorder: protectedProcedure
    .input(z.object({ listId: z.uuid(), orderedIds: z.array(z.uuid()).max(1000) }))
    .mutation(async ({ ctx, input }) => {
      const list = await q.getList(input.listId, ctx.user.id);
      if (!list) throw new TRPCError({ code: "NOT_FOUND", message: "That list does not exist." });
      const ok = await q.reorderItems(input.listId, ctx.user.id, input.orderedIds);
      if (!ok) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "That order does not match the items in this list — reload and try again.",
        });
      }
      return { ok: true };
    }),

  // Clear completed. Scoped by list + owner + done=true in one WHERE, so it can
  // only ever remove the caller's own finished items.
  clearCompleted: protectedProcedure
    .input(z.object({ listId: z.uuid() }))
    .mutation(async ({ ctx, input }) => {
      const list = await q.getList(input.listId, ctx.user.id);
      if (!list) throw new TRPCError({ code: "NOT_FOUND", message: "That list does not exist." });
      const removed = await q.clearCompletedItems(input.listId, ctx.user.id);
      return { removed };
    }),
});

export const appRouter = router({
  auth: authRouter,
  lists: listsRouter,
  items: itemsRouter,
});

export type AppRouter = typeof appRouter;
