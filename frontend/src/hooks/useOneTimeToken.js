import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Read ?token= once, then remove it from the address bar so the one-time
 * secret doesn't stay in browser history or get copied with the URL.
 */
export default function useOneTimeToken() {
  const [searchParams] = useSearchParams();
  const [token] = useState(() => searchParams.get("token") || "");

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("token")) {
      url.searchParams.delete("token");
      window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  return token;
}
