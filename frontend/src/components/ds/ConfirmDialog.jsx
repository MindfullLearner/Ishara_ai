import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle } from "lucide-react";
import Button from "./Button";
import { usePrefersReducedMotion } from "./MotionPrimitives";

/**
 * Accessible confirmation dialog for destructive or important actions.
 * Escape / backdrop click cancel; focus starts on the safe (cancel) button
 * and is trapped inside the dialog while it is open.
 */
export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "danger",
  loading = false,
  onConfirm,
  onCancel,
}) {
  const reduced = usePrefersReducedMotion();
  const panelRef = useRef(null);
  const cancelRef = useRef(null);
  const returnFocusRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    returnFocusRef.current = document.activeElement;
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 30);

    function handleKey(event) {
      if (event.key === "Escape" && !loading) {
        event.preventDefault();
        onCancel?.();
      }
      if (event.key === "Tab" && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll("button:not(:disabled)");
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("keydown", handleKey);
      returnFocusRef.current?.focus?.();
    };
  }, [open, loading, onCancel]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="ish-dialog-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.01 : 0.18 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !loading) onCancel?.();
          }}
        >
          <motion.div
            ref={panelRef}
            className="ish-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="ish-dialog-title"
            aria-describedby={description ? "ish-dialog-desc" : undefined}
            initial={reduced ? false : { opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: reduced ? 0.01 : 0.22 }}
          >
            <span className={`ish-dialog-icon is-${tone}`} aria-hidden="true">
              <AlertTriangle size={22} strokeWidth={2} />
            </span>
            <h2 id="ish-dialog-title" className="ish-dialog-title">
              {title}
            </h2>
            {description && (
              <p id="ish-dialog-desc" className="ish-dialog-text">
                {description}
              </p>
            )}
            <div className="ish-dialog-actions">
              <Button ref={cancelRef} variant="secondary" onClick={onCancel} disabled={loading}>
                {cancelLabel}
              </Button>
              <Button
                variant={tone === "danger" ? "danger" : "primary"}
                onClick={onConfirm}
                loading={loading}
                loadingLabel="Working…"
              >
                {confirmLabel}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
