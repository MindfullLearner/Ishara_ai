import { Link } from "react-router-dom";
import { motion } from "motion/react";
import { usePrefersReducedMotion } from "./MotionPrimitives";

const MotionLink = motion.create(Link);

export default function Button({
  children,
  variant = "primary",
  size = "md",
  fullWidth = false,
  to,
  type = "button",
  disabled = false,
  loading = false,
  loadingLabel = "Please wait…",
  onClick,
  className = "",
  ...props
}) {
  const reduced = usePrefersReducedMotion();
  const sizeClass = size !== "md" ? `ds-btn--${size}` : "";
  const fullClass = fullWidth ? "ds-btn--full" : "";
  const classes = `ds-btn ds-btn--${variant} ${sizeClass} ${fullClass} ${className}`.trim();

  const motionProps =
    reduced || disabled || loading
      ? {}
      : {
          whileHover: { y: -1.5, transition: { duration: 0.18, ease: [0.16, 1, 0.3, 1] } },
          whileTap: { scale: 0.975, transition: { duration: 0.08, ease: [0.16, 1, 0.3, 1] } },
        };

  const content = loading ? (
    <>
      <span className="ds-spinner ds-spinner--sm" aria-hidden="true" />
      <span>{loadingLabel}</span>
    </>
  ) : (
    children
  );

  if (to) {
    return (
      <MotionLink className={classes} to={to} {...motionProps} {...props}>
        {content}
      </MotionLink>
    );
  }

  return (
    <motion.button
      className={classes}
      type={type}
      disabled={disabled || loading}
      onClick={onClick}
      aria-busy={loading || undefined}
      {...motionProps}
      {...props}
    >
      {content}
    </motion.button>
  );
}
