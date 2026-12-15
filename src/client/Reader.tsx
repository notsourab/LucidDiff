import { ChangeDiagram } from "./ChangeDiagram.tsx";
import { History } from "./History.tsx";
import { Quiz } from "./Quiz.tsx";
import { Build, useBuild } from "./Build.tsx";
import { lazy, Suspense, createContext, useContext, useEffect, useState } from "react";
import type {
  Claim,
  CodeReference,
  ExplanationFile,
  Coverage,
  Revision,
  RevisionCheck,
} from "../shared/explanation.ts";
import { ApiFailure, call, repoPath, type PullRequest } from "./api.ts";

const CodeView = lazy(() => import("./CodeView.tsx"));

type Feature = Pick<PullRequest, "number" | "title" | "url">;
type Reading = {
  promotion?: { fromBranch: string; toBranch: string; pullRequests: Feature[] };
  unappliedSuggestions?: Revision["unappliedSuggestions"];
  pullRequest: { headSha: string };
  checks: (RevisionCheck & { revision: number })[];
  newerCommits?: boolean;
  check?: RevisionCheck | null;
  explanation: ExplanationFile | null;
  coverage: Coverage | null;
};
export const SampleFiles = createContext<Record<string, Record<string, string>> | null>(null);
const Verdicts = createContext<RevisionCheck["claims"]>([]);
const labels = { "application-code": "Application code", infrastructure: "Infrastructure", "data-flow": "Data flow" };

export function Reader({ repo, pr, onBuilt }: { repo: string; pr: Pick<PullRequest, "number">; onBuilt: () => void }) {
  const path = `/api/watched-repos/${repoPath(repo)}/pull-requests/${pr.number}`;
  const task = useBuild(path);
  const [feature, openFeature] = useState<Feature>();
  const [selected, select] = useState<number>();
  const [generation, reload] = useState(0);
  const [notice, setNotice] = useState("");
  const [data, read] = useState<Reading>();
  const [error, fail] = useState("");
  const [cached, setCached] = useState(false);
  useEffect(() => {
    let current = true;
    fail("");
    async function open() {
      const url = path + "/explanation";
      const preview = await call<Reading | null>("GET", url + "?cached=1").catch(() => null);
      if (!current) return;
      setCached(!!preview);
      read(preview ?? undefined);
      try {
        const fresh = await call<Reading>("GET", url);
        if (!current) return;
        read(fresh);
        setCached(false);
      } catch (e) {
        if (!current) return;
        if (e instanceof ApiFailure && e.code !== "github-unavailable") {
          read(undefined);
          setCached(false);
        }
        fail(e instanceof Error ? e.message : "Could not refresh the PR.");
      }
    }
    void open();
    return () => {
      current = false;
    };
  }, [path, generation]);
  if (data?.promotion) {
    const promotion = data.promotion;
    return (
      <section>
        <h3>
          Promotion · {promotion.fromBranch} → {promotion.toBranch}
        </h3>
        {feature ? (
          <>
            <div className="list-heading">
              <button onClick={() => openFeature(undefined)}>← Carried PRs</button>
              <a href={feature.url} rel="noreferrer" target="_blank">
                #{feature.number} on GitHub ↗
              </a>
            </div>
            <h2>{feature.title}</h2>
            <Reader key={feature.number} repo={repo} pr={feature} onBuilt={onBuilt} />
          </>
        ) : promotion.pullRequests.length ? (
          promotion.pullRequests.map((item) => (
            <p key={item.number}>
              <button onClick={() => openFeature(item)}>
                #{item.number} · {item.title} →
              </button>
            </p>
          ))
        ) : (
          <p>No feature PRs were identified in this promotion.</p>
        )}
      </section>
    );
  }
  const revisions = data?.explanation?.revisions ?? [];
  const revision = revisions.find((r) => r.number === selected) ?? revisions.at(-1);
  const check = data?.checks.find((c) => c.revision === revision?.number);
  const build = (
    <Build
      path={path}
      notice={notice}
      reload={(message, number) => {
        read(undefined);
        select(number);
        setNotice(message);
        reload((n) => n + 1);
        onBuilt();
      }}
    />
  );
  return (
    <>
      {task?.kind === "busy" && revision && <p role="status">{task.status}</p>}
      {task?.kind === "failed" && revision && <p role="alert" className="error">{task.error}</p>}
      {!data && task && build}
      {revision && !cached && revision.commit !== data?.pullRequest.headSha && (
        <p className="stale">Newer commits since this Revision</p>
      )}
      {revision && check?.passed && (
        <VisualExplanation
          key={`diagram-${revision.number}`}
          revision={revision}
          check={check}
          repo={repo}
          path={path}
        />
      )}
      {cached && (
        <small className="muted" role="status">
          {error ? "Showing the last verified copy." : "Refreshing PR details and review suggestions…"}
        </small>
      )}
      {error && (
        <p role="alert" className="error">
          {error} <button onClick={() => reload((n) => n + 1)}>Retry opening</button>
        </p>
      )}
      {!error && !data && <p role="status">{notice && notice + " "}Opening Explanation…</p>}
      {data?.check && !data.check.passed && (
        <div className="error" role="alert">
          <strong>This Revision failed its Check.</strong>
          <ul>
            {[
              ...data.check.problems,
              ...data.check.claims.flatMap((claim) => claim.reasons.map((reason) => claim.id + " · " + reason)),
            ].map((reason, i) => (
              <li key={i}>{reason}</li>
            ))}
          </ul>
        </div>
      )}
      {data && !data.check && !revision && <p className="muted">Not yet explained</p>}
      {revision && (
        <RevisionView
          key={revision.number}
          path={path}
          revision={
            data?.unappliedSuggestions ? { ...revision, unappliedSuggestions: data.unappliedSuggestions } : revision
          }
          verdicts={check?.claims ?? []}
          coverage={check?.coverage ?? null}
          diagrams={check?.diagrams ?? []}
        />
      )}
      {data &&
        (revision ? (
          <details className="reader-tools" open={!!task || !!notice || revision.commit !== data.pullRequest.headSha}>
            <summary>
              Revision {revision.number}{" "}
              <span>{revisions.length > 1 ? "History, build and export" : "Build and export"}</span>
            </summary>
            {data?.explanation && (
              <a className="save-file" href={path + "/explanation/file"} download>
                Save file ↓
              </a>
            )}
            {build}
            {revision && revisions.length > 1 && (
              <History
                key={revisions.length}
                path={path}
                revisions={revisions}
                current={revision.number}
                select={select}
              />
            )}
          </details>
        ) : (
          build
        ))}
    </>
  );
}

