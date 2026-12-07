import { Link } from "react-router-dom";
import IsharaMark from "../brand/IsharaMark";

export default function Logo({
  to,
  surface = "dark",
  ariaLabel = "ISHARA AI",
  className = "",
}) {
  const isLight = surface === "light";

  const inner = (
    <>
      <span className="ds-logo-badge ds-logo-badge--mark" aria-hidden="true">
        <IsharaMark size={30} tone={isLight ? "brand" : "inverse"} />
      </span>
      <span className="ds-logo-wordmark">
        ishara<span className="ds-logo-dotai">.ai</span>
      </span>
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
