import { AlertTriangle, CheckCircle2, Lightbulb } from "lucide-react";
import { motion } from "motion/react";
import Button from "../ds/Button";
import { ISHARA_EASE, usePrefersReducedMotion } from "../ds/MotionPrimitives";

/** Failing check: reasons + one tip each + a big retry action. */
export function QualityFailure({ result, actionLabel, actionIcon: ActionIcon, onAction, secondary }) {
  const reduced = usePrefersReducedMotion();
  const unavailable = result?.reasons?.[0]?.code === "CHECK_UNAVAILABLE";
  const reasons = result?.reasons?.length ? result.reasons : [];
  return (
    <motion.section
      className="ish-qc ish-qc--fail"
      role="alert"
      aria-labelledby="ish-qc-fail-title"
      initial={reduced ? false : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0.01 : 0.35, ease: ISHARA_EASE }}
    >
      <header className="ish-qc-head">
        <span className="ish-qc-icon" aria-hidden="true">
          <AlertTriangle size={22} strokeWidth={2} />
        </span>
        <div>
          <h2 id="ish-qc-fail-title" className="ds-h3">
            {unavailable ? "We couldn’t check your video" : "This video can’t be used yet"}
          </h2>
          {!unavailable && Number.isFinite(result?.score) && (
            <p className="ish-qc-sub">
              Quality score <strong className="ds-tabular">{result.score}</strong> / 100 · needs 70
            </p>
          )}
        </div>
      </header>
      <ul className="ish-qc-reasons">
        {reasons.map((reason) => (
          <li key={reason.code}>
            <strong>{reason.message}</strong>
            {reason.tip && (
              <span className="ish-qc-tip">
                <Lightbulb size={15} strokeWidth={2} aria-hidden="true" />
                {reason.tip}
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="ish-cluster">
        <Button variant="primary" size="lg" onClick={onAction}>
          {ActionIcon && <ActionIcon size={18} strokeWidth={2} aria-hidden="true" />}
          <span>{actionLabel}</span>
        </Button>
        {secondary}
      </div>
    </motion.section>
  );
}

/** Passing check: a compact confirmation. */
export function QualityPassed({ result, note }) {
  return (
    <div className="ish-qc ish-qc--pass" role="status">
      <CheckCircle2 size={20} strokeWidth={2} aria-hidden="true" />
      <p>
        <strong>Quality check passed</strong>
        {Number.isFinite(result?.score) && <span className="ds-tabular"> · score {result.score}</span>}
        {note && <span className="ish-qc-note"> {note}</span>}
      </p>
    </div>
  );
}

/** Determinate progress bar for checking/uploading. */
export function CheckProgress({ value, label }) {
  const pct = Math.round(Math.max(0, Math.min(1, value || 0)) * 100);
  return (
    <div className="ish-qc-progress">
      <div className="ish-qc-progress-row">
        <span>{label}</span>
        <span className="ds-tabular">{pct}%</span>
      </div>
      <div className="ish-qc-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
        <span style={{ inlineSize: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ConsentCheck({ checked, onChange, id = "ish-consent" }) {
  return (
    <label className="ish-consent" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>I agree my video may be stored and reviewed by the ISHARA.AI team for translation and improvement.</span>
    </label>
  );
}
