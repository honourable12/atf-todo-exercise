import "dotenv/config"; // load .env into process.env before env.ts reads it.
// No-op when .env is absent (platform injects real env) and never overrides
// already-set vars — so it's safe in prod. MUST stay the first import.
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { trpcRequestGuards } from "./trpc-guards";
import { trpcHandler } from "./trpc-handler";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { mountClient } from "./serve";
import { env } from "./env";
import { closeDb } from "./db";
import { createShutdown } from "./shutdown";
import { TRPC_MAX_BATCH_SIZE } from "../../shared/constants";

// Single process: tRPC API + scoped storage proxy + job callbacks + (prod) SPA.
const app = new Hono();

app.get("/api/health", (c) => c.json({ ok: true }));

// tRPC — all app business endpoints live under /trpc (agent writes routers.ts).
// Two bounds on what one anonymous request can cost, both from the 2026-12
// audit. The body cap keeps input decoding small (uploads never pass through
// here: the browser PUTs straight to object storage). maxBatchSize stops one
// `?batch=1` URL from carrying ~1400 auth.login calls — 75 s of bcrypt CPU —
// past every per-request limit. The client splits batches at the same shared
// number (client/src/_core/trpc.ts), so legitimate pages never hit it.
const TRPC_MAX_BODY_BYTES = 128 * 1024;
app.use("/trpc/*", trpcRequestGuards); // JSON-only POSTs (logout CSRF) + no-store
app.use(
  "/trpc/*",
  bodyLimit({
    maxSize: TRPC_MAX_BODY_BYTES,
    onError: (c) => c.json({ error: { message: "request body too large" } }, 413),
  }),
);
app.use(
  "/trpc/*",
  // Not trpcServer directly: since @hono/trpc-server 0.4.2 that drops the
  // session cookie auth procedures set (see trpc-handler.ts).
  trpcHandler({
    router: appRouter,
    createContext: (_opts, c) => createContext(c),
    maxBatchSize: TRPC_MAX_BATCH_SIZE,
  }),
);

// Client: prod serves built SPA here; dev is served by Vite (which proxies API).
mountClient(app);

const port = env.isProd ? env.port : env.apiPort;
const server = serve({ fetch: app.fetch, port });
// eslint-disable-next-line no-console
console.log(`[server] listening on :${port} (${env.isProd ? "prod" : "dev-api"})`);

// SIGTERM: Cloud Run scale-in / new revision. SIGINT: Ctrl-C in dev.
// Drain in-flight requests, then close the DB pool (see shutdown.ts).
const shutdown = createShutdown({ server, closeDb });
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
