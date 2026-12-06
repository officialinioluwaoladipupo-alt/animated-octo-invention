let cachedApp = null;

async function getApp() {
  if (cachedApp) return cachedApp;
  const mod = await import("./_server.mjs");
  const app = mod.createApiApp();
  cachedApp = app;
  return app;
}

export default async function handler(req, res) {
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
    try {
      const hasBody = req.body !== undefined;
      if (hasBody && req._body !== true) {
        if (typeof req.body === "string") {
          const ct = String(req.headers["content-type"] || "").toLowerCase();
          if (ct.includes("application/json")) {
            req.body = req.body.trim() ? JSON.parse(req.body) : {};
          }
        }
        req._body = true;
      }
    } catch {
      // Ignore pre-parsed body inspection errors and let Express handle raw stream
    }

    const app = await getApp();
    await new Promise((resolve, reject) => {
      let settled = false;
      const done = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      res.once("finish", done);
      res.once("close", done);
      res.once("error", (err) => {
        if (!settled) {
          settled = true;
          reject(err);
        }
      });
      try {
        app(req, res);
      } catch (err) {
        if (!settled) {
          settled = true;
          reject(err);
        }
      }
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
