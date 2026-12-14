import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { isCommit } from "../domain/explanation.js";
import { isRepositoryId } from "../domain/watched-repo.js";

interface WorktreeRequest {
  repository: string;
  clonePath: string | null;
  headSha: string;
  fetchRef: string;
  signal?: AbortSignal;
}

const exec = promisify(execFile);
const GIT_TIMEOUT = 2 * 60 * 1000;

/** Pins a disposable checkout to the requested commit and releases it even when the Build fails. */
export async function withGitWorktree<T>(request: WorktreeRequest, use: (path: string) => Promise<T>): Promise<T> {
  const { repository, clonePath, headSha, fetchRef, signal } = request;
  if (!isRepositoryId(repository) || !isCommit(headSha) || !fetchRef.startsWith("refs/")) {
    throw new Error("GitHub returned an invalid repository or commit for the checkout.");
  }
  const temporary = await mkdtemp(join(tmpdir(), "agentwatch-build-"));
  const clone = clonePath ?? join(temporary, "clone");
  const worktree = join(temporary, "worktree");
  let added = false;
  let checkoutStarted = false;
  try {
    signal?.throwIfAborted();
    if (clonePath === null) {
      try {
        await exec("gh", ["repo", "clone", repository, clone, "--", "--depth", "1", "--no-checkout"], {
          env: { ...process.env, GH_PROMPT_DISABLED: "1", GIT_TERMINAL_PROMPT: "0" },
          timeout: GIT_TIMEOUT,
          ...(signal ? { signal } : {}),
        });
      } catch {
        throw new Error(`Could not make a shallow clone of ${repository} with your GitHub login.`);
      }
    }
    try {
      await git(clone, ["rev-parse", "--git-dir"]);
    } catch {
      throw new Error("The configured clone path is not a Git repository.");
    }
    try {
      await git(clone, ["cat-file", "-e", `${headSha}^{commit}`]);
    } catch {
      try {
        await git(clone, [
          "-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential",
          "fetch", ...(clonePath === null ? ["--depth=1"] : []), "--no-tags", "--no-write-fetch-head",
          `https://github.com/${repository}.git`, fetchRef,
        ], signal);
        await git(clone, ["cat-file", "-e", `${headSha}^{commit}`]);
      } catch {
        throw new Error("Could not fetch the requested commit from GitHub. Refresh for the current commit.");
      }
    }
    try {
      checkoutStarted = true;
      await git(clone, ["worktree", "add", "--detach", worktree, headSha], signal);
      added = true;
    } catch {
      throw new Error("Could not create a temporary Git worktree for the requested commit.");
    }
    return await use(worktree);
  } finally {
    try {
      if (checkoutStarted) {
        try {
          await git(clone, ["worktree", "remove", "--force", worktree]);
        } catch {
          if (added) throw new Error("Could not release the temporary Git worktree.");
        }
      }
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  }
}

function git(cwd: string, args: string[], signal?: AbortSignal) {
  return exec("git", ["-c", "core.hooksPath=/dev/null", ...args], {
    cwd,
    timeout: GIT_TIMEOUT,
    ...(signal ? { signal } : {}),
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1" },
  });
}
