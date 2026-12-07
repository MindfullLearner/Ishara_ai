import { Check, Copy } from "lucide-react";
import { useState } from "react";
import Button from "./Button";
import { useToast } from "./Toast";

function formatTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/** English + Urdu result returned by POST /api/translate. */
export default function TranslationOutput({ result }) {
  const toast = useToast();
  const [copied, setCopied] = useState("");
  if (!result) return null;

  const isMock = String(result.model_name || "").startsWith("mock");
  const meta = [
    result.input_source === "camera" ? "Live camera" : "Uploaded video",
    formatTime(result.created_at),
    Number.isFinite(result.confidence) ? `${Math.round(result.confidence * 100)}% confidence` : "",
  ].filter(Boolean);

  function copy(key, text) {
    if (!text || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(key);
        toast.success("Copied to clipboard");
        window.setTimeout(() => setCopied(""), 1800);
      })
      .catch(() => toast.error("Couldn’t copy. Select the text and copy it manually."));
  }

  const rows = [
    { key: "en", label: "English", text: result.text_en, dir: "ltr", lang: "en" },
    { key: "ur", label: "Urdu · اردو", text: result.text_ur, dir: "rtl", lang: "ur" },
  ];

  return (
    <section className="ish-result" aria-labelledby="ish-result-title" aria-live="polite">
      <div className="ish-result-head">
        <h2 id="ish-result-title" className="ds-h3">
          Translation
        </h2>
        {isMock && (
          <span className="ish-chip ish-chip--warning" title="The real PSL model is not connected yet.">
            Sample output
          </span>
        )}
      </div>

      <div className="ish-result-rows">
        {rows.map((row) => (
          <div key={row.key} className={`ish-result-row is-${row.key}`}>
            <div className="ish-result-row-head">
              <span className="ish-result-label">{row.label}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => copy(row.key, row.text)}
                aria-label={`Copy ${row.key === "en" ? "English" : "Urdu"} translation`}
              >
                {copied === row.key ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
                <span>{copied === row.key ? "Copied" : "Copy"}</span>
              </Button>
            </div>
            <p className={`ish-result-text ${row.key === "ur" ? "ish-urdu-text" : ""}`.trim()} dir={row.dir} lang={row.lang}>
              {row.text}
            </p>
          </div>
        ))}
      </div>

      {meta.length > 0 && <p className="ish-result-meta">{meta.join(" · ")}</p>}
    </section>
  );
}
