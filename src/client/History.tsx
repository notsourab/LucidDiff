import { useState } from "react";
import type { Revision, CodeReference } from "../shared/explanation.ts";
import { call } from "./api.ts";

interface Item {
  id: string;
  section: string;
  text: string;
  references: CodeReference[];
}
interface Difference {
  from: number;
  to: number;
  added: Item[];
  removed: Item[];
  changed: { before: Item; after: Item }[];
}

export function History({
  path,
  revisions,
  current,
  select,
}: {
  path: string;
  revisions: Revision[];
  current: number;
  select: (n: number) => void;
}) {
  const [from, choose] = useState(revisions.findLast((r) => r.number !== current)?.number);
  const [result, show] = useState<Difference>();
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  async function compare() {
    fail("");
    wait(true);
    try {
      show(await call<Difference>("GET", path + "/revision-diff?from=" + from + "&to=" + current));
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    } finally {
      wait(false);
    }
  }
  const options = revisions.map((r) => (
    <option key={r.number} value={r.number}>
      Revision {r.number} · {r.commit.slice(0, 7)}
    </option>
  ));
  return (
    <>
      <div className="history">
        <label>
          Reading
          <select
            value={current}
            onChange={(e) => {
              const target = Number(e.target.value);
              if (target === from) choose(current);
              select(target);
            }}
          >
            {options}
          </select>
        </label>
        <label>
          Compare with
          <select value={from} onChange={(e) => choose(Number(e.target.value))}>
            {options}
          </select>
        </label>
        <button disabled={busy || current === from} onClick={compare}>
          {busy ? "Comparing…" : "Compare"}
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {result && result.to === current && result.from === from && (
        <section className="difference">
          <div className="list-heading">
            <strong>
              Revision {from} → {current}
            </strong>
            <button onClick={() => show(undefined)}>Close comparison</button>
          </div>
          {result.added.length + result.removed.length + result.changed.length === 0 && (
            <p>No changes to the Explanation.</p>
          )}
          {result.removed.map((item) => (
            <Delta key={item.section + item.id} item={item} added={false} />
          ))}
          {result.added.map((item) => (
            <Delta key={item.section + item.id} item={item} added />
          ))}
          {result.changed.map(({ before, after }) => (
            <div key={after.section + after.id}>
              <Delta item={before} added={false} />
              <Delta item={after} added />
            </div>
          ))}
        </section>
      )}
    </>
  );
}

function Delta({ item, added }: { item: Item; added: boolean }) {
  return (
    <p className={added ? "added" : "removed"}>
      <b>
        {added ? "Added" : "Removed"} · {item.section}
      </b>{" "}
      {item.text}
      {item.references.map((ref, i) => (
        <small key={i}>
          {" "}
          {ref.file} L{ref.startLine}–{ref.endLine} · {ref.commit.slice(0, 7)}
        </small>
      ))}
    </p>
  );
}
