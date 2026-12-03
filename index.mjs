import app from "./app.mjs";
import { serve } from "@hono/node-server";

const port = Number(process.env.PORT) || 4242;
serve({ fetch: app.fetch, port });
console.log(`Cheap Utility APIs listening on http://localhost:${port}`);
