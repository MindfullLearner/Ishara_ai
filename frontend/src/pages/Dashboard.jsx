import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Bookmark,
  Camera,
  Clock3,
  Lightbulb,
  Upload,
  Video,
} from "lucide-react";
import {
  IS_DEMO_MODE,
  getDemoTranslationHistory,
  getDemoUserDashboardInsights,
  toggleDemoSavedSign,
} from "../api/demoStore";
import { getMyTranslations, toHistoryRecord } from "../api/translations";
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
  "Face the camera with your upper body and both hands in view.",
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

function isCameraRecord(item) {
  return /camera|live/i.test(`${item.source} ${item.source_language || ""}`);
}

export default function Dashboard({ user }) {
  const reduced = usePrefersReducedMotion();
  const heroRef = useRef(null);
  const firstName = user?.full_name?.trim().split(/\s+/)[0] || "there";

  const [records, setRecords] = useState(() =>
    IS_DEMO_MODE ? getDemoTranslationHistory() : null
  );
  const [loadError, setLoadError] = useState("");
  const [insightsVersion, setInsightsVersion] = useState(0);
  const [tipIndex, setTipIndex] = useState(() => new Date().getDate() % TIPS.length);

  useEffect(() => {
    if (IS_DEMO_MODE) return undefined;
    let active = true;
    getMyTranslations()
      .then((items) => active && setRecords((items || []).map(toHistoryRecord)))
      .catch((error) => {
        if (!active) return;
        setRecords([]);
        setLoadError(error.message || "Could not load your recent translations.");
      });
    return () => {
      active = false;
    };
  }, []);

  const insights = useMemo(
    () => (IS_DEMO_MODE ? getDemoUserDashboardInsights() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [insightsVersion]
  );

  const recent = (records || []).slice(0, 4);
  const stats = [
    { label: "Translations", value: records?.length ?? 0 },
    {
      label: "Completed",
      value: (records || []).filter((item) => item.status === "completed").length,
    },
    ...(insights ? [{ label: "Saved signs", value: insights.stats.savedSignsCount }] : []),
  ];
  const quickSigns = insights ? insights.signs.slice(0, 4) : [];

  function toggleSign(signId) {
    toggleDemoSavedSign(signId);
    setInsightsVersion((v) => v + 1);
  }

  return (
    <UserShell user={user} pageTitle="Dashboard">
      <StaggerContainer stagger={0.06} delay={0.02} className="ish-dash">
        <StaggerItem y={8}>
          <header className="ish-page-head">
            <p className="ish-dash-date">
              {new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
            </p>
            <h1 className="ds-h1">
              {greetingFor()}, {firstName}
            </h1>
            <p className="ish-page-lead">What would you like to translate today?</p>
          </header>
        </StaggerItem>

        <section className="ish-dash-start" aria-label="Start a translation">
          <StaggerItem y={12} className="ish-dash-start-main">
            <article ref={heroRef} className="ish-start-hero ds-on-dark">
              {!reduced && (
                <FluidCanvas
                  className="ish-fluid--passive"
                  options={{ ...brandGlowPreset(), maxAlpha: 0.28 }}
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
                <span className="ish-start-hero-icon" aria-hidden="true">
                  <Video size={26} strokeWidth={1.8} />
                </span>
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
              <span className="ish-upload-card-icon" aria-hidden="true">
                <Upload size={24} strokeWidth={1.8} />
              </span>
              <h2 className="ish-upload-card-title">Upload a video</h2>
              <p className="ish-upload-card-text">
                Already recorded your question? Upload the clip and we’ll check it before translating.
              </p>
              <p className="ish-upload-card-meta">MP4, WebM or MOV · up to {criteria.upload.maxSizeMB} MB</p>
              <Button variant="secondary" size="lg" to="/dashboard/upload-video" className="ish-upload-card-btn">
                <span>Choose a video</span>
                <ArrowRight size={18} strokeWidth={2} className="ds-rtl-flip" aria-hidden="true" />
              </Button>
            </article>
          </StaggerItem>
        </section>

        <StaggerItem y={10}>
          <dl className="ish-stat-strip ish-dash-stats" aria-label="Your activity">
            {stats.map((stat) => (
              <div key={stat.label} className="ish-stat">
                <dt>{stat.label}</dt>
                <dd>
                  {records === null ? (
                    <Skeleton width="2.5rem" height="1.75rem" />
                  ) : (
                    <AnimatedCounter value={stat.value} />
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </StaggerItem>

        <div className="ish-dash-grid">
          <StaggerItem y={14}>
            <section className="ish-panel" aria-labelledby="dash-recent-title">
              <div className="ish-panel-head">
                <h2 id="dash-recent-title" className="ds-h3">
                  Recent translations
                </h2>
                {recent.length > 0 && (
                  <Button variant="ghost" size="sm" to="/dashboard/translation-history">
                    View all
                  </Button>
                )}
              </div>

              {records === null ? (
                <ul className="ish-recent-list" aria-busy="true">
                  {[0, 1, 2].map((key) => (
                    <li key={key} className="ish-recent-item">
                      <Skeleton width="2.75rem" height="2.75rem" className="ish-skeleton-tile" />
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
                  <p className="ish-empty-title">No translations yet</p>
                  <p className="ish-empty-text">
                    {loadError || "Your first translation will appear here."}
                  </p>
                  <Button variant="primary" size="sm" to="/dashboard/live-camera">
                    Start signing
                  </Button>
                </div>
              ) : (
                <ul className="ish-recent-list">
                  {recent.map((item) => {
                    const camera = isCameraRecord(item);
                    const Icon = camera ? Video : Upload;
                    return (
                      <li key={item.id} className="ish-recent-item">
                        <span className={`ish-recent-icon ${camera ? "is-camera" : ""}`.trim()} aria-hidden="true">
                          <Icon size={18} strokeWidth={1.9} />
                        </span>
                        <div className="ish-recent-copy">
                          <p className="ish-recent-text">{item.gloss_preview || item.source}</p>
                          <p className="ish-recent-meta">
                            <span className="ish-truncate">{item.source}</span>
                            <span aria-hidden="true">·</span>
                            <span className="ish-nowrap">
                              <Clock3 size={13} strokeWidth={2} aria-hidden="true" /> {timeAgo(item.created_at)}
                            </span>
                          </p>
                        </div>
                        {item.status !== "completed" && (
                          <span className={`ish-status ish-status--${item.status}`}>
                            {item.status === "processing" ? "Processing" : "Failed"}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </StaggerItem>

          <StaggerItem y={14} className="ish-dash-aside">
            {quickSigns.length > 0 && (
              <section className="ish-panel" aria-labelledby="dash-signs-title">
                <div className="ish-panel-head">
                  <h2 id="dash-signs-title" className="ds-h4">
                    PSL quick reference
                  </h2>
                </div>
                <ul className="ish-sign-list">
                  {quickSigns.map((sign) => (
                    <li key={sign.id} className="ish-sign-item">
                      <div className="ish-sign-copy">
                        <strong>{sign.word}</strong>
                        <span>{sign.category}</span>
                      </div>
                      <button
                        type="button"
                        className={`ish-icon-toggle ${sign.saved ? "is-on" : ""}`.trim()}
                        onClick={() => toggleSign(sign.id)}
                        aria-pressed={sign.saved}
                        aria-label={sign.saved ? `Remove ${sign.word} from saved signs` : `Save ${sign.word}`}
                      >
                        <Bookmark size={17} strokeWidth={2} fill={sign.saved ? "currentColor" : "none"} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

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
