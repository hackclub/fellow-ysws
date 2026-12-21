import { dismissChecklistAction } from "@/app/lite/actions";
import { HackatimeNotice } from "@/components/HackatimeNotice";
import type { Checklist as ChecklistData } from "@/lib/lite/checklist";

/** The getting-started checklist. Each step is ticked from what the participant has done, never by hand. */
export function Checklist({ list }: { list: ChecklistData }) {
  return (
    <section className="checklist" aria-labelledby="checklist-title" data-testid="lite-checklist">
      <div className="checklist-head">
        <h2 id="checklist-title" className="checklist-title">
          Getting started
        </h2>
        <p className="checklist-count" data-testid="checklist-count">
          {list.done} of {list.total}
        </p>
      </div>
      <ol className="checklist-steps">
        {list.steps.map((step) => (
          <li key={step.id} className={step.done ? "checklist-step done" : "checklist-step"} data-step={step.id} data-done={step.done}>
            <span className="checklist-box" aria-hidden="true">
              {step.done ? "✓" : ""}
            </span>
            <span>
              {step.done ? (
                <span className="checklist-label">{step.label}</span>
              ) : (
                <a href={step.href} className="checklist-label">
                  {step.label}
                </a>
              )}
              <span className="visually-hidden">{step.done ? " (done)" : " (not done yet)"}</span>
              {!step.done && <span className="checklist-hint">{step.hint}</span>}
              {!step.done && step.id === "hackatime" && <HackatimeNotice className="checklist-hint" />}
            </span>
          </li>
        ))}
      </ol>
      <form action={dismissChecklistAction}>
        <button type="submit" className="checklist-dismiss">
          Hide this list
        </button>
      </form>
    </section>
  );
}
