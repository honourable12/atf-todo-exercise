import { handle } from "hono/vercel";
import { app } from "../server/_core/app";

export default handle(app);
