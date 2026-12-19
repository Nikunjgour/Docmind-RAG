// Admin dashboard ke charts aur service status dikhao.
import { Users, MessageSquare, MessagesSquare, UserCheck } from "lucide-react";
import { useAdminData } from "../../hooks/useAdminData";

// Signup ke daily count ko UTC date ke saath bar chart mein dikhao.
function Signups({ days }) {
  const max = Math.max(1, ...days.map((day) => day.count));
  return (
    <section className="ops-card">
      <div className="ops-row">
        <h2>New signups</h2>
        <small>14 days · UTC</small>
      </div>
      <div className="ops-chart">
        {days.map(({ date, count }, i) => (
          <div key={date} title={date + " · " + count + " signups"}>
            <b>{count}</b>
            <i style={{ height: Math.max(2, (count / max) * 115) }} />
            <small>{i % 2 === 0 ? date.slice(8) : ""}</small>
          </div>
        ))}
      </div>
      <small>
        {days[0]?.date} — {days.at(-1)?.date}
      </small>
    </section>
  );
}

// Counts se popular tools ko upar rakho. Empty case mein fake data mat dikhao.
function Tools({ usage }) {
  const rows = Object.entries(usage).sort((a, b) => b[1] - a[1]);
  return (
    <section className="ops-card">
      <h2>Tool usage</h2>
      {!rows.length && <p className="ops-empty">No recorded tool calls yet.</p>}
      {rows.map(([tool, count]) => (
        <div className="ops-tool" key={tool}>
          <div className="ops-row">
            {tool.replaceAll("_", " ")}
            <b>{count}</b>
          </div>
          <div>
            <i style={{ width: (100 * count) / rows[0][1] + "%" }} />
          </div>
        </div>
      ))}
    </section>
  );
}

// Connection ke flags ko loading, error ya status rows mein dikhao.
function HealthRows({ revision }) {
  const { data, error } = useAdminData("/system", revision);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <div className="ops-skeleton" />;
  return (
    <>
      {[
        ["MongoDB", data.mongoConnected, "Connected"],
        ["Vector index", data.vectorQueryable, "Queryable"],
        ["Gemini key", data.geminiConfigured, "Configured"],
      ].map(([label, ok, status]) => (
        <div className="ops-row ops-line" key={label}>
          {label}
          <span className="ops-pill" data-warn={!ok}>
            {ok ? status : "Unavailable"}
          </span>
        </div>
      ))}
      <small>
        Node {data.nodeVersion} · Uptime {Math.floor(data.uptimeSeconds / 3600)}h{" "}
        {Math.floor(data.uptimeSeconds / 60) % 60}m
      </small>
    </>
  );
}

// Connection flags, uptime aur Node version dikhao. Secret ki zaroorat nahi hai.
function System({ revision }) {
  return (
    <section className="ops-card">
      <h2>System health</h2>
      <HealthRows revision={revision} />
    </section>
  );
}

// Dashboard ke cards aur charts ko API ke numbers se bharo.
export default function Dashboard({ revision }) {
  const { data, error } = useAdminData("/stats", revision);
  if (error)
    return (
      <p className="auth-error" role="alert">
        {error}
      </p>
    );
  if (!data) return <div className="ops-skeleton" role="status" aria-label="Loading statistics" />;
  return (
    <>
      <Metrics {...{ data }} />

      <div className="ops-grid">
        <Signups days={data.signups} />
        <Tools usage={data.toolUsage} />
        <DatabaseCard {...{ data }} />

        <System revision={revision} />
      </div>
    </>
  );
}

// Counts ko chaar cards mein dikhao.
function Metrics({ data }) {
  const cards = [
    ["Total users", data.totalUsers, Users, data.blockedUsers + " blocked"],
    ["Active users", data.activeUsers, UserCheck, "Last 7 days"],
    ["Chats", data.totalChats, MessagesSquare, data.chatsWithDocuments + " with files"],
    ["Messages", data.totalMessages, MessageSquare, "Current transcripts"],
  ];

  return (
    <div className="ops-metrics">
      {cards.map(([label, count, Icon, hint]) => (
        <section key={label} className="ops-card">
          <div className="ops-row">
            {label}
            <Icon />
          </div>
          <strong>{count.toLocaleString()}</strong>
          <small>{hint}</small>
        </section>
      ))}
    </div>
  );
}

// Database ka size aur har collection ka count dikhao.
function DatabaseCard({ data }) {
  return (
    <section className="ops-card">
      <div className="ops-row">
        <h2>Database</h2>
        <small>
          {data.databaseBytes == null
            ? "Size unavailable"
            : (data.databaseBytes / 1048576).toLocaleString(undefined, { maximumFractionDigits: 2 }) + " MB"}
        </small>
      </div>
      <p>Estimated records per collection</p>
      <div className="ops-counts">
        {Object.entries(data.collections).map(([name, count]) => (
          <div key={name}>
            <small>{name}</small>
            <b>{count.toLocaleString()}</b>
          </div>
        ))}
      </div>
    </section>
  );
}
