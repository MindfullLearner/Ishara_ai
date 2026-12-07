import { useEffect, useState } from "react";
import { Play, Trash2, Video, X } from "lucide-react";
import { deleteMyVideo, listMyVideos } from "../../api/videos";
import AuthFeedback from "../AuthFeedback";
import ConfirmDialog from "../ds/ConfirmDialog";
import Skeleton from "../ds/Skeleton";
import StatusBadge from "../ds/StatusBadge";
import { useToast } from "../ds/Toast";
import PrivateVideo from "./PrivateVideo";
import { VIDEO_STATUS, formatBytes, formatDateTime, formatSeconds, videoTitle } from "./videoStatus";

/** The signed-in user's stored (quality-passed) videos, with play + delete. */
export default function MyVideos() {
  const toast = useToast();
  const [videos, setVideos] = useState(null);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(null);
  const [pending, setPending] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let alive = true;
    listMyVideos()
      .then((list) => alive && setVideos(list))
      .catch((e) => {
        if (!alive) return;
        setError(e.message);
        setVideos([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function confirmDelete() {
    if (!pending) return;
    setDeleting(true);
    try {
      await deleteMyVideo(pending.id);
      setVideos((list) => list.filter((v) => v.id !== pending.id));
      if (playing === pending.id) setPlaying(null);
      toast.success("Video deleted");
      setPending(null);
    } catch (e) {
      toast.error(e.message || "Could not delete this video.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section className="ish-panel ish-panel--list" aria-labelledby="ish-my-videos-title" aria-busy={videos === null}>
      <header className="ish-panel-head">
        <h2 id="ish-my-videos-title" className="ds-h3">My videos</h2>
        <p className="ish-panel-sub">Videos that passed the quality check. Only you and the review team can see them.</p>
      </header>

      {error && (
        <AuthFeedback variant="error" title="Couldn’t load your videos">
          <p>{error}</p>
        </AuthFeedback>
      )}

      {videos === null ? (
        <ul className="ish-history-list">
          {[0, 1].map((k) => (
            <li key={k} className="ish-history-item">
              <Skeleton width="2.75rem" height="2.75rem" className="ish-skeleton-tile" />
              <div className="ish-stack ish-stack--2 ish-grow">
                <Skeleton width="50%" height="1rem" />
                <Skeleton width="30%" height="0.85rem" />
              </div>
            </li>
          ))}
        </ul>
      ) : videos.length === 0 && !error ? (
        <div className="ish-empty">
          <span className="ish-empty-icon" aria-hidden="true">
            <Video size={22} strokeWidth={1.8} />
          </span>
          <p className="ish-empty-title">No stored videos yet</p>
          <p className="ish-empty-text">When a recording passes the quality check, it appears here.</p>
        </div>
      ) : (
        <ul className="ish-history-list">
          {videos.map((video) => {
            const status = VIDEO_STATUS[video.status] || { label: video.status, tone: "neutral" };
            const open = playing === video.id;
            return (
              <li key={video.id} className="ish-history-item ish-video-item">
                <span className={`ish-recent-icon ${video.source === "camera" ? "is-camera" : ""}`.trim()} aria-hidden="true">
                  <Video size={18} strokeWidth={1.9} />
                </span>
                <div className="ish-history-main">
                  <p className="ish-history-text">{videoTitle(video)}</p>
                  <p className="ish-recent-meta">
                    <span className="ish-nowrap">{formatDateTime(video.created_at)}</span>
                    {video.duration_seconds != null && <span className="ish-nowrap">· {formatSeconds(video.duration_seconds)}</span>}
                    {video.size_bytes ? <span className="ish-nowrap">· {formatBytes(video.size_bytes)}</span> : null}
                    {video.quality_score != null && <span className="ish-nowrap">· score {Math.round(video.quality_score)}</span>}
                  </p>
                </div>
                <div className="ish-history-side">
                  <StatusBadge label={status.label} tone={status.tone} />
                  <button
                    type="button"
                    className="ish-icon-toggle"
                    onClick={() => setPlaying(open ? null : video.id)}
                    aria-expanded={open}
                    aria-label={open ? `Close ${videoTitle(video)}` : `Play ${videoTitle(video)}`}
                  >
                    {open ? <X size={18} strokeWidth={2} aria-hidden="true" /> : <Play size={18} strokeWidth={2} aria-hidden="true" />}
                  </button>
                  <button
                    type="button"
                    className="ish-icon-toggle is-danger"
                    onClick={() => setPending(video)}
                    aria-label={`Delete ${videoTitle(video)}`}
                  >
                    <Trash2 size={18} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>
                {open && (
                  <div className="ish-video-player">
                    <PrivateVideo id={video.id} label={videoTitle(video)} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title="Delete this video?"
        description="The file and its record are removed permanently."
        confirmLabel="Delete video"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => !deleting && setPending(null)}
      />
    </section>
  );
}
