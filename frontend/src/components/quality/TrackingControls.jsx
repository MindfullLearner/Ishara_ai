import { useEffect, useId, useRef, useState } from "react";
import { HelpCircle } from "lucide-react";
import { trackingLabel } from "../../quality/hints";

export function Switch({ checked, onChange, label, disabled }) {
  return (
    <label className={`ish-switch ${disabled ? "is-disabled" : ""}`.trim()}>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="ish-switch-track" aria-hidden="true">
        <span className="ish-switch-thumb" />
      </span>
      <span>{label}</span>
    </label>
  );
}

export function TrackingChip({ handsInFrame, available, level }) {
  const state = available === false ? "off" : level || "idle";
  return (
    <span className={`ish-track-chip is-${state}`} role="status" aria-live="polite">
      <span className="ish-track-dot" aria-hidden="true" />
      {available === null ? "Loading tracking…" : trackingLabel(handsInFrame, available !== false)}
    </span>
  );
}

export function WhatAmISeeing() {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    const onClick = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onClick);
    };
  }, [open]);
  return (
    <span className="ish-popover-wrap" ref={ref}>
      <button type="button" className="ish-link-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        <HelpCircle size={15} strokeWidth={2} aria-hidden="true" />
        What am I seeing?
      </button>
      {open && (
        <span id={id} className="ish-popover" role="note">
          Dots are the 21 points we track on each hand: <b className="is-teal">teal</b> = left, <b className="is-yellow">yellow</b> = right.
          Amber or red means a hand is cut off or lost. The skeleton is only shown to you — it is never recorded.
        </span>
      )}
    </span>
  );
}
