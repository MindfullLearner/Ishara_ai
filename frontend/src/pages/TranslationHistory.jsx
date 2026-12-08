import { useCallback, useEffect, useMemo, useState } from "react";
import { Camera, Clock3, Search, Trash2, Upload, Video, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { IS_DEMO_MODE, getDemoTranslationHistory } from "../api/demoStore";
import { deleteMyTranslation, getMyTranslations, toHistoryRecord } from "../api/translations";
import AuthFeedback from "../components/AuthFeedback";
import Button from "../components/ds/Button";
import ConfirmDialog from "../components/ds/ConfirmDialog";
import Skeleton from "../components/ds/Skeleton";
import UserShell from "../components/ds/UserShell";
import MyVideos from "../components/quality/MyVideos";
import { useToast } from "../components/ds/Toast";
import { ISHARA_EASE, usePrefersReducedMotion } from "../components/ds/MotionPrimitives";

const SOURCES = [
  { value: "all", label: "All" },
  { value: "camera", label: "Camera" },
  { value: "upload", label: "Upload" },
];

const DATE_RANGES = {
  any: "Any time",
  today: "Today",
  "7days": "Last 7 days",
  "30days": "Last 30 days",
};

const LONG_TEXT = 90;

function getRecordDate(record) {
  const value = record.created_at ?? record.createdAt ?? record.date;
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function formatWhen(date) {
  if (!date) return "Date unavailable";
  const day = date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return `${day} · ${time}`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  const total = Math.floor(seconds);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function sourceOf(record) {
  return /camera|live/i.test(`${record.source} ${record.source_language || ""}`) ? "camera" : "upload";
}

function HistoryItem({ record, onDelete }) {
  const [expanded, setExpanded] = useState(false);
  const date = getRecordDate(record);
  const camera = sourceOf(record) === "camera";
  const Icon = camera ? Video : Upload;
  const text = record.gloss_preview || record.source || "Video translation";
  const isLong = text.length > LONG_TEXT;
  const duration = formatDuration(record.duration_seconds ?? record.duration);
  const status = String(record.status || "completed").toLowerCase();

  return (
    <>
      <span className={`ish-recent-icon ${camera ? "is-camera" : ""}`.trim()} aria-hidden="true">
        <Icon size={18} strokeWidth={1.9} />
      </span>

      <div className="ish-history-main">
        <p className={`ish-history-text ${expanded ? "is-expanded" : ""}`.trim()}>{text}</p>
        {isLong && (
          <button
            type="button"
            className="ish-link-btn"
            onClick={() => setExpanded((value) => !value)}
            aria-expanded={expanded}
          >
            {expanded ? "Show less" : "Show more"}
          </button>
        )}
        <p className="ish-recent-meta">
          <span className="ish-truncate">{record.source}</span>
          <span aria-hidden="true">·</span>
          <span className="ish-nowrap">{formatWhen(date)}</span>
          {duration && (
            <>
              <span aria-hidden="true">·</span>
              <span className="ish-nowrap">
                <Clock3 size={13} strokeWidth={2} aria-hidden="true" /> {duration}
              </span>
            </>
          )}
        </p>
      </div>

      <div className="ish-history-side">
        <span className={`ish-status ish-status--${status}`}>
          {status === "completed"
            ? "Completed"
            : status === "processing"
              ? "Processing"
              : status === "failed"
                ? "Failed"
                : status}
        </span>
        <button
          type="button"
          className="ish-icon-toggle is-danger"
          onClick={() => onDelete(record)}
          aria-label={`Delete translation from ${formatWhen(date)}`}
        >
          <Trash2 size={18} strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}

export default function TranslationHistory({ user, records }) {
  const reduced = usePrefersReducedMotion();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("all");
  const [range, setRange] = useState("any");
  const [sort, setSort] = useState("newest");
  const [items, setItems] = useState(() =>
    Array.isArray(records) ? records : IS_DEMO_MODE ? getDemoTranslationHistory() : null
  );
  const [loadError, setLoadError] = useState("");
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(() => {
    if (IS_DEMO_MODE || Array.isArray(records)) return () => {};
    let active = true;
    setLoadError("");
    setItems(null);
    getMyTranslations()
      .then((data) => active && setItems((data || []).map(toHistoryRecord)))
      .catch((error) => {
        if (!active) return;
        setItems([]);
        setLoadError(error.message || "Could not load your history.");
      });
    return () => {
      active = false;
    };
  }, [records]);

  useEffect(() => load(), [load]);

  const filtered = useMemo(() => {
    if (!items) return [];
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const cutoff =
      range === "today"
        ? startOfToday
        : range === "7days"
          ? new Date(now.getTime() - 7 * 86400000)
          : range === "30days"
            ? new Date(now.getTime() - 30 * 86400000)
            : null;
    const needle = query.trim().toLocaleLowerCase();

    return items
      .filter((record) => {
        const haystack = [record.source, record.source_language, record.gloss_preview]
          .filter(Boolean)
          .join(" ")
          .toLocaleLowerCase();
        if (needle && !haystack.includes(needle)) return false;
        if (source !== "all" && sourceOf(record) !== source) return false;
        if (cutoff) {
          const date = getRecordDate(record);
          if (!date || date < cutoff) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da = getRecordDate(a)?.getTime() ?? 0;
        const db = getRecordDate(b)?.getTime() ?? 0;
        return sort === "newest" ? db - da : da - db;
      });
  }, [items, query, source, range, sort]);

  const hasFilters = query || source !== "all" || range !== "any";

  function clearFilters() {
    setQuery("");
    setSource("all");
    setRange("any");
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      if (!IS_DEMO_MODE) await deleteMyTranslation(pendingDelete.id);
      setItems((list) => (list || []).filter((item) => item.id !== pendingDelete.id));
      toast.success(IS_DEMO_MODE ? "Removed from this demo view" : "Translation deleted");
      setPendingDelete(null);
    } catch (error) {
      toast.error(error.message || "Could not delete this translation.");
    } finally {
      setDeleting(false);
    }
  }

  const total = items?.length ?? 0;

  return (
    <UserShell user={user} pageTitle="Translation History">
      <div className="ish-flow">
        <header className="ish-page-head ish-page-head--row">
          <div className="ish-stack ish-stack--2">
            <h1 className="ds-h1">History</h1>
            <p className="ish-page-lead">
              {items === null ? "Loading your translations…" : `${total} translation${total === 1 ? "" : "s"}`}
            </p>
          </div>
          <Button variant="primary" to="/dashboard/live-camera">
            <Camera size={18} strokeWidth={2} aria-hidden="true" />
            <span>New translation</span>
          </Button>
        </header>

        <div className="ish-toolbar" role="search">
          <label className="ish-search">
            <Search size={18} strokeWidth={2} aria-hidden="true" />
            <span className="ds-sr-only">Search translations</span>
            <input
              className="ds-input"
              type="search"
              placeholder="Search text or file name"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button type="button" className="ish-search-clear" onClick={() => setQuery("")} aria-label="Clear search">
                <X size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </label>

          <div className="ish-segmented" role="radiogroup" aria-label="Source">
            {SOURCES.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={source === option.value}
                className={source === option.value ? "is-active" : undefined}
                onClick={() => setSource(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="ish-toolbar-selects">
            <label className="ds-sr-only" htmlFor="ish-history-range">
              Date range
            </label>
            <select id="ish-history-range" className="ds-select" value={range} onChange={(e) => setRange(e.target.value)}>
              {Object.entries(DATE_RANGES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <label className="ds-sr-only" htmlFor="ish-history-sort">
              Sort
            </label>
            <select id="ish-history-sort" className="ds-select" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
        </div>

        {loadError && (
          <AuthFeedback variant="error" title="History unavailable">
            <p>{loadError}</p>
            <div className="ish-mt-4">
              <Button variant="secondary" size="sm" onClick={load}>
                Try again
              </Button>
            </div>
          </AuthFeedback>
        )}

        <section className="ish-panel ish-panel--list" aria-label="Translations" aria-busy={items === null}>
          {items === null ? (
            <ul className="ish-history-list">
              {[0, 1, 2, 3].map((key) => (
                <li key={key} className="ish-history-item">
                  <Skeleton width="2.75rem" height="2.75rem" className="ish-skeleton-tile" />
                  <div className="ish-stack ish-stack--2 ish-grow">
                    <Skeleton width="55%" height="1rem" />
                    <Skeleton width="35%" height="0.875rem" />
                  </div>
                </li>
              ))}
            </ul>
          ) : filtered.length === 0 ? (
            total === 0 ? (
              <div className="ish-empty">
                <span className="ish-empty-icon" aria-hidden="true">
                  <Video size={24} strokeWidth={1.8} />
                </span>
                <p className="ish-empty-title">Your first translation starts here</p>
                <p className="ish-empty-text">Record or upload a short PSL video to see it in your history.</p>
                <Button variant="primary" size="sm" to="/dashboard/live-camera">
                  Start signing
                </Button>
              </div>
            ) : (
              <div className="ish-empty">
                <span className="ish-empty-icon" aria-hidden="true">
                  <Search size={24} strokeWidth={1.8} />
                </span>
                <p className="ish-empty-title">No matches</p>
                <p className="ish-empty-text">Try a different search or clear the filters.</p>
                {hasFilters && (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                )}
              </div>
            )
          ) : (
            <ul className="ish-history-list">
              <AnimatePresence initial={false}>
                {filtered.map((record) => (
                  <motion.li
                    key={record.id}
                    className="ish-history-item"
                    layout={!reduced}
                    initial={false}
                    exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                    transition={{ duration: reduced ? 0.01 : 0.22, ease: ISHARA_EASE }}
                  >
                    <HistoryItem record={record} onDelete={setPendingDelete} />
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </section>

        <MyVideos />
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this translation?"
        description="It will be removed from your history. This can’t be undone."
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setPendingDelete(null)}
      />
    </UserShell>
  );
}
