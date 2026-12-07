import { useCallback, useRef, useState } from "react";
import ConfirmDialog from "./ConfirmDialog";

/**
 * Promise-based stand-in for window.confirm() that uses the designed
 * ConfirmDialog. Resolves true on confirm, false on cancel / Escape.
 *
 *   const [confirm, confirmDialog] = useConfirmDialog();
 *   if (!(await confirm({ title, description, confirmLabel }))) return;
 *   ...
 *   return <>{page}{confirmDialog}</>;
 */
export default function useConfirmDialog() {
  const [open, setOpen] = useState(false);
  // The text stays set after closing so it does not change while the dialog animates out.
  const [options, setOptions] = useState({});
  const resolveRef = useRef(null);

  const confirm = useCallback(
    (next) =>
      new Promise((resolve) => {
        resolveRef.current = resolve;
        setOptions(next || {});
        setOpen(true);
      }),
    []
  );

  const settle = useCallback((value) => {
    resolveRef.current?.(value);
    resolveRef.current = null;
    setOpen(false);
  }, []);

  const dialog = (
    <ConfirmDialog
      open={open}
      title={options.title || "Are you sure?"}
      description={options.description}
      confirmLabel={options.confirmLabel || "Confirm"}
      cancelLabel={options.cancelLabel || "Cancel"}
      tone={options.tone || "danger"}
      onConfirm={() => settle(true)}
      onCancel={() => settle(false)}
    />
  );

  return [confirm, dialog];
}
