import type { IncomingMessage, ServerResponse } from "node:http";
import { createApiApp } from "../server.js";

const app = createApiApp();

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const rawUrl = req.url || "/";
  const parsed = new URL(rawUrl, "http://localhost");
  const rewrittenPath = parsed.searchParams.get("__path");
  if (rewrittenPath) {
    parsed.searchParams.delete("__path");
    const qs = parsed.searchParams.toString();
    req.url = qs ? `${rewrittenPath}?${qs}` : rewrittenPath;
  } else if (!rawUrl.startsWith("/api/") && rawUrl !== "/robots.txt") {
    const matched = req.headers["x-matched-path"];
    if (typeof matched === "string" && matched.startsWith("/api/") && matched !== "/api/index") {
      req.url = matched;
    }
  }
  return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
}
