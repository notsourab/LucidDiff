import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { extname, join, resolve, sep } from "node:path";

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

/**
 * Serves the built browser app. Paths that are not files fall back to index.html,
 * so the app can own its routes. Nothing outside clientDir is ever served.
 */
export async function serveClient(clientDir: string, pathname: string, response: ServerResponse): Promise<void> {
  const root = resolve(clientDir);
  let file = resolve(join(root, safeDecode(pathname)));
  if (file !== root && !file.startsWith(root + sep)) file = join(root, "index.html");
  if (!(await isFile(file))) file = join(root, "index.html");
  if (!(await isFile(file))) {
    response.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
    response.end("The agentWatch browser app is not built. Run `npm run build`.\n");
    return;
  }
  response.writeHead(200, {
    "content-type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream",
    "x-content-type-options": "nosniff",
  });
  createReadStream(file).pipe(response);
}

function safeDecode(pathname: string): string {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return "/";
  }
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}
