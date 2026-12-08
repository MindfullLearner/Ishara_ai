import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Camera,
  Clock3,
  FileVideo,
  HardDrive,
  Languages,
  Film,
  Lightbulb,
  Upload,
  Video,
} from "lucide-react";
import { getMyTranslations, toHistoryRecord } from "../api/translations";
import { listMyVideos } from "../api/videos";
import Button from "../components/ds/Button";
import Skeleton from "../components/ds/Skeleton";
import UserShell from "../components/ds/UserShell";
import FluidCanvas from "../components/fx/FluidCanvas";
import criteria from "../quality/criteria";
import IsharaConversation from "../components/brand/IsharaConversation";
import { brandGlowPreset } from "../components/fx/fluidPresets";
import {
  AnimatedCounter,
  StaggerContainer,
  StaggerItem,
  usePrefersReducedMotion,
} from "../components/ds/MotionPrimitives";

const TIPS = [
  "Face the camera with your upper body in view; keep your signing hands inside the frame.",
  "Even, front-facing light makes hand shapes easier to recognise.",
  "Sign one complete phrase per recording for the clearest result.",
  "A plain background behind you helps the camera focus on your hands.",
];

function greetingFor(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function timeAgo(value) {
  const then = new Date(value).getTime();
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "Yesterday" : `${days} days ago`;
}

const STATUS_LABEL = { completed: "Completed", processing: "Processing", failed: "Failed" };

function localISODate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function isCameraRecord(item) {
  return /camera|live/i.test(`${item.source} ${item.source_language || ""}`);
}

export default function Dashboard({ user }) {
  const reduced = usePrefersReducedMotion();
  const heroRef = useRef(null);
  const firstName = user?.full_name?.trim().split(/\s+/)[0] || "there";
  const today = new Date();

  // null while loading; stays null on failure so no count is ever invented.
  const [records, setRecords] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [videos, setVideos] = useState(null);
  const [tipIndex, setTipIndex] = useState(() => new Date().getDate() % TIPS.length);

  useEffect(() => {
    let active = true;
    getMyTranslations()
      .then((items) => active && setRecords((items || []).map(toHistoryRecord)))
      .catch((error) => {
        if (!active) return;
        setLoadError(error.message || "Could not load your recent translations.");
      });
    listMyVideos()
      .then((items) => active && setVideos(Array.isArray(items) ? items : []))
      .catch(() => active && setVideos(undefined));
    return () => {
      active = false;
    };
  }, []);

  const list = records || [];
  const recent = list.slice(0, 5);
  const total = list.length;
  const cameraCount = list.filter(isCameraRecord).length;
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const thisWeek = list.filter((item) => new Date(item.created_at).getTime() >= weekAgo).length;
  const approvedVideos = Array.isArray(videos)
    ? videos.filter((video) => video.status === "approved").length
    : 0;
  const metrics = [
    {
      key: "total",
      label: "Translations",
      icon: Languages,
      state: records !== null ? "ready" : loadError ? "error" : "loading",
      value: total,
      note: total ? `${cameraCount} camera · ${total - cameraCount} upload` : "None yet",
    },
    {
      key: "week",
      label: "This week",
      icon: CalendarDays,
      state: records !== null ? "ready" : loadError ? "error" : "loading",
      value: thisWeek,
      note: "Translations in the last 7 days",
    },
    {
      key: "videos",
      label: "Videos submitted",
      icon: Film,
      state: Array.isArray(videos) ? "ready" : videos === undefined ? "error" : "loading",
      value: Array.isArray(videos) ? videos.length : 0,
      note: Array.isArray(videos) && videos.length ? `${approvedVideos} approved by the review team` : "Recordings that passed the quality check",
    },
  ];

  return (
    <UserShell user={user} pageTitle="Dashboard">
      <StaggerContainer stagger={0.06} delay={0.02} className="ish-dash ish-home">
        <StaggerItem y={8}>
          <header className="ish-home-head">
            <p className="ish-dash-date">
              <time dateTime={localISODate(today)}>
                {today.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
              </time>
            </p>
            <h1 className="ds-h1">
              {greetingFor(today)}, {firstName}
            </h1>
            <p className="ish-page-lead">
              Sign a question in front of your camera, or upload a clip you’ve already recorded.
            </p>
          </header>
        </StaggerItem>

        <section className="ish-dash-start ish-home-actions" aria-label="Start a translation">
          <StaggerItem y={12} className="ish-dash-start-main">
            <article ref={heroRef} className="ish-start-hero ds-on-dark">
              {!reduced && (
                <FluidCanvas
                  className="ish-fluid--passive"
                  options={{ ...brandGlowPreset(), maxAlpha: 0.22 }}
                  eventTargetRef={heroRef}
                />
              )}
              <IsharaConversation
                tone="dark"
                size={260}
                stroke={1.4}
                animate={!reduced}
                className="ish-start-hero-art"
              />
              <div className="ish-start-hero-body">
                <p className="ish-home-kicker">
                  <Video size={15} strokeWidth={2} aria-hidden="true" />
                  <span>Live camera</span>
                </p>
                <h2 className="ish-start-hero-title">Start signing</h2>
                <p className="ish-start-hero-text">
                  Sign in front of your camera. We’ll guide your framing.
                </p>
                <Button variant="yellow" size="lg" to="/dashboard/live-camera">
                  <span>Open camera</span>
                  <ArrowRight size={18} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
                </Button>
              </div>
            </article>
          </StaggerItem>

          <StaggerItem y={12} className="ish-dash-start-side">
            <article className="ish-upload-card">
              <p className="ish-home-kicker">
                <Upload size={15} strokeWidth={2} aria-hidden="true" />
                <span>Upload</span>
              </p>
              <h2 className="ish-upload-card-title">Upload a video</h2>
              <p className="ish-upload-card-text">
                Already recorded your question? Upload the clip and we’ll check it before translating.
              </p>
              <ul className="ish-upload-specs" aria-label="Accepted videos">
                <li>
                  <FileVideo size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>MP4, WebM or MOV</span>
                </li>
                <li>
                  <HardDrive size={15} strokeWidth={1.9} aria-hidden="true" />
                  <span>Up to {criteria.upload.maxSizeMB} MB</span>
                </li>
              </ul>
              <Button variant="secondary" size="lg" to="/dashboard/upload-video" className="ish-upload-card-btn">
                <span>Choose a video</span>
                <ArrowRight size={18} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
              </Button>
            </article>
          </StaggerItem>
        </section>

        <StaggerItem y={10}>
          <dl className="ish-metrics" aria-label="Your activity">
            {metrics.map((metric) => {
              const Icon = metric.icon;
              return (
                <div key={metric.key} className="ish-metric">
                  <dt className="ish-metric-label">
                    <span>{metric.label}</span>
                    <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
                  </dt>
                  <dd className="ish-metric-value">
                    {metric.state === "loading" ? (
                      <Skeleton width="3rem" height="2rem" />
                    ) : metric.state === "error" ? (
                      <span aria-label="Not available">—</span>
                    ) : (
                      <AnimatedCounter value={metric.value} />
                    )}
                  </dd>
                  <dd className="ish-metric-note">
                    {metric.state === "loading" ? (
                      <Skeleton width="70%" height="0.8rem" />
                    ) : metric.state === "error" ? (
                      "Couldn’t load right now"
                    ) : (
                      metric.note
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        </StaggerItem>

        <div className="ish-dash-grid ish-home-lower">
          <StaggerItem y={14}>
            <section className="ish-panel ish-activity" aria-labelledby="dash-recent-title">
              <div className="ish-panel-head">
                <div>
                  <h2 id="dash-recent-title" className="ds-h3">
                    Recent activity
                  </h2>
                  <p className="ish-activity-sub">Your latest translations</p>
                </div>
                {recent.length > 0 && (
                  <Button variant="ghost" size="sm" to="/dashboard/translation-history">
                    <span>View all</span>
                    <ArrowRight size={15} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
                  </Button>
                )}
              </div>

              {records === null && !loadError ? (
                <ul className="ish-recent-list" aria-busy="true">
                  {[0, 1, 2].map((key) => (
                    <li key={key} className="ish-recent-item">
                      <Skeleton width="2.5rem" height="2.5rem" className="ish-skeleton-tile" />
                      <div className="ish-stack ish-stack--2 ish-grow">
                        <Skeleton width="60%" height="1rem" />
                        <Skeleton width="40%" height="0.875rem" />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : recent.length === 0 ? (
                <div className="ish-empty">
                  <span className="ish-empty-icon" aria-hidden="true">
                    <Camera size={24} strokeWidth={1.8} />
                  </span>
                  <p className="ish-empty-title">
                    {loadError ? "Couldn’t load your translations" : "No translations yet"}
                  </p>
                  <p className="ish-empty-text">
                    {loadError || "Your first translation will appear here."}
                  </p>
                  <Button variant="primary" size="sm" to="/dashboard/live-camera">
                    Start signing
                  </Button>
                </div>
              ) : (
                <table className="ish-activity-table">
                  <thead>
                    <tr>
                      <th scope="col">Translation</th>
                      <th scope="col">Source</th>
                      <th scope="col">Date</th>
                      <th scope="col" className="ish-activity-status-col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recent.map((item) => {
                      const camera = isCameraRecord(item);
                      const Icon = camera ? Video : Upload;
                      return (
                        <tr key={item.id}>
                          <td className="ish-activity-main">
                            <span className={`ish-recent-icon ${camera ? "is-camera" : ""}`.trim()} aria-hidden="true">
                              <Icon size={17} strokeWidth={1.9} />
                            </span>
                            <span className="ish-activity-copy">
                              <span className="ish-recent-text">{item.gloss_preview || item.source}</span>
                              <span className="ish-activity-file ish-truncate">{item.source}</span>
                            </span>
                          </td>
                          <td className="ish-activity-source">{camera ? "Camera" : "Upload"}</td>
                          <td className="ish-activity-date">
                            <time dateTime={item.created_at}>{formatDate(item.created_at)}</time>
                            <span className="ish-activity-ago">
                              <Clock3 size={12} strokeWidth={2} aria-hidden="true" /> {timeAgo(item.created_at)}
                            </span>
                          </td>
                          <td className="ish-activity-status-col">
                            <span className={`ish-status ish-status--${item.status}`}>
                              {STATUS_LABEL[item.status] || item.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </section>
          </StaggerItem>

          <StaggerItem y={14} className="ish-dash-aside">
            <section className="ish-tip" aria-labelledby="dash-tip-title">
              <div className="ish-tip-head">
                <span className="ish-tip-icon" aria-hidden="true">
                  <Lightbulb size={18} strokeWidth={2} />
                </span>
                <h2 id="dash-tip-title" className="ish-tip-title">
                  Quick tip
                </h2>
                <button
                  type="button"
                  className="ish-tip-next"
                  onClick={() => setTipIndex((i) => (i + 1) % TIPS.length)}
                  aria-label="Show next tip"
                >
                  Next
                </button>
              </div>
              <p className="ish-tip-text" aria-live="polite">
                {TIPS[tipIndex]}
              </p>
            </section>
          </StaggerItem>
        </div>
      </StaggerContainer>
    </UserShell>
  );
}
