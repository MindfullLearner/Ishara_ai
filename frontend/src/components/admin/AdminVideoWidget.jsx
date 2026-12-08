import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import Button from "../ds/Button";
import EmptyState from "../ds/EmptyState";
import Skeleton from "../ds/Skeleton";
import StatusBadge from "../ds/StatusBadge";
import { VIDEO_STATUS, formatDateTime, videoTitle } from "../quality/videoStatus";

/** Dashboard card: video submission counts + latest five. */
export default function AdminVideoWidget({ videos, loading }) {
  const by = videos?.by_status || {};
  const stats = [
    { label: "Total stored", value: videos?.total },
    { label: "Last 24 hours", value: videos?.last_24h },
    { label: "Awaiting review", value: (by.accepted || 0) + (by.under_review || 0) },
    { label: "Approved", value: by.approved },
  ];
  return (
    <section className="ds-card" style={{ padding: "var(--ds-space-6)" }} aria-labelledby="ish-video-widget-title">
      <div className="ds-dash-section-head">
        <div>
          <h2 id="ish-video-widget-title" className="ds-h3">Video submissions</h2>
          <p className="ds-body-sm" style={{ color: "var(--ds-text-secondary)" }}>New videos are deleted after their quality check. Shown here: records kept from before.</p>
        </div>
        <Button variant="tertiary" size="sm" to="/admin/video-submissions">
          Review
        </Button>
      </div>

      {loading ? (
        <div className="ish-stack ish-stack--3" role="status" aria-label="Loading video submissions">
          <Skeleton height="4.5rem" />
          <Skeleton height="2.75rem" />
        </div>
      ) : !videos ? (
        <p className="ds-body-sm">Video data isn’t available.</p>
      ) : (
        <div className="ish-stack ish-stack--5">
          <div className="ish-video-widget-grid">
            {stats.map((s) => (
              <div key={s.label} className="ish-video-stat">
                <strong className="ds-tabular">{s.value ?? 0}</strong>
                <span>{s.label}</span>
              </div>
            ))}
          </div>
          {videos.latest?.length ? (
            <ul className="ish-latest-list">
              {videos.latest.map((v) => {
                const st = VIDEO_STATUS[v.status] || { label: v.status, tone: "neutral" };
                return (
                  <li key={v.id}>
                    <span className="ish-stack ish-stack--1" style={{ minInlineSize: 0 }}>
                      <strong className="ish-truncate">#{v.id} · {v.user?.full_name || videoTitle(v)}</strong>
                      <span className="ish-muted">{formatDateTime(v.created_at)} · score {Math.round(v.quality_score ?? 0)}</span>
                    </span>
                    <StatusBadge label={st.label} tone={st.tone} />
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState title="No submissions yet" description="New videos aren’t stored, so this stays empty." />
          )}
          <Link to="/admin/video-submissions" className="ds-link-row">
            <span>Open video submissions</span>
            <ArrowRight size={16} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
          </Link>
        </div>
      )}
    </section>
  );
}
