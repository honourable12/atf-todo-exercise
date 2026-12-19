import { useMemo, useState, type DragEvent, type FormEvent } from "react";
import { Link, useLocation, useRoute } from "wouter";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calendar,
  Check,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { trpc } from "@/_core/trpc";
import AppShell from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dueLabel, formatDay, isOverdue, todayISO } from "@/lib/due";

type Item = {
  id: string;
  text: string;
  done: boolean;
  dueDate: string | null;
};

type Filter = "all" | "open" | "done";

export default function ListDetail() {
  const [, params] = useRoute("/lists/:id");
  const listId = params?.id ?? "";
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();

  // Computed once per render from the VIEWER's clock, not the server's. Reading
  // it here (rather than in a helper that calls new Date() internally) keeps
  // every row on the page agreeing about what "today" is, even if the page is
  // left open across midnight.
  const today = todayISO();

  const detail = trpc.lists.get.useQuery({ id: listId }, { enabled: !!listId });

  // Every mutation invalidates the detail query, so the page always reflects the
  // server rather than an optimistic guess that could drift.
  const refresh = () => utils.lists.get.invalidate({ id: listId });
  const addItem = trpc.items.create.useMutation({ onSuccess: refresh });
  const editItem = trpc.items.update.useMutation({ onSuccess: refresh });
  const toggleItem = trpc.items.setDone.useMutation({ onSuccess: refresh });
  const removeItem = trpc.items.remove.useMutation({ onSuccess: refresh });
  const reorder = trpc.items.reorder.useMutation({
    onSuccess: () => {
      setOrderOverride(null);
      void refresh();
    },
    onError: () => {
      // The server refused the order (someone else changed the list, or the set
      // no longer matches). Drop the local guess and show what is really there.
      setOrderOverride(null);
      void refresh();
    },
  });
  const clearCompleted = trpc.items.clearCompleted.useMutation({ onSuccess: refresh });
  const renameList = trpc.lists.rename.useMutation({
    onSuccess: () => {
      void refresh();
      void utils.lists.list.invalidate();
    },
  });
  const removeList = trpc.lists.remove.useMutation({
    onSuccess: () => {
      void utils.lists.list.invalidate();
      navigate("/lists");
    },
  });

  const [newText, setNewText] = useState("");
  const [newDue, setNewDue] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");
  const [editDue, setEditDue] = useState("");

  const [renaming, setRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState("");

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const [filter, setFilter] = useState<Filter>("all");

  // Local order while a drag is in flight, so the row lands where the user
  // dropped it instead of snapping back for the length of a round trip.
  const [orderOverride, setOrderOverride] = useState<string[] | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  async function onAdd(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAddError(null);
    const text = newText.trim();
    if (!text) {
      setAddError("Type something to add.");
      return;
    }
    try {
      await addItem.mutateAsync({ listId, text, dueDate: newDue || null });
      setNewText("");
      setNewDue("");
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Could not add that item.");
    }
  }

  function startEdit(item: Item) {
    setEditingId(item.id);
    setEditText(item.text);
    setEditDue(item.dueDate ?? "");
  }

  async function onSaveEdit(id: string) {
    const text = editText.trim();
    if (!text) return;
    // Empty string → null: the edit form always submits the item's whole state,
    // so clearing the field is how the user clears the date.
    await editItem.mutateAsync({ id, text, dueDate: editDue || null });
    setEditingId(null);
    setEditText("");
    setEditDue("");
  }

  async function onSaveRename(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = nameDraft.trim();
    if (!name) return;
    await renameList.mutateAsync({ id: listId, name });
    setRenaming(false);
  }

  const data = detail.data as { list: { id: string; name: string }; items: Item[] } | undefined;

  // Apply the in-flight drag order, if any, before splitting into open/done.
  const ordered = useMemo(() => {
    if (!data) return [] as Item[];
    if (!orderOverride) return data.items;
    const byId = new Map(data.items.map((i) => [i.id, i]));
    const out: Item[] = [];
    for (const id of orderOverride) {
      const it = byId.get(id);
      if (it) {
        out.push(it);
        byId.delete(id);
      }
    }
    // Anything the override did not mention (e.g. just added) keeps its place.
    for (const it of data.items) if (byId.has(it.id)) out.push(it);
    return out;
  }, [data, orderOverride]);

  if (detail.isLoading) {
    return (
      <AppShell>
        <div className="space-y-4" aria-busy="true">
          <div className="h-8 w-48 animate-pulse rounded-md bg-secondary" />
          <div className="h-11 animate-pulse rounded-lg bg-secondary" />
          <div className="h-14 animate-pulse rounded-lg bg-secondary" />
          <div className="h-14 animate-pulse rounded-lg bg-secondary" />
        </div>
      </AppShell>
    );
  }

  if (detail.isError || !data) {
    return (
      <AppShell>
        <div className="rounded-xl border border-border bg-card p-8 text-center">
          <h1 className="text-lg font-semibold">List not found</h1>
          <p className="mx-auto mt-1.5 max-w-sm text-sm text-muted-foreground">
            This list does not exist, or it belongs to another account.
          </p>
          <Button asChild variant="outline" className="mt-5">
            <Link to="/lists">Back to your lists</Link>
          </Button>
        </div>
      </AppShell>
    );
  }

  const { list } = data;
  const open = ordered.filter((i) => !i.done);
  const done = ordered.filter((i) => i.done);
  const overdue = open.filter((i) => isOverdue(i.dueDate, i.done, today)).length;

  const visible = filter === "open" ? open : filter === "done" ? done : ordered;

  // Reordering is only offered where the visual order IS the stored order: the
  // All and Open views. In the Done view the rows are a filtered slice, and
  // dragging one would have no honest meaning.
  const canReorder = filter !== "done" && visible.length > 1;

  function commitOrder(nextVisible: Item[]) {
    // Rebuild the full list: the visible slice in its new order, then whatever
    // the filter hid, in the order it already had.
    const visibleIds = new Set(nextVisible.map((i) => i.id));
    const rest = ordered.filter((i) => !visibleIds.has(i.id));
    const nextAll = [...nextVisible, ...rest];
    setOrderOverride(nextAll.map((i) => i.id));
    reorder.mutate({ listId, orderedIds: nextAll.map((i) => i.id) });
  }

  function move(item: Item, direction: -1 | 1) {
    const idx = visible.findIndex((i) => i.id === item.id);
    const target = idx + direction;
    if (idx < 0 || target < 0 || target >= visible.length) return;
    const next = [...visible];
    [next[idx], next[target]] = [next[target], next[idx]];
    commitOrder(next);
  }

  function onDrop(e: DragEvent<HTMLLIElement>, overId: string) {
    e.preventDefault();
    const fromId = draggingId;
    setDraggingId(null);
    if (!fromId || fromId === overId) return;
    const from = visible.findIndex((i) => i.id === fromId);
    const to = visible.findIndex((i) => i.id === overId);
    if (from < 0 || to < 0) return;
    const next = [...visible];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    commitOrder(next);
  }

  const filters: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: ordered.length },
    { key: "open", label: "Open", count: open.length },
    { key: "done", label: "Done", count: done.length },
  ];

  return (
    <AppShell>
      <Link
        to="/lists"
        className="mb-6 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All lists
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        {renaming ? (
          <form onSubmit={(e) => void onSaveRename(e)} className="flex w-full max-w-md items-center gap-2">
            <Input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              aria-label="List name"
              maxLength={120}
              autoFocus
              className="h-10"
            />
            <Button type="submit" size="sm" disabled={renameList.isPending}>
              Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setRenaming(false)}>
              Cancel
            </Button>
          </form>
        ) : (
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{list.name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span>
                {open.length === 0
                  ? ordered.length === 0
                    ? "Nothing here yet"
                    : "All done — nice work"
                  : `${open.length} open · ${done.length} done`}
              </span>
              {overdue > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-medium text-destructive">
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    {overdue} overdue
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {!renaming && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setNameDraft(list.name);
                setRenaming(true);
              }}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              Rename
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete
            </Button>
          </div>
        )}
      </div>

      {/* Delete confirmation — an inline two-step, not a browser confirm(), so it
          is styled, keyboard-reachable and works the same on a phone. */}
      {confirmDelete && (
        <div
          role="alertdialog"
          aria-labelledby="confirm-title"
          className="mb-6 rounded-xl border border-destructive/30 bg-destructive/5 p-5"
        >
          <h2 id="confirm-title" className="text-sm font-semibold text-destructive">
            Delete “{list.name}”?
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            This removes the list and all {ordered.length} item{ordered.length === 1 ? "" : "s"} in it. It
            cannot be undone.
          </p>
          <div className="mt-4 flex gap-2">
            <Button
              variant="destructive"
              size="sm"
              disabled={removeList.isPending}
              onClick={() => removeList.mutate({ id: listId })}
            >
              {removeList.isPending ? "Deleting…" : "Yes, delete it"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setConfirmDelete(false)}>
              Keep it
            </Button>
          </div>
        </div>
      )}

      <form onSubmit={(e) => void onAdd(e)} className="mb-5" noValidate>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={newText}
            onChange={(e) => setNewText(e.target.value)}
            placeholder="Add an item…"
            aria-label="New item"
            maxLength={500}
            className="h-11 flex-1 bg-card"
          />
          <DateField
            value={newDue}
            onChange={setNewDue}
            label="Due date for the new item"
            className="h-11 bg-card sm:w-[11.5rem]"
          />
          <Button type="submit" className="h-11 shrink-0" disabled={addItem.isPending}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add
          </Button>
        </div>
        {addError && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {addError}
          </p>
        )}
      </form>

      {/* Filter bar. Rendered even when the list is empty so the control does not
          appear and vanish as items come and go. */}
      {ordered.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="Filter items"
            className="inline-flex rounded-lg border border-border bg-card p-0.5"
          >
            {filters.map((f) => (
              <button
                key={f.key}
                role="tab"
                type="button"
                aria-selected={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={
                  "rounded-md px-3 py-1.5 text-sm font-medium transition-colors " +
                  (filter === f.key
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground")
                }
              >
                {f.label}
                <span className="ml-1.5 text-xs opacity-70">{f.count}</span>
              </button>
            ))}
          </div>

          {done.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear completed
            </Button>
          )}
        </div>
      )}

      {confirmClear && (
        <div
          role="alertdialog"
          aria-labelledby="clear-title"
          className="mb-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4"
        >
          <h2 id="clear-title" className="text-sm font-semibold text-destructive">
            Clear {done.length} completed item{done.length === 1 ? "" : "s"}?
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">They are removed for good.</p>
          <div className="mt-3 flex gap-2">
            <Button
              variant="destructive"
              size="sm"
              disabled={clearCompleted.isPending}
              onClick={() => {
                void (async () => {
                  await clearCompleted.mutateAsync({ listId });
                  setConfirmClear(false);
                  if (filter === "done") setFilter("all");
                })();
              }}
            >
              {clearCompleted.isPending ? "Clearing…" : "Yes, clear them"}
            </Button>
            <Button variant="outline" size="sm" onClick={() => setConfirmClear(false)}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {ordered.length === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
          <h2 className="text-base font-semibold">This list is empty</h2>
          <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">
            Add your first item above. Tick it off when it is done — a due date is optional.
          </p>
        </div>
      )}

      {ordered.length > 0 && visible.length === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-card/50 px-6 py-10 text-center">
          <h2 className="text-base font-semibold">
            {filter === "open" ? "Nothing open" : "Nothing done yet"}
          </h2>
          <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">
            {filter === "open"
              ? "Every item in this list is ticked off."
              : "Tick an item off and it will show up here."}
          </p>
        </div>
      )}

      {visible.length > 0 && (
        <ul className="space-y-2">
          {visible.map((item, idx) => (
            <ItemRow
              key={item.id}
              item={item}
              today={today}
              editing={editingId === item.id}
              editText={editText}
              editDue={editDue}
              onEditText={setEditText}
              onEditDue={setEditDue}
              onStartEdit={() => startEdit(item)}
              onCancelEdit={() => setEditingId(null)}
              onSaveEdit={() => void onSaveEdit(item.id)}
              onToggle={() => toggleItem.mutate({ id: item.id, done: !item.done })}
              onDelete={() => removeItem.mutate({ id: item.id })}
              draggable={canReorder}
              dragging={draggingId === item.id}
              onDragStart={() => setDraggingId(item.id)}
              onDragEnd={() => setDraggingId(null)}
              onDropOn={(e) => onDrop(e, item.id)}
              onMoveUp={idx > 0 ? () => move(item, -1) : undefined}
              onMoveDown={idx < visible.length - 1 ? () => move(item, 1) : undefined}
            />
          ))}
        </ul>
      )}

      {canReorder && (
        <p className="mt-4 text-xs text-muted-foreground">
          Drag a row to reorder it, or use the arrow buttons — the order is saved to your account.
        </p>
      )}
    </AppShell>
  );
}

