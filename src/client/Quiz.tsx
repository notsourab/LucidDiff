import { useId, useState, type ReactNode } from "react";
import type { Claim, QuizQuestion } from "../shared/explanation.ts";

export function Quiz({ items, evidence }: { items: QuizQuestion[]; evidence: (claim: Claim) => ReactNode }) {
  const namespace = useId();
  const [answers, answer] = useState<Record<string, number>>({});
  return (
    <details className="quiz">
      <summary>
        Quiz · {items.length} {items.length === 1 ? "question" : "questions"}
      </summary>
      <p className="meta">Optional. Your answers stay on this page and disappear when you leave.</p>
      {items.map((item) => (
        <fieldset key={item.id}>
          <legend>{item.question}</legend>
          {item.options.map((option, i) => (
            <label key={i}>
              <input
                type="radio"
                autoComplete="off"
                name={namespace + item.id}
                checked={answers[item.id] === i}
                onChange={() => answer({ ...answers, [item.id]: i })}
              />
              {option}
            </label>
          ))}
          {typeof answers[item.id] === "number" && (
            <div aria-live="polite">
              <strong>{answers[item.id] === item.answer ? "Correct" : "Answer · " + item.options[item.answer]}</strong>
              {evidence(item.explanation)}
            </div>
          )}
        </fieldset>
      ))}
    </details>
  );
}
