import { useEffect, useState } from "react";
import { getRecognitionStatus } from "../../api/translations";

/**
 * null while loading, then true/false. Used for honest labels: when no PSL
 * recognition model is connected, actions say "check", not "translate".
 */
export default function useRecognitionStatus() {
  const [available, setAvailable] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getRecognitionStatus()
      .then((status) => {
        if (!cancelled) setAvailable(Boolean(status?.available));
      })
      .catch(() => {
        if (!cancelled) setAvailable(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return available;
}
