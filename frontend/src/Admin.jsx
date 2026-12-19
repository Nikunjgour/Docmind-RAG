import { useEffect, useState } from "react";
import { Activity, ArrowRight, Eye, EyeOff, LayoutDashboard, LogOut, MessageSquare,
  MessagesSquare, Moon, RefreshCw, ShieldCheck, Sun, Users, UserCheck } from "lucide-react";
import { Mark } from "./Sidebar";
import { adminRequest, expiry, signOut, useAdminData } from "./adminApi";
import Records from "./AdminRecords";
import "./Admin.css";

const tabs = [
  ["stats", "Dashboard", LayoutDashboard, "Account activity and service health"],
  ["users", "Users", Users, "Review accounts and manage access"],
  ["chats", "Chats", MessagesSquare, "Inspect conversations for authorized support only"],
  ["logs", "Activity log", Activity, "Admin requests and sign-in attempts"],
];

// Email aur password form se bhejo. Failure par dobara submit karne do.
function Login({ theme }) {
  const [visible, show] = useState(false);
  const [pending, wait] = useState(false);
  const [error, fail] = useState("");

  // Credentials ko component state ya local storage mein mat rakho.
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    wait(true);
    fail("");
    try {
      await adminRequest("/auth/login", "POST", Object.fromEntries(form));
    } catch (err) {
      fail(err.message);
      wait(false);
    }
  }

  return <div className="ops-login">
    <div className="brand"><Mark/>DocMind</div>{theme}
    <form className="auth-form" onSubmit={submit}>
      <span className="ops-symbol"><ShieldCheck/></span>
      <h1>Admin sign in</h1>
      <p>Restricted access • DocMind administration</p>
      <label className="auth-field">Admin email
        <span className="auth-input"><input name="email" type="email" autoComplete="username" required/></span>
      </label>
      <div className="auth-field"><label htmlFor="ops-password">Password</label>
        <div className="auth-input">
          <input id="ops-password" name="password" type={visible ? "text" : "password"} autoComplete="current-password" required/>
          <button type="button" className="icon" aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => show(!visible)}>{visible ? <EyeOff/> : <Eye/>}</button>
        </div>
      </div>
      {error && <div className="auth-error" role="alert">{error}</div>}
      <button disabled={pending} className="primary">{pending ? "Signing in…" : "Sign in"}<ArrowRight/></button>
    </form>
  </div>;
}

// Signup ke daily count ko UTC date ke saath bar chart mein dikhao.
function Signups({ days }) {
  const max = Math.max(1, ...days.map(day => day.count));
  return <section className="ops-card">
    <div className="ops-row"><h2>New signups</h2><small>14 days · UTC</small></div>
    <div className="ops-chart">
      {days.map(({ date, count }, i) => <div key={date} title={date + " · " + count + " signups"}>
        <b>{count}</b><i style={{ height: Math.max(2, count / max * 115) }}/>
        <small>{i % 2 === 0 ? date.slice(8) : ""}</small>
      </div>)}
    </div>
    <small>{days[0]?.date} — {days.at(-1)?.date}</small>
  </section>;
}

// Counts se popular tools ko upar rakho. Empty case mein fake data mat dikhao.
function Tools({ usage }) {
  const rows = Object.entries(usage).sort((a, b) => b[1] - a[1]);
  return <section className="ops-card"><h2>Tool usage</h2>
    {!rows.length && <p className="ops-empty">No recorded tool calls yet.</p>}
    {rows.map(([tool, count]) => <div className="ops-tool" key={tool}>
      <div className="ops-row">{tool.replaceAll("_", " ")}<b>{count}</b></div>
      <div><i style={{ width: 100 * count / rows[0][1] + "%" }}/></div>
    </div>)}
  </section>;
}

// Connection flags, uptime aur Node version dikhao. Secret ki zaroorat nahi hai.
function System({ revision }) {
  const { data, error } = useAdminData("/system", revision);
  return <section className="ops-card"><h2>System health</h2>
    {error ? <p role="alert">{error}</p> : !data ? <div className="ops-skeleton"/> : <>
      {[["MongoDB", data.mongoConnected, "Connected"], ["Vector index", data.vectorQueryable, "Queryable"],
        ["Gemini key", data.geminiConfigured, "Configured"]].map(([label, ok, status]) =>
        <div className="ops-row ops-line" key={label}>{label}
          <span className="ops-pill" data-warn={!ok}>{ok ? status : "Unavailable"}</span>
        </div>)}
      <small>Node {data.nodeVersion} · Uptime {Math.floor(data.uptimeSeconds / 3600)}h {Math.floor(data.uptimeSeconds / 60) % 60}m</small>
    </>}
  </section>;
}

