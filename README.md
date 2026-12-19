# ATF To-Do

A small, deliberately well-built multi-user to-do app, built for the ATF team
warm-up challenge: take a simple product from an empty repo to a live, public URL
that works for real users.

Each person signs up, keeps their own named lists, and ticks items off. The point
of the exercise is craft — authentication, ownership isolation, responsive UI,
real deployment — not feature count.

---

## What was built

### Authentication
- Sign up with email + password (password confirmed on the form, minimum 8 characters).
- Log in and log out.
- The session is an **httpOnly, SameSite cookie** holding a signed JWT (30-day
  expiry), so it survives page refreshes and browser restarts until the user logs
  out or it expires.
- Signed-out visitors are redirected to `/login` by a route guard, and the API
  refuses them independently — the guard is convenience, not the security boundary.
- Clear, specific errors for: wrong credentials, an email that is already
  registered, empty fields, mismatched passwords, and a too-short password.

### Lists
- Create a list with a name (1–120 characters, trimmed).
- Rename a list inline.
- Delete a list behind an explicit two-step confirmation that names the list and
  says how many items go with it.
- A user sees only their own lists, each with its open-item count.

### Items
- Add an item (1–500 characters), optionally with a due date.
- Edit an item's text inline (Enter saves, Escape cancels), and change or clear its
  due date in the same edit.
- Mark an item done, and mark it not done again.
- Done items are struck through, muted, and moved into a separate "Done" section
  below the open items.
- Delete an item.
- Each list header shows how many items are open.

### Due dates and overdue highlighting
- An item can carry an optional due date, set when adding it and changed or
  cleared when editing it.
- An open item whose due date has passed is highlighted: a red left border, a
  tinted background, a red checkbox ring, and a red "N days overdue" label with a
  warning icon. The list header also shows a total overdue count.
- **A done item is never shown as overdue.** Finishing something late is finished;
  flagging it red afterwards would punish the user for completing the work. A done
  item shows its plain date instead.
- An item due **today** is not overdue — the day is not over.
- The due date is stored as a **calendar day** (`date`, `YYYY-MM-DD`), not a
  timestamp. That is deliberate: store a timestamp and "due today" is wrong for
  every user outside the server's timezone — a task due on the 16th reads as
  overdue at 23:00 on the 15th in Lagos and still-future at 23:00 on the 16th in
  Auckland. "Overdue" is therefore judged against the **viewer's own** today, in
  `client/src/lib/due.ts`.
- `"2026-02-30"` is refused at the API boundary. Left alone, Postgres silently
  rolls it to March 2nd and the item comes back due on a date nobody picked.

### Reordering
- Drag a row by its grip handle to move it, or use the up/down arrow buttons.
- The arrows exist because HTML5 drag-and-drop does not fire on a touchscreen:
  they are the accessible and mobile path to the same operation, and they are
  keyboard-operable.
- The new order is saved to the account, so it survives a reload and shows up on
  another device.
- Reordering is offered in the **All** and **Open** views only. In the Done view the
  rows are a filtered slice, and dragging one would have no honest meaning.
- The server refuses an order whose id set does not exactly match the list's
  items, so an id from another user's list cannot be written to.

### Filtering and clear completed
- An **All / Open / Done** filter bar with a live count on each tab.
- **Clear completed** removes every done item in the list, behind a confirmation
  that says how many will go. It is scoped by list, owner and `done = true` in one
  `WHERE`, so it can only ever remove the caller's own finished items.

### Dark mode
- A three-way switch in the header (and on the login and sign-up pages):
  **Light / System / Dark**. Three states rather than a two-way toggle, because
  "follow my OS" is a real preference and a plain on/off switch silently destroys
  it.
- The choice is saved in `localStorage` and applied by a small inline script in
  `client/index.html` **before first paint**, so a dark-mode user never sees a
  white flash on load. React mounts after the browser has painted, so doing it in
  a component would be too late.
- `System` stays live: if the OS flips to dark while the page is open, the app
  follows without a reload.
- The palette comes from the `.dark` block of design tokens already in
  `client/src/index.css` — no second set of colours was invented for this.
- `color-scheme` is set alongside the class so native widgets (scrollbars, the
  date picker popup) render dark too, instead of a white calendar on a dark page.
- Logic lives in `client/src/lib/theme.ts` with 9 unit tests.

