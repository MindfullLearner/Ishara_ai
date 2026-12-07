import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Eye, Search, Trash2, Video, X, XCircle } from "lucide-react";
import { IS_DEMO_MODE } from "../../api/config";
import {
  adminDeleteVideo,
  adminGetVideo,
  adminListVideos,
  adminUpdateVideo,
  adminVideoAccessLog,
} from "../../api/videos";
import AuthFeedback from "../../components/AuthFeedback";
import AdminDemoNotice from "../../components/admin/AdminDemoNotice";
import Button from "../../components/ds/Button";
import ConfirmDialog from "../../components/ds/ConfirmDialog";
import Drawer from "../../components/ds/Drawer";
import EmptyState from "../../components/ds/EmptyState";
import PageHeader from "../../components/ds/PageHeader";
import Pagination from "../../components/ds/Pagination";
import Skeleton from "../../components/ds/Skeleton";
import StatusBadge from "../../components/ds/StatusBadge";
import { useToast } from "../../components/ds/Toast";
import PrivateVideo from "../../components/quality/PrivateVideo";
import {
  VIDEO_STATUS,
  formatBytes,
  formatDateTime,
  formatSeconds,
  videoTitle,
} from "../../components/quality/videoStatus";

const PAGE_SIZE = 12;
const STATUS_TABS = [
  { value: "", label: "All" },
  { value: "accepted", label: "New" },
  { value: "under_review", label: "Under review" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
];
const SCORE_FILTERS = [
  { value: "", label: "Any score" },
  { value: "90", label: "90 and above" },
  { value: "80", label: "80 and above" },
  { value: "low", label: "Below 80" },
];
const DATE_FILTERS = [
  { value: "", label: "Any time" },
  { value: "1", label: "Last 24 hours" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
];
const STAT_LABELS = {
  handsRatio: "Both hands in frame",
  upperBodyRatio: "Upper body visible",
  singlePersonRatio: "One person only",
  lightingOkRatio: "Good lighting",
  sharpRatio: "Sharp frames",
};
const ACTION_LABELS = {
  view: "Viewed details",
  stream: "Played video",
  approve: "Approved",
  reject: "Rejected",
  update: "Updated",
  delete: "Deleted",
};

function StatusPill({ status }) {
  const s = VIDEO_STATUS[status] || { label: status, tone: "neutral" };
  return <StatusBadge label={s.label} tone={s.tone} />;
}

function ScoreMeter({ value }) {
  const pct = Math.round(value ?? 0);
  const tone = pct >= 90 ? "is-high" : pct >= 80 ? "is-mid" : "is-low";
  return (
    <span className={`ish-score ${tone}`} aria-label={`Quality score ${pct} of 100`}>
      <span className="ish-score-bar" aria-hidden="true">
        <span style={{ inlineSize: `${pct}%` }} />
      </span>
      <span className="ds-tabular">{pct}</span>
    </span>
  );
}

function DetailPanel({ id, onClose, onChanged, onDeleted }) {
  const toast = useToast();
  const [video, setVideo] = useState(null);
  const [log, setLog] = useState([]);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState("");
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const [detail, access] = await Promise.all([adminGetVideo(id), adminVideoAccessLog(id)]);
      setVideo(detail);
      setNotes(detail.notes || "");
      setLog(access);
    } catch (e) {
      setError(e.message || "Could not load this submission.");
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function update(changes, label) {
    setSaving(label);
    try {
      const updated = await adminUpdateVideo(id, changes);
      setVideo((v) => ({ ...v, ...updated }));
      setLog(await adminVideoAccessLog(id));
      onChanged(updated);
      toast.success(label === "notes" ? "Notes saved" : `Marked ${VIDEO_STATUS[changes.status]?.label.toLowerCase()}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving("");
      setConfirm(null);
    }
  }

  async function remove() {
    setSaving("delete");
    try {
      await adminDeleteVideo(id);
      toast.success("Video deleted");
      onDeleted(id);
    } catch (e) {
      toast.error(e.message);
      setSaving("");
      setConfirm(null);
    }
  }

  const check = video?.quality_check;
  return (
    <div className="ish-admin-detail">
      <header className="ish-admin-detail-head">
        <div className="ish-stack ish-stack--1">
          <span className="ds-eyebrow">Submission #{id}</span>
          <h2 className="ds-h3">{video ? videoTitle(video) : "Loading…"}</h2>
        </div>
        <button type="button" className="ds-icon-btn" onClick={onClose} aria-label="Close details">
          <X size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      </header>

      {error && (
        <AuthFeedback variant="error">
          <p>{error}</p>
        </AuthFeedback>
      )}

      {!video && !error ? (
        <div className="ish-stack ish-stack--3">
          <Skeleton height="14rem" />
          <Skeleton height="1.25rem" width="60%" />
          <Skeleton height="1.25rem" width="40%" />
        </div>
      ) : video ? (
        <div className="ish-stack ish-stack--5">
          <PrivateVideo id={id} label={`Submission ${id}`} />

          <div className="ish-cluster">
            <StatusPill status={video.status} />
            <ScoreMeter value={video.quality_score} />
          </div>

          <dl className="ish-admin-dl">
            <div><dt>User</dt><dd>{video.user?.full_name || `User #${video.user_id}`}<span className="ish-muted">{video.user?.email}</span></dd></div>
            <div><dt>Submitted</dt><dd>{formatDateTime(video.created_at)}</dd></div>
            <div><dt>Source</dt><dd>{video.source === "camera" ? "Live camera" : "Upload"} · {video.file_ext?.toUpperCase()}</dd></div>
            <div><dt>Length · size</dt><dd>{formatSeconds(video.duration_seconds)} · {formatBytes(video.size_bytes)}</dd></div>
            <div><dt>Resolution</dt><dd>{video.width && video.height ? `${video.width}×${video.height}` : "—"}</dd></div>
            <div><dt>Consent</dt><dd>{video.consent_given ? `Given ${formatDateTime(video.consent_at)}` : "Not given"}</dd></div>
            {video.reviewed_at && <div><dt>Reviewed</dt><dd>{formatDateTime(video.reviewed_at)}</dd></div>}
          </dl>

          {check?.stats && (
            <section className="ish-stack ish-stack--2" aria-labelledby="qc-title">
              <h3 id="qc-title" className="ds-h4">Quality check</h3>
              <ul className="ish-admin-stats">
                {Object.entries(STAT_LABELS).map(([key, label]) =>
                  check.stats[key] != null ? (
                    <li key={key}>
                      <span>{label}</span>
                      <span className="ds-tabular">{Math.round(check.stats[key] * 100)}%</span>
                    </li>
                  ) : null
                )}
                <li>
                  <span>Frames checked</span>
                  <span className="ds-tabular">{check.framesChecked ?? "—"}</span>
                </li>
              </ul>
            </section>
          )}

          <div className="ds-field">
            <label htmlFor="video-notes" className="ds-field-label">Reviewer notes</label>
            <textarea
              id="video-notes"
              className="ds-textarea"
              rows={3}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Visible to admins only"
            />
            <div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => update({ notes }, "notes")}
                loading={saving === "notes"}
                disabled={notes === (video.notes || "")}
              >
                Save notes
              </Button>
            </div>
          </div>

          <div className="ish-admin-actions">
            <Button variant="primary" onClick={() => setConfirm("approved")} disabled={video.status === "approved" || Boolean(saving)}>
              <CheckCircle2 size={18} strokeWidth={2} aria-hidden="true" />
              <span>Approve</span>
            </Button>
            <Button variant="secondary" onClick={() => setConfirm("rejected")} disabled={video.status === "rejected" || Boolean(saving)}>
              <XCircle size={18} strokeWidth={2} aria-hidden="true" />
              <span>Reject</span>
            </Button>
            {video.status === "accepted" && (
              <Button variant="ghost" onClick={() => update({ status: "under_review" }, "review")} loading={saving === "review"}>
                Mark under review
              </Button>
            )}
            <Button variant="danger" onClick={() => setConfirm("delete")} disabled={Boolean(saving)}>
              <Trash2 size={18} strokeWidth={2} aria-hidden="true" />
              <span>Delete</span>
            </Button>
          </div>

          <section className="ish-stack ish-stack--2" aria-labelledby="access-title">
            <h3 id="access-title" className="ds-h4">Access log</h3>
            {log.length === 0 ? (
              <p className="ish-muted">No admin access recorded yet.</p>
            ) : (
              <ol className="ish-admin-log">
                {log.slice(0, 20).map((entry) => (
                  <li key={entry.id}>
                    <strong>{ACTION_LABELS[entry.action] || entry.action}</strong>
                    <span>{entry.actor_name || `User #${entry.actor_id}`}</span>
                    <time className="ish-muted">{formatDateTime(entry.created_at)}</time>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirm === "approved" || confirm === "rejected"}
        tone={confirm === "approved" ? "primary" : "danger"}
        title={confirm === "approved" ? "Approve this video?" : "Reject this video?"}
        description={confirm === "approved" ? "It will be marked as approved for training and translation." : "It stays stored but is marked as rejected."}
        confirmLabel={confirm === "approved" ? "Approve" : "Reject"}
        loading={saving === "status"}
        onConfirm={() => update({ status: confirm, notes }, "status")}
        onCancel={() => !saving && setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        title="Delete this video?"
        description="The file and its record are removed permanently. The access log keeps the entry."
        confirmLabel="Delete video"
        loading={saving === "delete"}
        onConfirm={remove}
        onCancel={() => !saving && setConfirm(null)}
      />
    </div>
  );
}

export default function VideoSubmissions() {
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const [score, setScore] = useState("");
  const [days, setDays] = useState("");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(query.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    let alive = true;
    setError("");
    adminListVideos({ status, source, search, page, pageSize: PAGE_SIZE })
      .then((res) => alive && setData(res))
      .catch((e) => {
        if (!alive) return;
        setError(e.message);
        setData({ items: [], total: 0, counts: {} });
      });
    return () => {
      alive = false;
    };
  }, [status, source, search, page, reload]);

  // Score and date are refined on the current page (server pages by status/search).
  const items = useMemo(() => {
    const now = Date.now();
    return (data?.items || []).filter((v) => {
      if (score === "low" && !(v.quality_score < 80)) return false;
      if (score && score !== "low" && !(v.quality_score >= Number(score))) return false;
      if (days && now - new Date(v.created_at).getTime() > Number(days) * 86400000) return false;
      return true;
    });
  }, [data, score, days]);

  const counts = data?.counts || {};
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const allCount = Object.values(counts).reduce((a, b) => a + b, 0);

  function patchItem(updated) {
    setData((d) => d && { ...d, items: d.items.map((v) => (v.id === updated.id ? { ...v, ...updated } : v)) });
    setReload((n) => n + 1);
  }

  return (
    <div className="ish-admin-page">
      {IS_DEMO_MODE && <AdminDemoNotice>Sample submissions. Videos you record in demo mode appear here too.</AdminDemoNotice>}

      <PageHeader eyebrow="Review" title="Video submissions" description="Videos that passed the quality check. Review, approve or remove them." />

      {error && (
        <AuthFeedback variant="error">
          <p>{error}</p>
        </AuthFeedback>
      )}

      <div className="ish-admin-tabs" role="tablist" aria-label="Filter by status">
        {STATUS_TABS.map((tab) => {
          const count = tab.value ? counts[tab.value] ?? 0 : allCount;
          return (
            <button
              key={tab.value || "all"}
              type="button"
              role="tab"
              aria-selected={status === tab.value}
              className={`ish-admin-tab ${status === tab.value ? "is-active" : ""}`.trim()}
              onClick={() => {
                setStatus(tab.value);
                setPage(1);
              }}
            >
              {tab.label}
              <span className="ish-admin-tab-count ds-tabular">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="ds-toolbar">
        <div className="ds-search-wrap">
          <Search size={18} strokeWidth={1.75} className="ds-search-icon" aria-hidden="true" />
          <label htmlFor="video-search" className="ds-sr-only">Search by user, email, file or #id</label>
          <input
            id="video-search"
            className="ds-input"
            type="search"
            placeholder="Search user, email, file or #id"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button type="button" className="ds-search-clear" onClick={() => setQuery("")} aria-label="Clear search">
              <X size={16} strokeWidth={2} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="ds-toolbar-filters">
          <div className="ds-toolbar-filter-item">
            <label htmlFor="video-source">Source</label>
            <select id="video-source" className="ds-select ds-select--toolbar" value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }}>
              <option value="">All sources</option>
              <option value="camera">Live camera</option>
              <option value="upload">Upload</option>
            </select>
          </div>
          <div className="ds-toolbar-filter-item">
            <label htmlFor="video-score">Score</label>
            <select id="video-score" className="ds-select ds-select--toolbar" value={score} onChange={(e) => setScore(e.target.value)}>
              {SCORE_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </div>
          <div className="ds-toolbar-filter-item">
            <label htmlFor="video-date">Date</label>
            <select id="video-date" className="ds-select ds-select--toolbar" value={days} onChange={(e) => setDays(e.target.value)}>
              {DATE_FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="ds-table-card ds-table-card--responsive">
        <div className="ds-table-scroll">
          <table className="ds-table">
            <thead>
              <tr>
                <th scope="col">Video</th>
                <th scope="col">User</th>
                <th scope="col">Score</th>
                <th scope="col">Status</th>
                <th scope="col" className="ds-col-hide-md">Submitted</th>
                <th scope="col"><span className="ds-sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {data === null ? (
                <tr>
                  <td colSpan={6} className="ds-table-empty-row">
                    <div className="ish-stack ish-stack--3" role="status" aria-label="Loading submissions">
                      <Skeleton height="2.75rem" />
                      <Skeleton height="2.75rem" />
                      <Skeleton height="2.75rem" />
                    </div>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="ds-table-empty-row">
                    <EmptyState
                      icon={Video}
                      title={search || status || source || score || days ? "No matching submissions" : "No submissions yet"}
                      description={search || status || source || score || days ? "Try other filters." : "Videos that pass the quality check will appear here."}
                    />
                  </td>
                </tr>
              ) : (
                items.map((video) => (
                  <tr key={video.id}>
                    <td className="ds-td-primary" data-label="Video">
                      <span className="ish-admin-video-cell">
                        <span className="ish-admin-video-icon" aria-hidden="true"><Video size={16} strokeWidth={2} /></span>
                        <span className="ish-stack ish-stack--1">
                          <strong className="ish-truncate">#{video.id} · {videoTitle(video)}</strong>
                          <span className="ish-muted">{formatSeconds(video.duration_seconds)} · {video.source === "camera" ? "Camera" : "Upload"}</span>
                        </span>
                      </span>
                    </td>
                    <td data-label="User">
                      <span className="ish-stack ish-stack--1">
                        <span>{video.user?.full_name || `User #${video.user_id}`}</span>
                        <span className="ish-muted ish-truncate">{video.user?.email}</span>
                      </span>
                    </td>
                    <td data-label="Score"><ScoreMeter value={video.quality_score} /></td>
                    <td data-label="Status"><StatusPill status={video.status} /></td>
                    <td data-label="Submitted" className="ds-col-hide-md ds-tabular">{formatDateTime(video.created_at)}</td>
                    <td className="ds-td-actions">
                      <Button variant="secondary" size="sm" onClick={() => setOpenId(video.id)} aria-label={`Review submission ${video.id}`}>
                        <Eye size={16} strokeWidth={2} aria-hidden="true" />
                        <span>Review</span>
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {total > PAGE_SIZE && (
          <div className="ds-table-footer">
            <span className="ds-body-sm ds-tabular">{total} submissions</span>
            <Pagination currentPage={page} totalPages={totalPages} onPageChange={setPage} />
          </div>
        )}
      </div>

      <Drawer open={openId !== null} onClose={() => setOpenId(null)} ariaLabel="Submission details" side="end" className="ish-admin-drawer">
        {openId !== null && (
          <DetailPanel
            key={openId}
            id={openId}
            onClose={() => setOpenId(null)}
            onChanged={patchItem}
            onDeleted={() => {
              setOpenId(null);
              setReload((n) => n + 1);
            }}
          />
        )}
      </Drawer>
    </div>
  );
}
