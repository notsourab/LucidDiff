import { execFile } from "node:child_process";
import type { CodebaseMap } from "../../shared/codebase-map.js";
import type { Revision, Risk } from "../../shared/explanation.js";
import type { PullRequestDetail, PullRequestFile } from "../domain/github.js";
import { hasErrorCode } from "../lib/errors.js";
import type { MapBuildInput } from "../services/codebase-maps.service.js";
import type { BuilderSettings } from "../repositories/builder-settings.repository.js";

export interface BuildInput {
  procedure: string;
  repository: string;
  pullRequest: PullRequestDetail;
  baseBranch: string;
  changedFiles: PullRequestFile[];
  revisionNumber: number;
  previousRevision: Revision | null;
  map?: CodebaseMap;
  newCommits: string[];
  worktreePath: string;
  signal: AbortSignal;
}

export interface BuilderGateway {
  build(input: BuildInput, settings: BuilderSettings): Promise<unknown>;
  buildMap?(input: MapBuildInput, settings: BuilderSettings): Promise<unknown>;
  challenge?(input: ChallengeInput, settings: BuilderSettings): Promise<unknown>;
}

export interface ChallengeInput {
  procedure: string;
  repository: string;
  pullRequest: { number: number; headSha: string };
  risk: Risk;
  model: string;
  worktreePath: string;
  signal: AbortSignal;
}

const MAX_OUTPUT = 8 * 1024 * 1024;
const TIMEOUT = 30 * 60 * 1000;

/** Runs a selected local executable directly. The procedure and context are its standard input. */
export class CommandBuilderGateway implements BuilderGateway {
  async build(input: BuildInput, settings: BuilderSettings): Promise<unknown> {
    return this.readResult(input, settings, "Revision");
  }

  async challenge(input: ChallengeInput, settings: BuilderSettings): Promise<unknown> {
    return this.readResult(input, settings, "Challenge verdict");
  }

  async buildMap(input: MapBuildInput, settings: BuilderSettings): Promise<unknown> {
    return this.readResult(input, settings, "Codebase map");
  }

  private async readResult(input: BuildInput | ChallengeInput | MapBuildInput, settings: BuilderSettings, result: string): Promise<unknown> {
    const [command, ...args] = settings.command;
    if (!command) throw new Error("Choose a builder command in Settings before starting a Build.");
    const { worktreePath, signal, ...context } = input;
    const output = await runBuilder(command, args, worktreePath, signal, JSON.stringify(context));
    try {
      return JSON.parse(output);
    } catch {
      throw new Error(`The builder did not return a JSON ${result}.`);
    }
  }
}

function runBuilder(command: string, args: string[], cwd: string, signal: AbortSignal, input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(command, args, { cwd, signal, timeout: TIMEOUT, maxBuffer: MAX_OUTPUT }, (error, stdout) => {
      if (!error) return resolve(stdout);
      if (hasErrorCode(error, "ENOENT")) return reject(new Error("The configured builder executable was not found."));
      if (signal.aborted) return reject(new Error("The Build stopped before the builder finished."));
      if (hasErrorCode(error, "ERR_CHILD_PROCESS_STDIO_MAXBUFFER")) {
        return reject(new Error("The builder exceeded the output size limit."));
      }
      return reject(new Error(
        error.killed ? "The builder did not finish within 30 minutes." : `The builder exited with code ${error.code ?? "unknown"}.`,
      ));
    });
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input);
  });
}
