import { Info } from "lucide-react";

export default function AdminNotice({ children }) {
  return (
    <aside className="ds-notice" role="note">
      <Info
        size={18}
        strokeWidth={2}
        className="ds-notice-icon"
        aria-hidden="true"
        focusable="false"
      />
      <div>
        <strong>About this page</strong>
        <span>{children}</span>
      </div>
    </aside>
  );
}
