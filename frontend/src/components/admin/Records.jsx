// Users, chats aur activity log ki searchable tables dikhao.
import { useState } from "react";
import { Ban, CheckCircle2, ChevronLeft, ChevronRight, KeyRound, Search, Trash2 } from "lucide-react";
import { useRecords } from "../../hooks/useRecords";
import { date } from "./date";
import Change from "./Change";
import Detail from "./Detail";

const columns = {
  users: ["Account", "Status", "Joined", "Last sign-in", "Chats", "Messages", "Actions"],
  chats: ["Chat", "Owner", "Document", "Messages", "Actions"],
  logs: ["Time", "Action", "Target", "IP address"],
};

// Table ke buttons ko accessible label aur hover hint do.
function Option({ title, icon: Icon, run }) {
  return (
    <button className="icon" title={title} aria-label={title} onClick={run}>
      <Icon />
    </button>
  );
}

// Log ki row read-only hai. User aur chat ke liye actions dikhao.
function RecordRow({ row, users, logs, open, setPanel }) {
  const blocked = row.status === "blocked";
  // Action ke saath usi row ka confirmation kholo.
  const change = (action) => setPanel({ action, row });
  if (logs)
    return (
      <tr>
        <td data-label="Time">{date(row.timestamp, true)}</td>
        <td data-label="Action">{row.action}</td>
        <td data-label="Target">{row.target || "—"}</td>
        <td data-label="IP address">{row.ip}</td>
      </tr>
    );
  return (
    <tr>
      <td data-label="Record">
        <button className="ops-link" onClick={() => open(row)}>
          {users ? row.name : row.title}
        </button>
        <small>{users ? row.email : row.chatId}</small>
      </td>
      <RecordCells {...{ users, blocked, row }} />
      <td data-label="Messages">{row.messageCount}</td>
      <RowActions {...{ users, blocked, change }} />
    </tr>
  );
}

// Data aane tak skeleton aur empty result par saaf message do.
function Table({ state, kind, open, setPanel }) {
  const { error, data, search } = state;
  if (error)
    return (
      <p className="auth-error" role="alert">
        {error}
      </p>
    );
  if (!data) return <div className="ops-skeleton" aria-label="Loading records" role="status" />;
  if (!data.items.length)
    return <p className="ops-empty">{search ? "No matches. Try another search." : "No records yet."}</p>;
  return (
    <div className="ops-scroll">
      <table>
        <thead>
          <tr>
            {columns[kind].map((label) => (
              <th key={label}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.items.map((row) => (
            <RecordRow
              key={row.id ?? row.chatId ?? row._id}
              row={row}
              users={kind === "users"}
              logs={kind === "logs"}
              open={open}
              setPanel={setPanel}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Selected record ke liye detail ya confirmation kholo.
function Selection({ panel, close, open, done }) {
  if (!panel) return null;
  if (panel.action) return <Change {...panel} close={close} done={done} />;
  return <Detail row={panel.row} close={close} open={open} />;
}

// Search input aur page controls ko active table se jodo.
export default function Records({ kind, revision, refresh, notify }) {
  const state = useRecords(kind, revision, notify);
  const { page, go, input, type, data, pages } = state;
  const [panel, setPanel] = useState(null);
  const logs = kind === "logs";
  const users = kind === "users";
  // Detail drawer aur confirmation ke liye selected record rakho.
  const open = (row) => setPanel({ row });
  // Dialog band hone par selection hatao.
  const close = () => setPanel(null);
  // Save hone ke baad nayi list aur feedback dikhao.
  function done(message) {
    close();
    refresh();
    notify(message);
  }

  return (
    <section className="ops-card ops-list">
      <SearchBar {...{ kind, logs, users, input, type, data }} />

      <Table {...{ state, kind, open, setPanel }} />
      {data && <Pagination {...{ page, pages, go }} />}
      <Selection {...{ panel, close, open, done }} />
    </section>
  );
}

// Selected record ke liye allowed actions dikhao.
function RowActions({ users, blocked, change }) {
  return (
    <td data-label="Actions">
      <div className="ops-actions">
        {users && (
          <>
            <Option
              title={blocked ? "Unblock user" : "Block user"}
              icon={blocked ? CheckCircle2 : Ban}
              run={() => change(blocked ? "unblock" : "block")}
            />
            <Option title="Reset password" icon={KeyRound} run={() => change("reset-password")} />
          </>
        )}
        <Option title={users ? "Delete user" : "Delete chat"} icon={Trash2} run={() => change("delete")} />
      </div>
    </td>
  );
}

// Previous aur next se sahi page kholo.
function Pagination({ page, pages, go }) {
  return (
    <div className="ops-pages">
      <button className="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => go(page - 1)}>
        <ChevronLeft />
      </button>
      Page {page} of {pages}
      <button className="icon" aria-label="Next page" disabled={page >= pages} onClick={() => go(page + 1)}>
        <ChevronRight />
      </button>
    </div>
  );
}

// Naam ya document se search karo aur total results dikhao.
function SearchBar({ kind, logs, users, input, type, data }) {
  return (
    <div className="ops-row">
      {!logs && (
        <label className="ops-search">
          <Search />
          <input
            type="search"
            maxLength={100}
            aria-label={"Search " + kind}
            value={input}
            placeholder={users ? "Search name or email" : "Search title or document"}
            onChange={(e) => type(e.target.value)}
          />
        </label>
      )}
      <small>{data && data.total + (logs ? " entries" : " results")}</small>
    </div>
  );
}

// User ke liye access status aur chat ke liye owner aur file dikhao.
function RecordCells({ users, blocked, row }) {
  return users ? (
    <>
      <td data-label="Status">
        <span className="ops-pill" data-warn={blocked}>
          {row.status}
        </span>
      </td>
      <td data-label="Joined">{date(row.createdAt)}</td>
      <td data-label="Last sign-in">{date(row.lastLoginAt)}</td>
      <td data-label="Chats">{row.chatCount}</td>
    </>
  ) : (
    <>
      <td data-label="Owner">
        {row.owner?.name ?? "Unknown"}
        <small>{row.owner?.email}</small>
      </td>
      <td data-label="Document">{row.document?.name ?? "—"}</td>
    </>
  );
}
