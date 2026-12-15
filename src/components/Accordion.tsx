"use client";

import { useId, useState, type ReactNode } from "react";

export type AccordionEntry = { question: string; answer: ReactNode };

function Item({ entry, startOpen }: { entry: AccordionEntry; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const id = useId();
  return (
    <div className="accordion-item">
      <h3 style={{ fontSize: "inherit" }}>
        <button
          type="button"
          className="accordion-trigger"
          aria-expanded={open}
          aria-controls={`${id}-panel`}
          id={`${id}-trigger`}
          onClick={() => setOpen((o) => !o)}
        >
          <span>{entry.question}</span>
          <span className="accordion-control" aria-hidden="true">
            {open ? "Close" : "Open"}
          </span>
        </button>
      </h3>
      <div
        id={`${id}-panel`}
        role="region"
        aria-labelledby={`${id}-trigger`}
        className="accordion-panel"
        hidden={!open}
      >
        {entry.answer}
      </div>
    </div>
  );
}

/** Entries start collapsed. `firstOpen` shows the first answer straight away. */
export function Accordion({ entries, firstOpen = false }: { entries: AccordionEntry[]; firstOpen?: boolean }) {
  return (
    <div className="accordion">
      {entries.map((e, i) => (
        <Item key={e.question} entry={e} startOpen={firstOpen && i === 0} />
      ))}
    </div>
  );
}
