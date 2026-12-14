import { ChangeDiagram } from "./ChangeDiagram.tsx";
import { History } from "./History.tsx";
import { Quiz } from "./Quiz.tsx";
import { Build } from "./Build.tsx";
import { lazy, Suspense, createContext, useContext, useEffect, useState } from "react";
import type {
  Claim,
  CodeReference,
  ExplanationFile,
  Coverage,
  Revision,
  RevisionCheck,
} from "../shared/explanation.ts";
import { call, repoPath, type PullRequest } from "./api.ts";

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
const Verdicts = createContext<RevisionCheck["claims"]>([]);
const labels = { "application-code": "Application code", infrastructure: "Infrastructure", "data-flow": "Data flow" };

export function Reader({ repo, pr, onBuilt }: { repo: string; pr: Pick<PullRequest, "number">; onBuilt: () => void }) {
  const path = `/api/watched-repos/${repoPath(repo)}/pull-requests/${pr.number}`;
  const [feature, openFeature] = useState<Feature>();
  const [selected, select] = useState<number>();
  const [generation, reload] = useState(0);
  const [notice, setNotice] = useState("");
  const [data, read] = useState<Reading>();
  const [error, fail] = useState("");
  useEffect(() => {
    let current = true;
    fail("");
    call<Reading>("GET", path + "/explanation").then(
      (result) => current && read(result),
      (e) => current && fail(e.message),
    );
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
  return (
    <>
      {revision && check?.passed && (
        <VisualExplanation key={revision.number} revision={revision} check={check} repo={repo} path={path} />
      )}
      {data?.explanation && (
        <a className="save-file" href={path + "/explanation/file"} download>
          Save file ↓
        </a>
      )}
      {data && (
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
      {revision && revisions.length > 1 && (
        <History key={revisions.length} path={path} revisions={revisions} current={revision.number} select={select} />
      )}
      {revision && revision.commit !== data?.pullRequest.headSha && (
        <p className="stale">Newer commits since this Revision</p>
      )}
      {revision && (
        <RevisionView
          key={revision.number}
          path={path}
          revision={
            data?.unappliedSuggestions ? { ...revision, unappliedSuggestions: data.unappliedSuggestions } : revision
          }
          coverage={check?.coverage ?? null}
          diagrams={check?.diagrams ?? []}
        />
      )}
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
  if (!slides.length) return null;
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
    <ChangeDiagram
      slides={slides}
      repo={repo}
      renderClaim={(id) => claims.get(id)}
      renderSource={(source) => <Snippet path={path} source={source} expanded />}
    />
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
      <p className="meta">
        Revision {r.number} · <code>{r.commit.slice(0, 7)}</code> · {r.builder.agent} / {r.builder.model}
      </p>
      <section className="intent">
        <div>
          <h3>Asked</h3>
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
          <h3>Delivered</h3>
          {claims(r.delivered)}
        </div>
      </section>
      {r.outOfScope.length > 0 && (
        <section>
          <h3>Out-of-scope changes</h3>
          {claims(r.outOfScope)}
        </section>
      )}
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
      {r.uncertainty.length > 0 && (
        <section>
          <h3>Uncertainty</h3>
          {claims(r.uncertainty)}
        </section>
      )}
      <section>
        <h3>
          Risks <small>{r.risks.length}</small>
        </h3>
        {(["high", "medium", "low"] as const).flatMap((level) =>
          r.risks
            .filter((risk) => risk.severity === level)
            .map((risk) => (
              <details className={"risk " + level} key={risk.id} open={level === "high"}>
                <summary>
                  <span className="tier">{level}</span>
                  {risk.text}
                </summary>
                {level === "high" && <p className="meta">{risk.challenged ? "Challenged" : "Not challenged"}</p>}
                {risk.reviewLimit && (
                  <p>
                    <b>Review cannot establish</b> · {risk.reviewLimit}
                  </p>
                )}
                <Sources path={path} claim={risk} expanded />
              </details>
            )),
        )}
      </section>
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
      {!!r.quiz.length && (
        <section>
          <Quiz
            items={r.quiz}
            evidence={(claim) => (
              <>
                <p>{claim.text}</p>
                <Sources path={path} claim={claim} expanded />
              </>
            )}
          />
        </section>
      )}
    </Verdicts.Provider>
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
  const [code, show] = useState<string>();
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
    let current = true;
    call<{ text: string }>("GET", url).then(
      (result) => current && show(result.text),
      (e) => current && fail(e.message),
    );
    return () => {
      current = false;
    };
  }, [url, open, code]);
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