### Continuous integration
- `.github/workflows/ci.yml` runs on every push to `main` and on every pull
  request: install with a frozen lockfile, peer-dependency check, typecheck, lint,
  test, production build, and a `pnpm audit --prod --audit-level high` gate.
- Actions are pinned to commit SHAs rather than tags, since a tag can be moved.
- The workflow token is read-only (`permissions: contents: read`) — it checks code
  and never writes to the repository.
- A run that fails any step blocks the merge, so a broken build cannot reach `main`.

### Data
- All lists and items live in **Postgres**, not in the browser.
- Logging in from another browser or device shows the same data.
- Every query and mutation is scoped to the signed-in user in the SQL `WHERE`
  clause, so one user cannot read or change another's data even by editing a URL
  or replaying an API request with a different id.

---

## Stack and hosting

| Layer | Choice |
|---|---|
| Frontend | React 19 + Vite + Tailwind CSS v4 + shadcn/ui, routed with wouter |
| API | tRPC v11 over a Hono server, end-to-end typed from server to client |
| Database | Postgres, accessed with Drizzle ORM |
| Auth | Email + password, bcrypt hashes, signed JWT in an httpOnly cookie |
| Hosting | Managed container hosting with Postgres and HTTPS |

**Security notes**
- Passwords are hashed with bcrypt (cost 10) and never stored or logged in plain
  text. The hash column is confined to the auth layer and never appears in any API
  response.
- Secrets (database URL, JWT signing key) are injected as environment variables at
  runtime and are not in this repository. There is no `.env` file in version
  control.
- All traffic is served over HTTPS.
- A list or item that exists but belongs to another user returns **404 Not Found**,
  not 403 Forbidden — a 403 would confirm the id is real and let an attacker
  enumerate other people's data.
- Login runs a bcrypt comparison even when the email has no account, so response
  timing does not reveal which addresses are registered.

---

## Running it locally

**Prerequisites:** Node.js 20+, pnpm 9+, and a Postgres database you can reach
(local Postgres, Neon, Supabase, or any managed instance).

```bash
# 1. Install dependencies
pnpm install

# 2. Point the app at your database and give it a signing key.
#    Create a .env file in the project root (it is gitignored):
cat > .env <<'ENV'
DATABASE_URL=postgresql://user:password@localhost:5432/atf_todo
JWT_SECRET=replace-with-a-long-random-string
ENV

# 3. Create the tables
pnpm db:generate
pnpm db:migrate

# 4. Run it
pnpm dev
```

The app is then at **http://localhost:3000** (the Vite dev server; the API runs on
port 3001 and is proxied).

### Other commands

```bash
pnpm test        # vitest — server-side business logic and ownership isolation
pnpm typecheck   # tsc --noEmit
pnpm lint        # oxlint, type-aware
pnpm build       # production build (client + server)
pnpm start       # run the production build
```

### Environment variables

| Variable | Required | What it is |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection string |
| `JWT_SECRET` | yes | Key used to sign session cookies — use a long random value |
| `PORT` | no | API port, defaults to 3001 |

---

## Tests

`pnpm test` runs 129 tests. The ones that matter most for this brief:

- **Ownership isolation** — that every list and item procedure passes the caller's
  id down to the data layer, that another user's row comes back as `NOT_FOUND`
  rather than being returned, that adding an item to a list you do not own is
  refused *before* any insert is attempted, and that an unauthenticated caller is
  rejected before the data layer is touched at all.
- **Reorder and clear-completed isolation** — that both new write paths scope to
  the caller, refuse a list they do not own without writing, and that a reorder
  whose id set does not match the list is a `BAD_REQUEST` rather than a 500.
- **Due-date logic** (`client/src/lib/due.test.ts`, 16 tests) — that a done item is
  never overdue, that an item due today is not overdue, that day arithmetic is
  correct across DST boundaries, and that a date outside the current year renders
  with its year.
- **Input validation** — that an empty or whitespace-only list name is rejected at
  the schema boundary, and that a malformed due date is refused.
- **Error mapping** — that a duplicate signup returns `CONFLICT` with a readable
  message rather than a 500 that leaks the SQL and the password hash.

---

## Test account

```
Email:    judge@atf.test
Password: JudgePass2026
```

It holds one list, **ATF Submission Checklist**, with 7 items deliberately spread
across every state: two overdue, one due today, one upcoming, one with no date,
and two done (one of which keeps its date, to show that a done item is not
flagged overdue).

