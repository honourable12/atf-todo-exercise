import { describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";
import { makeCaller } from "./_core/test-caller";

// Same mocking shape as routers.test.ts — see server/_core/test-caller.ts for
// why every _core module routers.ts touches has to be mocked.
vi.mock("./_core/auth", () => {
  class AuthError extends Error {}
  return {
    authProvider: () => ({ login: vi.fn(), logout: vi.fn(), getSession: vi.fn() }),
    registerLocalUser: vi.fn(),
    AuthError,
    EmailTakenError: class EmailTakenError extends AuthError {},
  };
});

vi.mock("./_core/storage", () => ({
  storageCommit: vi.fn(),
  storageDeleteOwned: vi.fn(),
  storageListByOwner: vi.fn(),
  storagePutUrl: vi.fn(),
  StorageError: class StorageError extends Error {
    code: string;
    constructor(message: string, code: string) {
      super(message);
      this.code = code;
    }
  },
}));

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
}));

const q = await import("./db");

const LIST_ID = "11111111-1111-4111-8111-111111111111";
const ITEM_ID = "22222222-2222-4222-8222-222222222222";
const alice = { c: {} as never, db: {} as never, user: { id: "alice-id" } as never };

describe("due dates", () => {
  it("stores the date supplied when an item is created", async () => {
    vi.mocked(q.getList).mockResolvedValueOnce({ id: LIST_ID } as never);
    vi.mocked(q.createItem).mockResolvedValueOnce({ id: ITEM_ID } as never);

    await makeCaller(alice).items.create({
      listId: LIST_ID,
      text: "Ship the app",
      dueDate: "2026-12-16",
    });

    expect(q.createItem).toHaveBeenCalledWith({
      listId: LIST_ID,
      ownerId: "alice-id",
      text: "Ship the app",
      dueDate: "2026-12-16",
    });
  });

  it("creates an item with no date when none is given", async () => {
    vi.mocked(q.getList).mockResolvedValueOnce({ id: LIST_ID } as never);
    vi.mocked(q.createItem).mockResolvedValueOnce({ id: ITEM_ID } as never);

    await makeCaller(alice).items.create({ listId: LIST_ID, text: "No deadline" });

    expect(q.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ dueDate: null }),
    );
  });

  it("changes the date on edit", async () => {
    vi.mocked(q.updateItem).mockResolvedValueOnce({ id: ITEM_ID } as never);

    await makeCaller(alice).items.update({
      id: ITEM_ID,
      text: "Ship the app",
      dueDate: "2026-12-20",
    });

    expect(q.updateItem).toHaveBeenCalledWith(ITEM_ID, "alice-id", {
      text: "Ship the app",
      dueDate: "2026-12-20",
    });
  });

  // Clearing must be expressible. Because the procedure takes a nullable but
  // REQUIRED dueDate, `null` unambiguously means "remove the date" instead of
  // being indistinguishable from a caller that simply omitted the field.
  it("clears the date when null is sent", async () => {
    vi.mocked(q.updateItem).mockResolvedValueOnce({ id: ITEM_ID } as never);

    await makeCaller(alice).items.update({ id: ITEM_ID, text: "Ship the app", dueDate: null });

    expect(q.updateItem).toHaveBeenCalledWith(ITEM_ID, "alice-id", {
      text: "Ship the app",
      dueDate: null,
    });
  });

  it("requires dueDate on update so clearing and omitting cannot be confused", async () => {
    const err = await makeCaller(alice)
      .items.update({ id: ITEM_ID, text: "Ship the app" } as never)
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
    expect(q.updateItem).not.toHaveBeenCalled();
  });

  // "2026-02-30" matches the YYYY-MM-DD shape but is not a day that exists.
  // Accepting it would let Postgres silently roll it to March 2nd, so the item
  // would come back due on a date the user never picked.
  it("rejects a date that is not a real calendar day", async () => {
    const err = await makeCaller(alice)
      .items.update({ id: ITEM_ID, text: "Ship the app", dueDate: "2026-02-30" })
      .catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
    expect(q.updateItem).not.toHaveBeenCalled();
  });

  it("rejects a due date that is not in YYYY-MM-DD form", async () => {
    const err = await makeCaller(alice)
      .items.update({ id: ITEM_ID, text: "Ship the app", dueDate: "16/12/2026" })
      .catch((e) => e);
    expect((err as TRPCError).code).toBe("BAD_REQUEST");
    expect(q.updateItem).not.toHaveBeenCalled();
  });

  // The date must not become a way around ownership: the edit still has to
  // match the caller's id, and a non-match is reported as NOT_FOUND.
  it("still scopes a dated edit to the caller and reports NOT_FOUND otherwise", async () => {
    vi.mocked(q.updateItem).mockResolvedValueOnce(null as never);

    const err = await makeCaller(alice)
      .items.update({ id: ITEM_ID, text: "Hijacked", dueDate: "2026-12-16" })
      .catch((e) => e);

    expect((err as TRPCError).code).toBe("NOT_FOUND");
    expect(q.updateItem).toHaveBeenCalledWith(ITEM_ID, "alice-id", {
      text: "Hijacked",
      dueDate: "2026-12-16",
    });
  });
});
