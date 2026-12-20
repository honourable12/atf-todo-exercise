import { describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { makeCaller } from "./_core/test-caller";

// Full rationale for what gets mocked below (and why ./_core/trpc doesn't
// need to be) lives on server/_core/test-caller.ts, next to makeCaller —
// mock every _core module routers.ts touches.
vi.mock("./_core/auth", () => {
  class AuthError extends Error {}
  return {
    authProvider: () => ({ login: vi.fn(), logout: vi.fn(), getSession: vi.fn() }),
    registerLocalUser: vi.fn(),
    AuthError,
    EmailTakenError: class EmailTakenError extends AuthError {},
  };
});

vi.mock("./db", () => ({
  listListsByOwner: vi.fn(),
  getList: vi.fn(),
  createList: vi.fn(),
  renameList: vi.fn(),
  deleteList: vi.fn(),
  listItems: vi.fn(),
  createItem: vi.fn(),
  updateItem: vi.fn(),
  setItemDone: vi.fn(),
  deleteItem: vi.fn(),
  reorderItems: vi.fn(),
  clearCompletedItems: vi.fn(),
}));

const { registerLocalUser, EmailTakenError } = await import("./_core/auth");
const q = await import("./db");

// Regression (observed 2026-08-26, published app): signing up twice with the
// same email answered 500 INTERNAL_SERVER_ERROR whose message was the raw
// Drizzle failure — the INSERT statement plus every bound param, bcrypt hash
// included — which the signup form then printed at the user. The mapping now
// hangs off a type (EmailTakenError from _core/auth), not a regex over a
// driver-specific message.
describe("auth.signup", () => {
  const anonymous = { c: {} as never, db: {} as never, user: null };

  it("maps an already-registered email to TRPCError CONFLICT, not a 500", async () => {
    vi.mocked(registerLocalUser).mockRejectedValueOnce(
      new EmailTakenError("That email is already registered — try logging in instead."),
    );
    const caller = makeCaller(anonymous);

    const err = await caller.auth
      .signup({ email: "asce1885@gmail.com", password: "hunter2hunter2", name: "asce" })
      .catch((e) => e);

    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("CONFLICT");
    expect((err as TRPCError).message).toMatch(/already registered/i);
    expect((err as TRPCError).message).not.toMatch(/insert into|Failed query|params:|\$2b\$/);
  });
});

// ── Ownership isolation ──────────────────────────────────────────────────────
// The brief's hardest requirement: one user can never read or change another
// user's data, including by editing URLs or API requests. These tests assert
// that the router passes the CALLER's id down to the data layer (so the WHERE
// clause is always owner-scoped) and that a row belonging to someone else is
// reported as NOT_FOUND rather than being returned.
describe("lists and items are owner-scoped", () => {
  const alice = { c: {} as never, db: {} as never, user: { id: "alice-id" } as never };

  it("lists.list queries only the caller's rows", async () => {
    vi.mocked(q.listListsByOwner).mockResolvedValueOnce([]);
    await makeCaller(alice).lists.list();
    expect(q.listListsByOwner).toHaveBeenCalledWith("alice-id");
  });

  it("lists.get returns NOT_FOUND for a list owned by someone else", async () => {
    // The data layer is owner-scoped, so another user's list simply does not
    // match — it comes back null, and the router must not leak that it exists.
    vi.mocked(q.getList).mockResolvedValueOnce(null as never);
    const err = await makeCaller(alice)
      .lists.get({ id: "11111111-1111-4111-8111-111111111111" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
    expect(q.getList).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111", "alice-id");
  });

  it("lists.rename returns NOT_FOUND when the update matched no owned row", async () => {
    vi.mocked(q.renameList).mockResolvedValueOnce(null as never);
    const err = await makeCaller(alice)
      .lists.rename({ id: "11111111-1111-4111-8111-111111111111", name: "Hijacked" })
      .catch((e) => e);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
    expect(q.renameList).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
      "alice-id",
      "Hijacked",
    );
  });

  it("lists.remove returns NOT_FOUND when nothing was deleted", async () => {
    vi.mocked(q.deleteList).mockResolvedValueOnce(false);
    const err = await makeCaller(alice)
      .lists.remove({ id: "11111111-1111-4111-8111-111111111111" })
      .catch((e) => e);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
  });

  it("items.create refuses to append into a list the caller does not own", async () => {
    vi.mocked(q.getList).mockResolvedValueOnce(null as never);
    const err = await makeCaller(alice)
      .items.create({ listId: "11111111-1111-4111-8111-111111111111", text: "sneaky" })
      .catch((e) => e);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
    // The insert must never have been attempted.
    expect(q.createItem).not.toHaveBeenCalled();
  });

  it("items.setDone scopes the update to the caller", async () => {
    vi.mocked(q.setItemDone).mockResolvedValueOnce(null as never);
    const err = await makeCaller(alice)
      .items.setDone({ id: "22222222-2222-4222-8222-222222222222", done: true })
      .catch((e) => e);
    expect((err as TRPCError).code).toBe("NOT_FOUND");
    expect(q.setItemDone).toHaveBeenCalledWith(
      "22222222-2222-4222-8222-222222222222",
      "alice-id",
      true,
    );
  });

  it("rejects an unauthenticated caller before touching the data layer", async () => {
    const err = await makeCaller({ c: {} as never, db: {} as never, user: null })
      .lists.list()
      .catch((e) => e);
    expect((err as TRPCError).code).toBe("UNAUTHORIZED");
    expect(q.listListsByOwner).not.toHaveBeenCalled();
  });

  it("rejects an empty list name at the schema boundary", async () => {
    const err = await makeCaller(alice).lists.create({ name: "   " }).catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
  });
});