// Dashboard ke cards aur charts ko API ke numbers se bharo.
function Dashboard({ revision }) {
  const { data, error } = useAdminData("/stats", revision);
  if (error) return <p className="auth-error" role="alert">{error}</p>;
  if (!data) return <div className="ops-skeleton" role="status" aria-label="Loading statistics"/>;
  const cards = [
    ["Total users", data.totalUsers, Users, data.blockedUsers + " blocked"],
    ["Active users", data.activeUsers, UserCheck, "Last 7 days"],
    ["Chats", data.totalChats, MessagesSquare, data.chatsWithDocuments + " with files"],
    ["Messages", data.totalMessages, MessageSquare, "Current transcripts"],
  ];
  return <>
    <div className="ops-metrics">{cards.map(([label, count, Icon, hint]) =>
      <section key={label} className="ops-card"><div className="ops-row">{label}<Icon/></div>
        <strong>{count.toLocaleString()}</strong><small>{hint}</small></section>)}</div>
    <div className="ops-grid">
      <Signups days={data.signups}/><Tools usage={data.toolUsage}/>
      <section className="ops-card">
        <div className="ops-row"><h2>Database</h2><small>{data.databaseBytes == null ? "Size unavailable" :
          (data.databaseBytes / 1048576).toLocaleString(undefined, { maximumFractionDigits: 2 }) + " MB"}</small></div>
        <p>Estimated records per collection</p>
        <div className="ops-counts">{Object.entries(data.collections).map(([name, count]) =>
          <div key={name}><small>{name}</small><b>{count.toLocaleString()}</b></div>)}</div>
      </section>
      <System revision={revision}/>
    </div>
  </>;
}

// Admin route par expiry sambhalo aur user app se alag navigation rakho.
export default function Admin() {
  const login = location.pathname.replace(/\/$/, "") === "/admin/login";
  const [dark, setDark] = useState(() => (localStorage.getItem("docmind-theme") ||
    (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark");
  const [tab, select] = useState(tabs[0]);
  const [revision, refresh] = useState(0);
  const [toast, notify] = useState(null);
  const [key, title, , subtitle] = tab;
  const deadline = expiry();

  // Token khatam ho ya tab wapas khule toh private page band karo.
  useEffect(() => {
    if (login) return;
    if (deadline <= Date.now()) return signOut();
    const timer = setTimeout(signOut, deadline - Date.now());
    const check = () => { if (expiry() <= Date.now()) signOut(); };
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [login, deadline]);

  // Notification thodi der baad hatao.
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => notify(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Normal workspace wali theme preference share karo.
  function toggle() {
    localStorage.setItem("docmind-theme", dark ? "light" : "dark");
    setDark(!dark);
  }
  const theme = <button className="icon" aria-label="Toggle theme" onClick={toggle}>{dark ? <Sun/> : <Moon/>}</button>;
  if (!login && deadline <= Date.now()) return null;
  return <div className="app ops" data-theme={dark ? "dark" : "light"}>
    {login ? <Login theme={theme}/> : <>
      <nav aria-label="Administration">
        <div className="brand"><Mark/>DocMind</div>
        <small>Administration</small>
        <div>{tabs.map(item => {
          const [id, label, Icon] = item;
          return <button key={id} aria-current={id === key ? "page" : undefined}
            onClick={() => select(item)}><Icon/>{label}</button>;
        })}</div>
        <button onClick={signOut}><LogOut/>Log out</button>
      </nav>
      <main key={key}>
        <div className="ops-content">
          <div className="ops-title">
            <div><h1>{title}</h1><p>{subtitle}</p></div>
            <button className="icon" onClick={() => refresh(n => n + 1)} aria-label="Refresh"><RefreshCw/></button>{theme}
          </div>
          {key === "stats" ? <Dashboard revision={revision}/> :
            <Records kind={key} revision={revision} refresh={() => refresh(n => n + 1)} notify={notify}/>}
        </div>
      </main>
      {toast && <div className="ops-toast" role="status">{toast}</div>}
    </>}
  </div>;
}