/**
 * A native date input with its own visible label, plus a clear button when a
 * date is set. Native is the right call here: it opens the platform's own
 * picker (a wheel on iOS, a calendar on desktop), it is keyboard-operable for
 * free, and it announces as a date field to screen readers — all things a
 * hand-rolled picker would have to re-earn.
 */
function DateField({
  value,
  onChange,
  label,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className="relative">
      <Input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={label}
        className={(className ?? "") + (value ? " pr-8" : "")}
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Clear due date"
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

function ItemRow({
  item,
  today,
  editing,
  editText,
  editDue,
  onEditText,
  onEditDue,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onToggle,
  onDelete,
  draggable,
  dragging,
  onDragStart,
  onDragEnd,
  onDropOn,
  onMoveUp,
  onMoveDown,
}: {
  item: Item;
  today: string;
  editing: boolean;
  editText: string;
  editDue: string;
  onEditText: (v: string) => void;
  onEditDue: (v: string) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
  draggable: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDropOn: (e: DragEvent<HTMLLIElement>) => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}) {
  if (editing) {
    return (
      <li className="rounded-lg border border-primary/40 bg-card px-3 py-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            value={editText}
            onChange={(e) => onEditText(e.target.value)}
            aria-label="Edit item text"
            maxLength={500}
            autoFocus
            className="h-9 flex-1"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onSaveEdit();
              }
              if (e.key === "Escape") onCancelEdit();
            }}
          />
          <DateField
            value={editDue}
            onChange={onEditDue}
            label="Due date"
            className="h-9 sm:w-[11.5rem]"
          />
          <div className="flex items-center gap-1">
            <Button size="sm" onClick={onSaveEdit} aria-label="Save item">
              Save
            </Button>
            <Button size="icon" variant="ghost" onClick={onCancelEdit} aria-label="Cancel edit">
              <X className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </li>
    );
  }

  // A done item is never "overdue": it is finished, and the label says so rather
  // than shouting at the user about a date that has stopped mattering.
  const overdue = isOverdue(item.dueDate, item.done, today);

  return (
    <li
      draggable={draggable}
      onDragStart={(e) => {
        // Firefox refuses to start a drag without data on the transfer.
        e.dataTransfer.setData("text/plain", item.id);
        e.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        if (!draggable) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
      }}
      onDrop={onDropOn}
      className={
        "group flex items-center gap-2 rounded-lg border px-2.5 py-2.5 shadow-sm transition-opacity sm:gap-3 sm:px-3 " +
        (overdue ? "border-destructive/40 bg-destructive/5 " : "border-border bg-card ") +
        (dragging ? "opacity-40" : "")
      }
    >
      {draggable && (
        <span
          className="hidden shrink-0 cursor-grab text-muted-foreground/60 active:cursor-grabbing sm:block"
          aria-hidden="true"
          title="Drag to reorder"
        >
          <GripVertical className="h-4 w-4" />
        </span>
      )}

      <button
        type="button"
        onClick={onToggle}
        aria-pressed={item.done}
        aria-label={item.done ? `Mark “${item.text}” as not done` : `Mark “${item.text}” as done`}
        className={
          "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors " +
          (item.done
            ? "border-primary bg-primary text-primary-foreground"
            : overdue
              ? "border-destructive bg-background hover:border-primary"
              : "border-input bg-background hover:border-primary")
        }
      >
        {item.done && <Check className="h-3 w-3" aria-hidden="true" strokeWidth={3} />}
      </button>

      <div className="min-w-0 flex-1">
        <span
          className={
            "block break-words text-sm " +
            (item.done ? "text-muted-foreground line-through" : "text-foreground")
          }
        >
          {item.text}
        </span>
        {item.dueDate && (
          <span
            className={
              "mt-0.5 inline-flex items-center gap-1 text-xs " +
              (overdue ? "font-medium text-destructive" : "text-muted-foreground")
            }
          >
            {overdue ? (
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Calendar className="h-3 w-3" aria-hidden="true" />
            )}
            {/* Relative wording for an open item ("3 days overdue", "Due today");
                a plain date for a done one, since its deadline no longer applies. */}
            {item.done ? formatDay(item.dueDate, today) : dueLabel(item.dueDate, today)}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        {/* Keyboard/mobile reorder. HTML5 drag does not fire on a touchscreen, so
            these arrows are the accessible path to the same operation. */}
        {draggable && (onMoveUp || onMoveDown) && (
          <div className="flex flex-col">
            <button
              type="button"
              onClick={onMoveUp}
              disabled={!onMoveUp}
              aria-label={`Move “${item.text}” up`}
              className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-25"
            >
              <ArrowUp className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onMoveDown}
              disabled={!onMoveDown}
              aria-label={`Move “${item.text}” down`}
              className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-25"
            >
              <ArrowDown className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        )}
        <Button size="icon" variant="ghost" onClick={onStartEdit} aria-label={`Edit “${item.text}”`}>
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
        <Button size="icon" variant="ghost" onClick={onDelete} aria-label={`Delete “${item.text}”`}>
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
    </li>
  );
}