> **This account exists in the development database only.** The published app has
> its own database, and dev rows never migrate to it. After publishing, sign up on
> the live URL with the same credentials and recreate the list — or run
> `pnpm tsx scripts/seed-demo.ts` against the production `DATABASE_URL`.

---

## Error handling: a 4xx is an answer, not a blip

React Query retries a failed query three times with exponential backoff by
default. That is right for a flaky network and wrong for a 404: opening a list
that has been deleted (or belongs to someone else) showed a bare header for about
seven seconds before "List not found" appeared, which reads as a broken page.

`client/src/main.tsx` now sets a `retry` predicate on the `QueryClient`: any
response with a 4xx status fails immediately, while 5xx and network errors still
retry twice. The "List not found" state is now immediate.

---

## Known issues and deliberate omissions

- **No password reset by email.** The platform this is deployed on has no
  outbound email capability, so a "forgot password" link would be a button that
  cannot work. It is left out rather than faked. A user who forgets their password
  currently has no self-service recovery.
- **No Google/GitHub sign-in.** Same reason as above for the OAuth callback
  plumbing; email + password covers the brief.
- **No email verification.** Anyone can sign up with an address they do not own.
  For a to-do app with no sharing, the blast radius is limited to that user's own
  data.
- **No rate limiting on login.** A determined attacker could attempt passwords
  without throttling. A production deployment should add per-IP and per-account
  limits.
- **No sharing or collaboration.** Lists are strictly private to their owner, by
  design — the brief requires isolation, and sharing would need a permission model
  that is out of scope here.
- **Drag-and-drop does not work on a touchscreen.** HTML5 drag events do not fire
  on touch devices; the up/down arrow buttons are the mobile and keyboard path to
  the same reorder, and they are always visible.
- **Reordering is not offered in the Done view** — see the Reordering section.
- **The native date-picker popup follows the OS/browser, not the app theme.** The
  date *input* is themed correctly (`color-scheme: dark` is set on `<html>`, so the
  field itself is dark with light text), but the calendar panel that opens is drawn
  by the browser. Chrome and Safari honour `color-scheme` and render it dark; some
  browsers and headless Chromium always draw it light. This is a browser widget, not
  app CSS, and cannot be restyled without replacing it with a custom calendar.
- **Still not built:** sharing a list with another user, and password reset by
  email (see above). Dark mode and CI are now in place.

---

## Repository and submission

The repository is a plain git repo with a single clean history. `node_modules/`,
`dist/`, `.env` and any `*.pem` / `*.key` are gitignored — verified with
`git ls-files`, which lists no build output and no secrets. `.env.example` is
committed with placeholders only.

### Create the GitHub repo and push

```bash
# from the project root
git init -b main          # already initialised; skip if .git exists
git add -A
git commit -m "ATF To-Do: auth, owner-scoped lists and items, due dates, reorder, filters, dark mode, CI"

# create the remote (needs the GitHub CLI, `gh auth login` first)
gh repo create atf-todo --public --source=. --remote=origin --push

# or, without gh: create an empty repo on github.com, then
git remote add origin git@github.com:<your-username>/atf-todo.git
git push -u origin main
```

### Sharing with the judges

- **Public repo** — nothing more to do; paste the URL into the submission.
- **Private repo** — add the judges as collaborators:
  `gh repo edit --add-collaborator <judge-github-username>` (repeat per judge), or
  Settings → Collaborators → Add people. A private repo the judges cannot open
  counts as a missing deliverable.

### After the first push

CI runs automatically. Open the **Actions** tab and confirm the `CI` workflow is
green — that is the same typecheck / lint / test / build the app was verified
with locally.

---

## Project layout

```
client/src/
  pages/          Home (redirect), Login, Signup, Lists, ListDetail
  components/     AppShell (signed-in chrome), ThemeToggle, ui/ (shadcn primitives)
  lib/due.ts      due-date helpers — todayISO, isOverdue, dueLabel, formatDay
  lib/theme.ts    dark-mode helpers — readTheme, applyTheme, setTheme, watchSystemTheme
  _core/          platform SDK — auth hook, tRPC client, route guard
server/
  routers.ts      tRPC procedures (auth, lists, items)
  db.ts           Drizzle queries — every one owner-scoped
  _core/          auth, db, Hono server, tRPC setup
drizzle/
  schema.ts       users, lists, items
  migrations/     generated SQL
scripts/
  seed-demo.ts    dev-only seed for the judge account
.github/
  workflows/ci.yml  typecheck, lint, test, build, audit on every push
```
