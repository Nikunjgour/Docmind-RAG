// Admin login, dashboard aur management tabs ka page.
import { useEffect, useState } from "react";
import { Activity, LayoutDashboard, LogOut, MessagesSquare, Moon, RefreshCw, Sun, Users } from "lucide-react";
import { Mark } from "../components/Sidebar";
import Dashboard from "../components/admin/Dashboard";
import Records from "../components/admin/Records";
import AdminLogin from "./AdminLogin";
import { signOut } from "../services/api";
import { useAdminSession } from "../hooks/useAdminSession";
import { useTheme } from "../hooks/useTheme";
import "../styles/Admin.css";

const tabs = [
  ["stats", "Dashboard", LayoutDashboard, "Account activity and service health"],
  ["users", "Users", Users, "Review accounts and manage access"],
  ["chats", "Chats", MessagesSquare, "Inspect conversations for authorized support only"],
  ["logs", "Activity log", Activity, "Admin requests and sign-in attempts"],
];

// Tab select karne aur logout ke liye sidebar do.
function Navigation({ selected, select }) {
  return (
    <nav aria-label="Administration">
      <div className="brand">
        <Mark />
        DocMind
      </div>
      <small>Administration</small>
      <div>
        {tabs.map((item) => {
          const [id, label, Icon] = item;
          return (
            <button key={id} aria-current={id === selected ? "page" : undefined} onClick={() => select(item)}>
              <Icon />
              {label}
            </button>
          );
        })}
      </div>
      <button onClick={signOut}>
        <LogOut />
        Log out
      </button>
    </nav>
  );
}

// Selected tab aur refresh count ke hisaab se records ya stats dikhao.
function Workspace({ theme }) {
  const [tab, select] = useState(tabs[0]);
  const [revision, refresh] = useState(0);
  const [toast, notify] = useState(null);
  const [key, title, , subtitle] = tab;
  // Notification thodi der baad hatao.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => notify(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);
  return (
    <>
      <Navigation selected={key} select={select} />
      <main key={key}>
        <div className="ops-content">
          <AdminHeading {...{ title, subtitle, refresh, theme }} />
          {key === "stats" ? (
            <Dashboard revision={revision} />
          ) : (
            <Records kind={key} revision={revision} refresh={() => refresh((n) => n + 1)} notify={notify} />
          )}
        </div>
      </main>
      {toast && (
        <div className="ops-toast" role="status">
          {toast}
        </div>
      )}
    </>
  );
}

// Admin route par expiry sambhalo aur user app se alag navigation rakho.
export default function AdminPage() {
  const login = location.pathname.replace(/\/$/, "") === "/admin/login";
  const { dark, toggleTheme } = useTheme(false);
  const allowed = useAdminSession(login);
  const theme = (
    <button className="icon" aria-label="Toggle theme" onClick={toggleTheme}>
      {dark ? <Sun /> : <Moon />}
    </button>
  );
  if (!allowed) return null;
  return (
    <div className="app ops" data-theme={dark ? "dark" : "light"}>
      {login ? <AdminLogin theme={theme} /> : <Workspace theme={theme} />}
    </div>
  );
}

// Page title ke saath refresh aur theme buttons dikhao.
function AdminHeading({ title, subtitle, refresh, theme }) {
  return (
    <div className="ops-title">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      <button className="icon" onClick={() => refresh((n) => n + 1)} aria-label="Refresh">
        <RefreshCw />
      </button>
      {theme}
    </div>
  );
}
