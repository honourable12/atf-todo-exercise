import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { trpcRequestGuards } from "./trpc-guards";
import { trpcHandler } from "./trpc-handler";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { TRPC_MAX_BATCH_SIZE } from "../../shared/constants";

export const app = new Hono();

app.get("/api/health", (c) => c.json({ ok: true }));

const TRPC_MAX_BODY_BYTES = 128 * 1024;
app.use("/trpc/*", trpcRequestGuards);
app.use(
  "/trpc/*",
  bodyLimit({
    maxSize: TRPC_MAX_BODY_BYTES,
    onError: (c) => c.json({ error: { message: "request body too large" } }, 413),
  }),
);
app.use(
  "/trpc/*",
  trpcHandler({
    router: appRouter,
    createContext: (_opts, c) => createContext(c),
    maxBatchSize: TRPC_MAX_BATCH_SIZE,
  }),
);
