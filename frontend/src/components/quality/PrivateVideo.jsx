import { useEffect, useState } from "react";
import { fetchVideoObjectUrl } from "../../api/videos";
import Spinner from "../ds/Spinner";

/** Plays a private video fetched with the auth header (never a public URL). */
export default function PrivateVideo({ id, label }) {
  const [state, setState] = useState({ url: "", status: "loading" });

  useEffect(() => {
    let alive = true;
    let handle = null;
    setState({ url: "", status: "loading" });
    fetchVideoObjectUrl(id)
      .then((result) => {
        handle = result;
        if (!alive) {
          if (result?.revoke) URL.revokeObjectURL(result.url);
          return;
        }
        setState(result ? { url: result.url, status: "ready" } : { url: "", status: "missing" });
      })
      .catch(() => alive && setState({ url: "", status: "error" }));
    return () => {
      alive = false;
      if (handle?.revoke) URL.revokeObjectURL(handle.url);
    };
  }, [id]);

  if (state.status === "loading") {
    return (
      <div className="ish-private-video is-loading" aria-busy="true">
        <Spinner />
      </div>
    );
  }
  if (state.status !== "ready") {
    return (
      <div className="ish-private-video is-empty">
        {state.status === "missing" ? "Preview isn’t available in demo mode after a reload." : "This video couldn’t be loaded."}
      </div>
    );
  }
  return <video className="ish-private-video" src={state.url} controls playsInline preload="metadata" aria-label={label} />;
}
