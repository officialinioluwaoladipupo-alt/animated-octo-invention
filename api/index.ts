import type { IncomingMessage, ServerResponse } from "node:http";
import { createApiApp } from "../server.js";

let cachedApp: ReturnType<typeof createApiApp> | null = null;

function getApp() {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  try {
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

    // If Vercel runtime already parsed req.body, tell Express body-parser not to re-read drained stream
    const reqAny = req as IncomingMessage & { body?: unknown; _body?: boolean };
    if (reqAny.body !== undefined && reqAny._body !== true) {
      reqAny._body = true;
    }

    const app = getApp();
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      res.once("finish", done);
      res.once("close", done);
      app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
    });
  } catch (err) {
    console.error("Vercel API handler error:", err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.end(
        JSON.stringify({
          error: err instanceof Error ? err.message : "Serverless API initialization failed.",
        }),
      );
    }
  }
}
