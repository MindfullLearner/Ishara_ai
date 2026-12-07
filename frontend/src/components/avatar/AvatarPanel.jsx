import { PersonStanding } from "lucide-react";

/**
 * Dedicated slot for the future PSL signing avatar.
 *
 * state: "idle" (no reply yet) | "loading" (reply being prepared)
 *        | "unavailable" (reply ready, avatar not built yet)
 * Pass `children` (e.g. a 3D <canvas>) later to render the real avatar;
 * the stage keeps a fixed 4:5 ratio so the layout never changes.
 */
export default function AvatarPanel({ state = "idle", children }) {
  const copy = {
    idle: {
      title: "PSL Avatar",
      text: "After a translation, a signing avatar will reply here in PSL.",
    },
    loading: {
      title: "Preparing the reply…",
      text: "The avatar will sign once the translation is ready.",
    },
    unavailable: {
      title: "Avatar coming soon",
      text: "This reply will be signed back here in PSL in a future update.",
    },
  }[state] || { title: "PSL Avatar", text: "" };

  return (
    <section className={`ish-avatar-panel is-${state}`} aria-labelledby="ish-avatar-title" aria-busy={state === "loading"}>
      <div className="ish-avatar-panel-head">
        <h2 id="ish-avatar-title" className="ish-avatar-title">
          PSL Avatar
        </h2>
        <span className="ish-avatar-badge">Coming soon</span>
      </div>

      <div className="ish-avatar-stage">
        {children || (
          <div className="ish-avatar-placeholder" aria-hidden="true">
            <span className="ish-avatar-halo" />
            <PersonStanding size={64} strokeWidth={1.4} />
          </div>
        )}
      </div>

      <div className="ish-avatar-copy" aria-live="polite">
        <p className="ish-avatar-state-title">{copy.title}</p>
        <p className="ish-avatar-state-text">{copy.text}</p>
      </div>
    </section>
  );
}