export function VisualExplanation({
  revision,
  check,
  repo,
  path,
}: {
  revision: Revision;
  check: RevisionCheck;
  repo: string;
  path: string;
}) {
  const diagrams = check.diagrams?.flatMap(({ slides }) => slides.filter((slide) => slide.nodes.length)) ?? [];
  const slides = diagrams.length ? diagrams : (check.fileOverview ?? []);
  const takeaway = revision.delivered[0] && <p className="takeaway">{revision.delivered[0].text}</p>;
  if (!slides.length) return takeaway;
  const claims = new Map(
    [
      ...revision.delivered,
      ...revision.outOfScope,
      ...revision.uncertainty,
      ...revision.risks,
      ...revision.blocks.flatMap((block) => block.claims),
      ...revision.quiz.map((item) => ({ id: item.explanation.id, text: "This file also supports a Quiz answer." })),
    ].map((claim) => [claim.id, claim.text]),
  );
  return (
    <>
      {takeaway}
      {!diagrams.length && (
        <div className="file-fallback">
          <strong>File overview</strong>
          <p>This revision has no diagram. {revision.diagramOmission?.trim()}</p>
          <p>
            Select a file to inspect available citations. Refresh reuses a saved revision at the same commit. To request
            a new diagram, open the PR’s revision controls and choose Full rebuild.
          </p>
        </div>
      )}
      <ChangeDiagram
        slides={slides}
        repo={repo}
        renderClaim={(id) => claims.get(id)}
        claimEvidence={(id) => revision.blocks.flatMap((block) =>
          block.claims.find((claim) => claim.id === id)?.references ?? [])}
        renderSource={(source) => <Snippet path={path} source={source} expanded />}
      />
    </>
  );
}

