import type { CodeReference, Coverage, ExplanationFile, Revision } from "../../shared/explanation.js";
import { codeLines, revisionClaims } from "../domain/explanation.js";
import type { GitHubError, PullRequestDetail, PullRequestFile } from "../domain/github.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { err, ok, type Result } from "../lib/result.js";
import type { FileExplanationRepository } from "../repositories/explanation.repository.js";
import type { WatchedRepoError, WatchedRepos } from "./watched-repos.service.js";

export type ExplanationError = WatchedRepoError
  | { kind: "pr-not-found" }
  | { kind: "code-not-found" }
  | { kind: "explanation-unreadable"; reason: string };

export interface ExplanationView {
  pullRequest: PullRequestDetail;
  explanation: ExplanationFile | null;
  coverage: Coverage | null;
}

export class ExplanationsService {
  constructor(
    private readonly watchedRepos: Pick<WatchedRepos, "find">,
    private readonly github: GitHubGateway,
    private readonly files: Pick<FileExplanationRepository, "get">,
  ) {}

  async get(repo: string, number: number): Promise<Result<ExplanationView, ExplanationError>> {
    const loaded = await this.load(repo, number);
    if (!loaded.ok) return loaded;
    const { repository, pullRequest, explanation } = loaded.value;
    const revision = explanation?.revisions.at(-1);
    if (!revision) return ok({ pullRequest, explanation, coverage: null });
    const changed = await this.github.getChangedFiles(repository, pullRequest, revision.commit);
    if (!changed.ok) return err(githubError(changed.error, "pr-not-found"));
    return ok({ pullRequest, explanation, coverage: coverage(revision, changed.value) });
  }

  async code(repo: string, number: number, reference: CodeReference): Promise<Result<string, ExplanationError>> {
    const loaded = await this.load(repo, number);
    if (!loaded.ok) return loaded;
    const { repository, explanation } = loaded.value;
    const cited = explanation?.revisions.some((revision) => revisionClaims(revision).some((claim) =>
      claim.references.some((item) => item.commit === reference.commit && item.file === reference.file
        && item.startLine === reference.startLine && item.endLine === reference.endLine),
    ));
    if (!cited) return err({ kind: "code-not-found" });

    const fetched = await this.github.getFileAtCommit(repository, reference.file, reference.commit);
    if (!fetched.ok) return err(githubError(fetched.error, "code-not-found"));
    const lines = codeLines(fetched.value);
    if (reference.endLine > lines.length) return err({ kind: "code-not-found" });
    return ok(lines.slice(reference.startLine - 1, reference.endLine).join("\n"));
  }

  private async load(repo: string, number: number): Promise<Result<{
    repository: string; pullRequest: PullRequestDetail; explanation: ExplanationFile | null;
  }, ExplanationError>> {
    const watched = await this.watchedRepos.find(repo);
    if (!watched.ok) return watched;
    const repository = watched.value.id;
    const pr = await this.github.getPullRequest(repository, number);
    if (!pr.ok) return err(githubError(pr.error, "pr-not-found"));
    try {
      const explanation = await this.files.get(repository, number);
      return ok({ repository, pullRequest: pr.value, explanation });
    } catch (error) {
      return err({ kind: "explanation-unreadable", reason: error instanceof Error ? error.message : String(error) });
    }
  }
}

function githubError(error: GitHubError, notFound: "pr-not-found" | "code-not-found"): ExplanationError {
  return error.kind === "not-found" ? { kind: notFound } : { kind: "github-unavailable", message: error.message };
}

function coverage(revision: Revision, files: PullRequestFile[]): Coverage {
  const cited = new Set(revisionClaims(revision).flatMap((claim) => claim.references.map((reference) => reference.file)));
  const changedFiles = files.map((file) => file.path);
  const coveredFiles = files.filter((file) =>
    cited.has(file.path) || (file.previousPath !== undefined && cited.has(file.previousPath)),
  ).map((file) => file.path);
  return { coveredFiles, changedFiles, ratio: changedFiles.length ? coveredFiles.length / changedFiles.length : 1 };
}
