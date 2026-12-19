/**
 * Dev seed — creates the judge demo account with one list holding a mix of open,
 * done and overdue items, so the live app has something to show.
 *
 * THIS ONLY TOUCHES THE DEV DATABASE. The published app has its own database and
 * this never runs there; on the live site you sign up with the same credentials
 * and the items are created through the UI. The README says the same.
 *
 * Run: pnpm tsx scripts/seed-demo.ts
 */
import "dotenv/config";
import { Client } from "pg";
import bcrypt from "bcryptjs";

const EMAIL = "judge@atf.test";
const PASSWORD = "JudgePass2026";

/** A calendar day N days from today, as YYYY-MM-DD in local time. */
function dayOffset(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");

  const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
  await client.connect();

  try {
    const hash = await bcrypt.hash(PASSWORD, 10);

    // Idempotent: re-running refreshes the same account rather than duplicating it.
    const user = await client.query<{ id: string }>(
      `insert into users (email, password_hash, name)
       values ($1, $2, $3)
       on conflict (email) do update set password_hash = excluded.password_hash
       returning id`,
      [EMAIL, hash, "Judge"],
    );
    const userId = user.rows[0].id;

    await client.query(`delete from lists where owner_id = $1`, [userId]);

    const list = await client.query<{ id: string }>(
      `insert into lists (owner_id, name) values ($1, $2) returning id`,
      [userId, "ATF Submission Checklist"],
    );
    const listId = list.rows[0].id;

    // A deliberate spread so a judge can see every state at a glance: overdue,
    // due today, upcoming, no date at all, and a done item that keeps its date.
    const rows: [string, boolean, string | null][] = [
      ["Send the live URL to the judges", false, dayOffset(-2)],
      ["Write the README", false, dayOffset(0)],
      ["Record the demo video", false, dayOffset(3)],
      ["Make the repo public", false, dayOffset(-1)],
      ["Add due dates with overdue highlighting", true, dayOffset(-4)],
      ["Create the test account", true, null],
      ["Re-seed these items on the live site after publishing", false, null],
    ];

    for (const [i, [text, done, dueDate]] of rows.entries()) {
      await client.query(
        `insert into items (list_id, owner_id, text, done, position, due_date)
         values ($1, $2, $3, $4, $5, $6)`,
        [listId, userId, text, done, i, dueDate],
      );
    }

    console.log(`Seeded ${EMAIL} with ${rows.length} items across 1 list.`);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