export function RevisionView({
  path,
  revision: r,
  verdicts = [],
  diagrams = [],
  coverage,
}: {
  path: string;
  revision: Revision;
  verdicts?: RevisionCheck["claims"];
  diagrams?: RevisionCheck["diagrams"];
  coverage: Coverage | null;
}) {
  const claims = (items: Claim[]) => items.map((c) => <Evidence key={c.id} claim={c} path={path} />);
  const missed = coverage?.changedFiles.filter((f) => !coverage.coveredFiles.includes(f));
  return (
    <Verdicts.Provider value={verdicts}>
      {r.mixedPurpose && <p className="stale">Mixed purpose · This PR includes unrelated changes.</p>}
      {r.outOfScope.length > 0 && (
        <section>
          <h3>Out-of-scope changes</h3>
          {claims(r.outOfScope)}
        </section>
      )}
      <ReviewRisks path={path} risks={r.risks} />
      {r.uncertainty.length > 0 && (
        <section>
          <h3>Still unclear</h3>
          {claims(r.uncertainty)}
        </section>
      )}
      <details
        className="review-context"
        open={verdicts.some((c) => !c.passed) || !path || !r.delivered.length || !!missed?.length}
      >
        <summary>
          Change details{" "}
          <span>
            {coverage
              ? `${coverage.coveredFiles.length} of ${coverage.changedFiles.length} ${coverage.changedFiles.length === 1 ? "file" : "files"} explained`
              : "Request and evidence"}
          </span>
        </summary>
        <p className="meta">
          Revision {r.number} · <code>{r.commit.slice(0, 7)}</code> · {r.builder.agent} / {r.builder.model}
        </p>
        <section className="intent">
          <div>
            <h3>What was requested</h3>
            <p>{r.asked}</p>
            <details>
              <summary>{r.issue.source === "issue" ? "Issue snapshot" : "From PR description"}</summary>
              <strong>{r.issue.title}</strong>
              <p className="snapshot">{r.issue.body}</p>
              {r.issue.source === "issue" && (
                <a href={r.issue.url} target="_blank" rel="noreferrer">
                  View Issue ↗
                </a>
              )}
            </details>
          </div>
          <div>
            <h3>What changed</h3>
            {claims(r.delivered)}
          </div>
        </section>
        {coverage && (
          <section className="coverage">
            <strong>Coverage</strong>
            <progress value={coverage.ratio} max={1} aria-label="Coverage" />
            <span>
              {coverage.coveredFiles.length} of {coverage.changedFiles.length}{" "}
              {coverage.changedFiles.length === 1 ? "file" : "files"}
            </span>
            {!!missed?.length && (
              <details>
                <summary>Unexplained files</summary>
                {missed.map((f) => (
                  <div key={f}>
                    <code>{f}</code>
                  </div>
                ))}
              </details>
            )}
          </section>
        )}
        {r.blocks.map((block, i) => (
          <section key={i} className="block">
            <h3>{labels[block.kind]}</h3>
            <strong>{block.title}</strong>
            {block.kind === "infrastructure" && (
              <p className="meta">
                {block.terraformPlan?.status === "attached" ? (
                  <a href={block.terraformPlan.url} target="_blank" rel="noreferrer">
                    View attached Terraform plan ↗
                  </a>
                ) : block.terraformPlan ? (
                  "Terraform plan not attached"
                ) : (
                  "Terraform plan status unavailable"
                )}
              </p>
            )}
            {diagrams.some((item) => item.blockIndex === i) && verdicts.every((c) => c.passed) ? (
              <details className="block-evidence">
                <summary>
                  {block.claims.length === 1
                    ? "Read supporting claim"
                    : `Read all ${block.claims.length} supporting claims`}
                </summary>
                {claims(block.claims)}
              </details>
            ) : (
              claims(block.claims)
            )}
            {!diagrams.some((item) => item.blockIndex === i) && <p className="question">{block.question}</p>}
          </section>
        ))}
      </details>
      {r.unappliedSuggestions.count > 0 && (
        <section>
          <h3>
            Unapplied suggestions <small>{r.unappliedSuggestions.count}</small>
          </h3>
          {r.unappliedSuggestions.links.map((link, i) => (
            <a href={link} target="_blank" rel="noreferrer" key={i}>
              Suggestion {i + 1} ↗{" "}
            </a>
          ))}
        </section>
      )}
      <ReviewQuiz path={path} items={r.quiz} />
    </Verdicts.Provider>
  );
}

