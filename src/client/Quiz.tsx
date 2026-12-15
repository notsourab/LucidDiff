import { useId, useState, type ReactNode } from "react";
import type { Claim, QuizQuestion } from "../shared/explanation.ts";

export function Quiz({ items, evidence, expanded = false }: { expanded?: boolean; items: QuizQuestion[]; evidence: (claim: Claim) => ReactNode }) {
  const namespace = useId();
  const [answers, answer] = useState<Record<number, number>>({});
  return (
    <details className="quiz" open={expanded}>
      <summary>
        Quiz{" "}
        <small>
          {items.length} optional {items.length === 1 ? "question" : "questions"}
        </small>
        {Object.keys(answers).length > 0 && <small> · {Object.keys(answers).length} answered</small>}
      </summary>
      <p className="meta">Optional. Your answers stay on this page and disappear when you leave.</p>
      {items.map((item, index) => (
        <fieldset key={index}>
          <legend>
            {index + 1}. {item.question}
          </legend>
          {item.options.map((option, i) => (
            <label key={i}>
              <input
                type="radio"
                autoComplete="off"
                name={namespace + index}
                checked={answers[index] === i}
                onChange={() => answer({ ...answers, [index]: i })}
              />
              {option}
            </label>
          ))}
          {typeof answers[index] === "number" && (
            <div aria-live="polite">
              <strong>{answers[index] === item.answer ? "Correct" : "Answer · " + item.options[item.answer]}</strong>
              {evidence(item.explanation)}
            </div>
          )}
        </fieldset>
      ))}
    </details>
  );
}
