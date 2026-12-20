import { Link, useLocation } from "react-router-dom";
import { Video, CloudUpload, FileText, LayoutDashboard, LogOut, Snowflake } from "lucide-react";

const NAV_ITEMS = [
  { to: "/dashboard",  label: "Home",        icon: LayoutDashboard },
  { to: "/upload",     label: "Upload",      icon: CloudUpload },
  { to: "/transcript", label: "Transcript",  icon: FileText },
  { to: "/history",    label: "History",     icon: Video },
];

export default function Navbar({ username, onLogout }) {
  const { pathname } = useLocation();

  return (
    <nav
      style={{
        position: "sticky",
        top: 0,
        zIndex: 100,
        background: "rgba(11, 17, 32, 0.88)",
        backdropFilter: "blur(20px)",
        WebkitBackdropFilter: "blur(20px)",
        borderBottom: "1px solid var(--border-soft)",
        padding: "0 24px",
        height: 60,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
      }}
    >
      {/* Logo */}
      <Link
        to="/dashboard"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          textDecoration: "none",
          flexShrink: 0,
        }}
      >
        <span style={{ color: "var(--gold)", display: "flex" }}>
          <Snowflake size={22} />
        </span>
        <span
          style={{
            fontFamily: "'Plus Jakarta Sans', sans-serif",
            fontWeight: 800,
            fontSize: 20,
            letterSpacing: "-0.02em",
            background: "linear-gradient(135deg, var(--snow) 0%, var(--frost) 100%)",
            WebkitBackgroundClip: "text",
            WebkitTextFillColor: "transparent",
            backgroundClip: "text",
          }}
        >
          Vidoraa
        </span>
        <span className="badge badge-gold" style={{ fontSize: 10, padding: "2px 8px" }}>
          Winter &apos;26
        </span>
      </Link>

      {/* Nav links */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 4,
          flex: 1,
          justifyContent: "center",
          flexWrap: "wrap",
        }}
      >
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
          const active = pathname === to || pathname.startsWith(to + "/");
          return (
            <Link
              key={to}
              to={to}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 14px",
                borderRadius: "var(--radius)",
                fontSize: 13,
                fontWeight: active ? 600 : 400,
                color: active ? "var(--snow)" : "var(--text-secondary)",
                background: active ? "rgba(74, 144, 217, 0.18)" : "transparent",
                border: active ? "1px solid rgba(74, 144, 217, 0.3)" : "1px solid transparent",
                textDecoration: "none",
                transition: "all 0.18s",
              }}
              onMouseEnter={e => { if (!active) e.currentTarget.style.color = "var(--text-primary)"; }}
              onMouseLeave={e => { if (!active) e.currentTarget.style.color = "var(--text-secondary)"; }}
            >
              <Icon size={15} />
              <span>{label}</span>
            </Link>
          );
        })}
      </div>

      {/* User + logout */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
        <span
          style={{
            fontSize: 13,
            color: "var(--text-secondary)",
            maxWidth: 120,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          👋 {username}
        </span>
        <button
          onClick={onLogout}
          className="btn btn-ghost btn-sm"
          style={{ gap: 6 }}
          title="Sign out"
        >
          <LogOut size={14} />
          <span>Sign out</span>
        </button>
      </div>
    </nav>
  );
}
