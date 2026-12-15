import { randomUUID } from "node:crypto";
import type { CodeReference, Coverage, ExplanationFile, Revision } from "../../shared/explanation.js";
import type { PullRequestDetail } from "../domain/github.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";
import { err, type Result } from "../lib/result.js";
import type { FileExplanationRepository } from "../repositories/explanation.repository.js";
import type { CheckedRevision, ExplanationError, ExplanationsService } from "./explanations.service.js";

interface OpenedExplanation {
  importId: string;
  explanation: ExplanationFile;
  pullRequest: PullRequestDetail | null;
  coverage: Coverage | null;
  check: CheckedRevision | null;
  checks: CheckedRevision[];
  outOfDate: boolean | null;
  warning: string | null;
}

interface OpenedRevision {
  importId: string;
  explanation: ExplanationFile;
  revision: Revision;
}

export class OpenedExplanationsService {
  private readonly opened = new Map<string, OpenedExplanation>();

  constructor(
    private readonly github: GitHubGateway,
    private readonly explanations: Pick<ExplanationsService, "checkRevisions" | "citedCode">,
    private readonly files: Pick<FileExplanationRepository, "saveIfMissing">,
  ) {}

  async open(explanation: ExplanationFile): Promise<OpenedExplanation> {
    const { repository, pullRequest: number } = explanation;
    const importId = randomUUID();
    const pr = await this.github.getPullRequest(repository, number);
    const pullRequest = pr.ok ? pr.value : null;
    const checked = pullRequest ? await this.explanations.checkRevisions(repository, pullRequest, explanation, true) : null;
    const checks = checked?.ok ? checked.value : [];
    const check = checks.at(-1) ?? null;
    const view: OpenedExplanation = {
      importId,
      explanation,
      pullRequest,
      coverage: check?.coverage ?? null,
      check,
      checks,
      outOfDate: pullRequest ? explanation.revisions.at(-1)?.commit !== pullRequest.headSha : null,
      warning: null,
    };
    if (!pr.ok) {
      view.warning = pr.error.kind === "not-found"
        ? "Your GitHub login cannot see this PR. The Explanation could not be Checked."
        : pr.error.message;
    } else if (!checked?.ok) {
      view.warning = "GitHub could not complete the Check for this Explanation.";
    } else if (checks.some(({ passed }) => !passed)) {
      view.warning = "This Explanation failed its Check. Review the marked Claims.";
    } else {
      try {
        await this.files.saveIfMissing(explanation);
      } catch {
        view.warning = "The checked file is open. LucidDiff could not save a local copy.";
      }
    }

    // Previews only need to live for this process. Bound memory when many files are opened.
    if(this.opened.size >= 12) {
      const oldest=this.opened.keys().next().value;
      if(oldest) this.opened.delete(oldest);
    }
    this.opened.set(importId, view);
    return view;
  }

  get(importId: string): OpenedExplanation | undefined {
    return this.opened.get(importId);
  }

  checkedAtHead(repository: string, pullRequest: number, head: string): OpenedRevision | undefined {
    for (const { importId, explanation, checks } of [...this.opened.values()].reverse()) {
      if (explanation.repository.toLowerCase() !== repository.toLowerCase() || explanation.pullRequest !== pullRequest
        || checks.length === 0 || !checks.every(({ passed }) => passed)) continue;
      const revision = explanation.revisions.findLast(({ commit }) => commit === head);
      if (revision) return { importId, explanation, revision };
    }
  }

  async code(importId: string, reference: CodeReference): Promise<Result<string, ExplanationError>> {
    const opened = this.opened.get(importId);
    if (!opened) return err({ kind: "explanation-not-found" });
    const { explanation } = opened;
    const pr = await this.github.getPullRequest(explanation.repository, explanation.pullRequest);
    if (!pr.ok) {
      return pr.error.kind === "not-found"
        ? err({ kind: "code-not-found" })
        : err({ kind: "github-unavailable", message: pr.error.message });
    }
    return this.explanations.citedCode(explanation.repository, pr.value, explanation, reference);
  }
}
