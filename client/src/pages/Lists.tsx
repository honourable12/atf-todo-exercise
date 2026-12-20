import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowRight, ListChecks, Plus } from "lucide-react";
import { trpc } from "@/_core/trpc";
import AppShell from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function Lists() {
  const utils = trpc.useUtils();
  const lists = trpc.lists.list.useQuery();
  const create = trpc.lists.create.useMutation({
    onSuccess: () => utils.lists.list.invalidate(),
  });
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Give your list a name first.");
      return;
    }
    try {
      await create.mutateAsync({ name: trimmed });
      setName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create that list.");
    }
  }

  return (
    <AppShell>
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Your lists</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Everything here is private to your account.
        </p>
      </div>

      <form onSubmit={(e) => void onCreate(e)} className="mb-8" noValidate>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name a new list — e.g. Launch checklist"
            aria-label="New list name"
            maxLength={120}
            className="h-11 bg-card"
          />
          <Button type="submit" className="h-11 shrink-0" disabled={create.isPending}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {create.isPending ? "Creating…" : "Create list"}
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-sm text-destructive">
            {error}
          </p>
        )}
      </form>

      {lists.isLoading && (
        <div className="space-y-3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[76px] animate-pulse rounded-xl border border-border bg-card/60" />
          ))}
        </div>
      )}

      {lists.isError && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5">
          <p className="text-sm font-medium text-destructive">Could not load your lists.</p>
          <p className="mt-1 text-sm text-muted-foreground">Check your connection and try again.</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => void lists.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {lists.data?.length === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-card/50 px-6 py-14 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
            <ListChecks className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 className="mt-4 text-base font-semibold">No lists yet</h2>
          <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">
            A list is a group of things to get done. Name one above and it appears here.
          </p>
        </div>
      )}

      {!!lists.data?.length && (
        <ul className="space-y-3">
          {lists.data.map((list) => (
            <li key={list.id}>
              <Link
                to={`/lists/${list.id}`}
                className="group flex items-center justify-between gap-4 rounded-xl border border-border bg-card px-5 py-4 shadow-sm transition-colors hover:border-primary/40 hover:bg-card"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{list.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {list.totalCount === 0
                      ? "No items yet"
                      : `${list.openCount} open · ${list.totalCount} total`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span
                    className={
                      list.openCount > 0
                        ? "rounded-full bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent-foreground"
                        : "rounded-full bg-secondary px-2.5 py-1 text-xs font-medium text-muted-foreground"
                    }
                  >
                    {list.openCount} open
                  </span>
                  <ArrowRight
                    className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
