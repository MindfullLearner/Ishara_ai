import { Link } from "react-router-dom";
import IsharaConversation from "../brand/IsharaConversation";
import IsharaWordmark from "../brand/IsharaWordmark";

export default function Logo({
  to,
  surface = "dark",
  ariaLabel = "ISHARA AI",
  className = "",
}) {
  const isLight = surface === "light";

  const inner = (
    <>
      <span className="ds-logo-badge ds-logo-badge--convo" aria-hidden="true">
        <IsharaConversation tone={isLight ? "light" : "dark"} variant="nav" size={44} stroke={1.2} />
      </span>
      <IsharaWordmark className="ds-logo-wordmark" />
    </>
  );

  const classes = `ds-logo ${isLight ? "ds-logo--on-light" : ""} ${className}`.trim();

  if (to) {
    return (
      <Link to={to} className={classes} aria-label={ariaLabel}>
        {inner}
      </Link>
    );
  }

  return (
    <span className={classes} aria-label={ariaLabel}>
      {inner}
    </span>
  );
}
