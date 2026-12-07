import { Check } from "lucide-react";

/** Horizontal progress steps. `current` is the index of the active step. */
export default function StepBar({ steps, current, label = "Progress" }) {
  return (
    <ol className="ish-stepbar" aria-label={label}>
      {steps.map((step, index) => {
        const state = index < current ? "done" : index === current ? "current" : "todo";
        return (
          <li
            key={step}
            className={`ish-stepbar-item is-${state}`}
            aria-current={state === "current" ? "step" : undefined}
          >
            <span className="ish-stepbar-dot" aria-hidden="true">
              {state === "done" ? <Check size={14} strokeWidth={3} /> : index + 1}
            </span>
            <span className="ish-stepbar-label">{step}</span>
            <span className="ds-sr-only">
              {state === "done" ? " (done)" : state === "current" ? " (current step)" : ""}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
