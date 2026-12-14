import type { IssueSnapshot } from "../../shared/explanation.js";
import { positiveInteger } from "../domain/explanation.js";
import { isRepositoryId } from "../domain/watched-repo.js";
import type { GitHubGateway } from "../gateways/github.gateway.js";

type LinkedIssue = Extract<IssueSnapshot, { source: "issue" }>;

export async function linkedGitHubIssue(
  github: Pick<GitHubGateway, "getIssue">, repository: string, description: string,
): Promise<LinkedIssue | undefined> {
  if (!github.getIssue) return undefined;
  const text = markdownProse(description);
  const closing = text.matchAll(/\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?)[\t :]+(?:([\w.-]+\/[\w.-]+))?#(\d+)\b/gi);
  const urls = text.matchAll(/(?:^|[\s(<"'])https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)(?=$|[\s)/>#?.,;'"])/gim);
  const tried = new Set<string>();
  for (const [, repo = repository, id] of [...closing, ...urls]) {
    // PR prose must not extend the Builder’s access to another private repository.
    if (repo.toLowerCase() !== repository.toLowerCase()) continue;
    const number = Number(id);
    const key = `${repo.toLowerCase()}#${number}`;
    if (!isRepositoryId(repo) || !positiveInteger(number) || tried.has(key)) continue;
    tried.add(key);
    const issue = await github.getIssue(repo, number);
    if (issue.ok) return issue.value;
  }
}

function markdownProse(markdown: string): string {
  let fence = "";
  return markdown.replace(/<!--[\s\S]*?(?:-->|$)/g, "").split(/\r?\n/).flatMap((line) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker?.[1]) {
      const delimiter = marker[1];
      if (!fence) fence = delimiter;
      else if (delimiter.startsWith(fence) && !marker[2]?.trim()) fence = "";
      return [];
    }
    return fence ? [] : [line.replace(/`+[^`]*`+/g, "")];
  }).join("\n");
}
