/**
 * ISHARA AI wordmark: a serif "ishara" whose i carries a vermilion dot,
 * followed by a tracked "AI". Visual only; screen readers get "ISHARA AI".
 */
export default function IsharaWordmark({ className = "" }) {
  return (
    <span className={`ish-wordmark ${className}`.trim()}>
      <span className="ish-wordmark-type" aria-hidden="true">
        <span className="ish-wordmark-name">
          <span className="ish-wordmark-i">ı</span>shara
        </span>
        <span className="ish-wordmark-ai">AI</span>
      </span>
      <span className="ds-sr-only">ISHARA AI</span>
    </span>
  );
}
