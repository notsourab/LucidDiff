#!/usr/bin/env node
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { startServer, type RunningServer } from "./app.js";
import { GhCliGateway, runGh } from "./gateways/gh-cli.gateway.js";
import { hasErrorCode } from "./lib/errors.js";

const DEFAULT_PORT = 4317;

function defaultDataDir(): string {
  const configured = process.env.LUCIDDIFF_HOME ?? process.env.AGENTWATCH_HOME;
  if (configured !== undefined) return configured;
  const current = join(homedir(), ".luciddiff");
  const legacy = join(homedir(), ".agentwatch");
  return !existsSync(current) && existsSync(legacy) ? legacy : current;
}

const USAGE = `Usage: luciddiff [options]

Starts LucidDiff on this computer and opens it in your browser.

Options:
  --port <n>        Port to serve on (default ${DEFAULT_PORT}; a free one if taken)
  --data-dir <dir>  Where settings are kept (default $LUCIDDIFF_HOME or ~/.luciddiff)
  --no-open         Don't open the browser
  --verbose         Log every request
  -h, --help        Show this help
`;

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      port: { type: "string" },
      "data-dir": { type: "string" },
      "no-open": { type: "boolean", default: false },
      verbose: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    process.stderr.write(`luciddiff: --port must be a port number\n\n${USAGE}`);
    return 2;
  }

  const login = await runGh(["auth", "status", "--hostname", "github.com"]);
  if (login.kind === "not-installed") {
    process.stderr.write("luciddiff: install the GitHub CLI (https://cli.github.com), then run `gh auth login`.\n");
    return 1;
  }
  if (login.exitCode !== 0) {
    process.stderr.write("luciddiff: you're not logged in to GitHub. Run `gh auth login`, then try again.\n");
    return 1;
  }

  const options = {
    github: new GhCliGateway(runGh),
    dataDir: values["data-dir"] ?? defaultDataDir(),
    clientDir: join(import.meta.dirname, "..", "client"),
    logLevel: values.verbose ? ("info" as const) : ("warn" as const),
  };
  let server: RunningServer;
  try {
    server = await startServer({ ...options, port });
  } catch (error) {
    if (!hasErrorCode(error, "EADDRINUSE") || values.port !== undefined) throw error;
    server = await startServer({ ...options, port: 0 });
  }

  process.stdout.write(`LucidDiff is running at ${server.url}/workspace\nPress Ctrl+C to stop.\n`);
  if (!values["no-open"]) openBrowser(`${server.url}/workspace`);

  await new Promise<void>((resolve) => {
    process.once("SIGINT", resolve);
    process.once("SIGTERM", resolve);
  });
  await server.close();
  return 0;
}

/** Best effort: the URL is printed in case no browser opens. */
function openBrowser(url: string): void {
  const [command, args] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["cmd", ["/c", "start", "", url]]
        : ["xdg-open", [url]];
  const child = spawn(command, args, { stdio: "ignore", detached: true });
  child.on("error", () => undefined);
  child.unref();
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`luciddiff: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(1);
  },
);
