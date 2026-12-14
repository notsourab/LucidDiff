import type { SessionRevision } from "./Build.tsx";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ExplanationFile, RevisionCheck } from "../shared/explanation.ts";
import { call } from "./api.ts";
import { RevisionView, VisualExplanation } from "./Reader.tsx";

type Preview = {
  explanation: ExplanationFile;
  importId: string | null;
  checks: (RevisionCheck & { revision: number })[];
  warning: string | null;
  pullRequest: { headSha: string } | null;
};

export function OpenFile({
  onClose,
  session,
}: {
  onClose: (changed: boolean) => void;
  session: SessionRevision | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [preview, show] = useState<Preview>();
  const [selected, select] = useState(0);
  const [error, fail] = useState("");
  const [dragging, drag] = useState(false);
  const request = useRef(0);
  const open = useCallback(async (file: File | SessionRevision) => {
    const id = ++request.current;
    fail("");
    show(undefined);
    dialog.current?.showModal();
    try {
      if (file instanceof File && file.size > 32 * 1024 * 1024)
        throw new Error("Explanation files can be up to 32 MiB.");
      const result =
        file instanceof File
          ? await call<Preview>("POST", "/api/explanations/open", JSON.parse(await file.text()))
          : await call<Preview>("GET", "/api/explanations/open/" + encodeURIComponent(file.importId));
      if (id !== request.current) return;
      select(file instanceof File ? result.explanation.revisions.length - 1 : file.revision - 1);
      show(result);
    } catch (e) {
      if (id === request.current) fail(e instanceof SyntaxError ? "Choose a JSON Explanation file." : String(e));
    }
  }, []);
  useEffect(() => {
    if (session) void open(session);
  }, [session, open]);
  useEffect(() => {
    function over(e: DragEvent) {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      drag(true);
    }
    function leave(e: DragEvent) {
      if (!e.relatedTarget) drag(false);
    }
    function drop(e: DragEvent) {
      e.preventDefault();
      drag(false);
      const file = e.dataTransfer?.files[0];
      if (file) void open(file);
    }
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, [open]);
  const file = preview?.explanation;
  const revision = file?.revisions[selected];
  const check = preview?.checks.find((c) => c.revision === revision?.number);
  return (
    <>
      <button onClick={() => input.current?.click()} title="Choose a JSON file or drop it anywhere">
        Open file
      </button>
      <input
        ref={input}
        hidden
        type="file"
        accept=".json,application/json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void open(f);
          e.target.value = "";
        }}
      />
      {dragging && <div className="drop">Drop an Explanation file</div>}
      <dialog
        ref={dialog}
        aria-label="Explanation file"
        onClose={() => {
          request.current++;
          show(undefined);
          onClose(!session && !!preview && !preview.warning);
        }}
      >
        <div className="list-heading">
          <strong>{file ? file.repository + " #" + file.pullRequest : "Explanation file"}</strong>
          <button autoFocus onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
        {error ? (
          <p className="error" role="alert">
            {error}
          </p>
        ) : (
          !preview && <p role="status">Checking references with GitHub…</p>
        )}
        {preview && file && revision && (
          <article>
            {preview.warning && (
              <p className="error" role="alert">
                {preview.warning}
              </p>
            )}
            {preview.pullRequest && revision.commit !== preview.pullRequest.headSha && (
              <p>Out of date · newer commits since this Revision</p>
            )}
            <select aria-label="Revision" value={selected} onChange={(e) => select(Number(e.target.value))}>
              {file.revisions.map((r, index) => (
                <option key={r.number} value={index}>
                  Revision {r.number} · {r.commit.slice(0, 7)}
                </option>
              ))}
            </select>
            {check?.problems.map((problem, i) => (
              <p key={i} className="error">
                {problem}
              </p>
            ))}
            {check?.passed && preview.importId && (
              <VisualExplanation
                key={`diagram-${revision.number}`}
                revision={revision}
                check={check}
                repo={file.repository}
                path={"/api/explanations/open/" + preview.importId}
              />
            )}
            <RevisionView
              key={revision.number}
              path={preview.importId && check ? "/api/explanations/open/" + preview.importId : ""}
              revision={revision}
              coverage={check?.coverage ?? null}
              diagrams={check?.passed ? check.diagrams : []}
              verdicts={check?.claims ?? []}
            />
          </article>
        )}
      </dialog>
    </>
  );
}
