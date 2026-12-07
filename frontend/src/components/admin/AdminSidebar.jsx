import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  Activity,
  BookOpenText,
  Clapperboard,
  Hand,
  LayoutDashboard,
  ScrollText,
  Settings,
  Users,
  X,
} from "lucide-react";
import Drawer from "../ds/Drawer";
import Logo from "../ds/Logo";
import { adminListVideos } from "../../api/videos";
import { NavActiveIndicator } from "../ds/MotionPrimitives";

const NAV_GROUPS = [
  {
    group: "Overview",
    items: [
      { label: "Overview", path: "/admin", Icon: LayoutDashboard, end: true },
    ],
  },
  {
    group: "People",
    items: [
      { label: "Users", path: "/admin/users", Icon: Users },
    ],
  },
  {
    group: "Content",
    items: [
      { label: "PSL dictionary", path: "/admin/psl-dictionary", Icon: Hand },
      { label: "Knowledge base", path: "/admin/knowledge-base", Icon: BookOpenText },
    ],
  },
  {
    group: "Review",
    items: [
      { label: "Video submissions", path: "/admin/video-submissions", Icon: Clapperboard, badge: "videos" },
    ],
  },
  {
    group: "Operations",
    items: [
      { label: "System logs", path: "/admin/system-logs", Icon: ScrollText },
      { label: "Processing activity", path: "/admin/processing-activity", Icon: Activity },
    ],
  },
  {
    group: "Account",
    items: [
      { label: "Profile & settings", path: "/admin/profile-settings", Icon: Settings },
    ],
  },
];

function SidebarContent({ onNavigate, onCloseMobile, isDrawer = false, badges = {} }) {
  const layoutId = isDrawer ? "admin-drawer-active" : "admin-sidebar-active";

  return (
    <div className="ds-admin-sidebar-inner">
      <div
        className="ds-admin-brand"
        style={{ justifyContent: isDrawer ? "space-between" : "flex-start" }}
      >
        <div style={{ display: "flex", alignItems: "center", minInlineSize: 0 }}>
          <Logo to="/admin" surface="light" ariaLabel="ISHARA AI admin home" />
          <span className="ds-admin-brand-eyebrow">ADMIN</span>
        </div>

        {isDrawer && (
          <button
            type="button"
            className="ds-icon-btn"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            <X size={20} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
      </div>

      <nav className="ds-admin-nav" aria-label="Administration navigation">
        {NAV_GROUPS.map(({ group, items }) => (
          <div className="ds-admin-group" key={group}>
            <span className="ds-admin-group-label">{group}</span>
            {items.map(({ label, path, Icon, end, badge }) => (
              <NavLink
                key={path}
                to={path}
                end={Boolean(end)}
                onClick={onNavigate}
                aria-label={label}
                title={label}
                className={({ isActive }) =>
                  `ds-admin-nav-link ${isActive ? "active" : ""}`.trim()
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <NavActiveIndicator
                        layoutId={layoutId}
                        className="ds-admin-nav-active-pill"
                      />
                    )}
                    <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                    <span className="ds-admin-nav-text">{label}</span>
                    {badge && badges[badge] > 0 && (
                      <span className="ish-nav-count ds-tabular" aria-label={`${badges[badge]} new`}>
                        {badges[badge]}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
    </div>
  );
}

function useVideoBadge() {
  const location = useLocation();
  const [count, setCount] = useState(0);
  useEffect(() => {
    let alive = true;
    adminListVideos({ pageSize: 1 })
      .then((res) => alive && setCount((res.counts?.accepted || 0) + (res.counts?.under_review || 0)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [location.pathname]);
  return count;
}

function AdminSidebar({ mobileOpen = false, onCloseMobile }) {
  const badges = { videos: useVideoBadge() };
  return (
    <>
      <aside className="ds-admin-sidebar-desktop" aria-label="Admin sidebar">
        <SidebarContent badges={badges} />
      </aside>

      <Drawer
        open={mobileOpen}
        onClose={onCloseMobile}
        ariaLabel="Administration navigation menu"
      >
        <SidebarContent
          isDrawer
          badges={badges}
          onCloseMobile={onCloseMobile}
          onNavigate={onCloseMobile}
        />
      </Drawer>
    </>
  );
}

export default AdminSidebar;
