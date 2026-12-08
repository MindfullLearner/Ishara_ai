import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { usePrefersReducedMotion } from "./MotionPrimitives";

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Modal for short forms (e.g. Change password). It floats above the page, so
 * opening it never moves surrounding cards. A centred card on desktop and a
 * bottom sheet on phones. Escape / backdrop / ✕ close it unless `busy`. Focus
 * starts on the first field, is trapped inside, and returns to the opener.
 */
export default function FormDialog({ open, title, description, icon: Icon, busy = false, onClose, children }) {
  const reduced = usePrefersReducedMotion();
  const panelRef = useRef(null);
  const returnFocusRef = useRef(null);
  const titleId = useId();
  const descId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    if (!open) return undefined;
    returnFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(() => {
      const first = panelRef.current?.querySelector("input:not(:disabled)") || panelRef.current?.querySelector(FOCUSABLE);
      first?.focus();
    }, 40);

    function handleKey(event) {
      if (event.key === "Escape" && !busyRef.current) {
        event.preventDefault();
        onCloseRef.current?.();
      }
      if (event.key === "Tab" && panelRef.current) {
        const focusable = [...panelRef.current.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null);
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
      document.body.style.overflow = previousOverflow;
      returnFocusRef.current?.focus?.();
    };
  }, [open]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="ish-dialog-scrim ish-form-dialog-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduced ? 0.01 : 0.18 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) onClose?.();
          }}
        >
          <motion.div
            ref={panelRef}
            className="ish-dialog ish-form-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descId : undefined}
            aria-busy={busy}
            initial={reduced ? false : { opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
            transition={{ duration: reduced ? 0.01 : 0.22 }}
          >
            <header className="ish-form-dialog-head">
              {Icon && (
                <span className="ish-dialog-icon is-primary" aria-hidden="true">
                  <Icon size={20} strokeWidth={2} />
                </span>
              )}
              <div className="ish-form-dialog-titles">
                <h2 id={titleId} className="ish-dialog-title">
                  {title}
                </h2>
                {description && (
                  <p id={descId} className="ish-dialog-text">
                    {description}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="ish-form-dialog-close"
                onClick={onClose}
                disabled={busy}
                aria-label="Close"
              >
                <X size={18} strokeWidth={2} aria-hidden="true" />
              </button>
            </header>
            <div className="ish-form-dialog-body">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
}