export function ReviewRisks({ path, risks, expanded = false }: {
  path: string;
  risks: Revision["risks"];
  expanded?: boolean;
}) {
  if (!risks.length) return null;
  return (
    <section className="review-risks">
      <h3>What to watch for</h3>
      {(["high", "medium", "low"] as const).flatMap((level) =>
        risks
          .filter((risk) => risk.severity === level)
          .map((risk) => (
            <details className={"risk " + level} key={risk.id} open={level === "high"}>
              <summary>
                <span className="tier">{level} risk</span>
                {risk.text}
              </summary>
              {level === "high" && <p className="meta">{risk.challenged ? "Challenged" : "Not challenged"}</p>}
              {risk.reviewLimit && (
                <p>
                  <b>Review cannot establish</b> · {risk.reviewLimit}
                </p>
              )}
              <Sources path={path} claim={risk} expanded={expanded} />
            </details>
          )),
      )}
    </section>
  );
}

export function ReviewQuiz({ path, items, expanded = false }: {
  path: string;
  items: Revision["quiz"];
  expanded?: boolean;
}) {
  if (!items.length) return null;
  return (
    <section>
      <Quiz
        items={items}
        expanded={expanded}
        evidence={(claim) => (
          <>
            <p>{claim.text}</p>
            <Sources path={path} claim={claim} expanded />
          </>
        )}
      />
    </section>
  );
}

export function Evidence({ path, claim }: { path: string; claim: Claim }) {
  return (
    <div className="claim">
      {claim.text}
      <Sources path={path} claim={claim} />
    </div>
  );
}

function Sources({ path, claim, expanded = false }: { path: string; claim: Claim; expanded?: boolean }) {
  const failed = useContext(Verdicts).find((item) => item.id === claim.id && !item.passed);
  if (failed) return <div className="error">Failed Check · {failed.reasons.join(" ")}</div>;
  if (!path) return <div className="muted">Code unavailable</div>;
  return claim.references.map((ref, i) => <Snippet key={i} path={path} source={ref} expanded={expanded} />);
}

function Snippet({ path, source, expanded }: { path: string; source: CodeReference; expanded: boolean }) {
  return <Citation key={JSON.stringify([path, source])} path={path} source={source} expanded={expanded} />;
}

function Citation({ path, source, expanded }: { path: string; source: CodeReference; expanded: boolean }) {
  const [open, toggle] = useState(expanded);
  const files = useContext(SampleFiles);
  const [code, show] = useState<string | undefined>(() =>
    files?.[source.commit]?.[source.file]?.split("\n").slice(source.startLine - 1, source.endLine).join("\n")
  );
  const [error, fail] = useState("");
  const query = new URLSearchParams({
    file: source.file,
    commit: source.commit,
    startLine: String(source.startLine),
    endLine: String(source.endLine),
  });
  const url = path + "/code?" + query;
  useEffect(() => {
    if (!open || code !== undefined) return;
    if (files) {
      fail("This excerpt is unavailable in the offline demo.");
      return;
    }
    let current = true;
    call<{ text: string }>("GET", url).then(
      (result) => current && show(result.text),
      (e) => current && fail(e.message),
    );
    return () => {
      current = false;
    };
  }, [url, open, code, files]);
  return (
    <details className="source" open={open} onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        {source.file} · L{source.startLine}
        {source.endLine !== source.startLine && "–" + source.endLine} · {source.commit.slice(0, 7)}
      </summary>
      {error ? (
        <p className="error">{error}</p>
      ) : (
        open &&
        (code === undefined ? (
          <pre>Reading code…</pre>
        ) : (
          <Suspense fallback={<pre>{code}</pre>}>
            <CodeView file={source.file} start={source.startLine} text={code} />
          </Suspense>
        ))
      )}
    </details>
  );
}
