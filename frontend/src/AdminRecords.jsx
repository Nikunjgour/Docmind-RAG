import { useEffect, useRef, useState } from "react";
import { Ban, CheckCircle2, ChevronLeft, ChevronRight, KeyRound, Search, Trash2, X } from "lucide-react";
import { adminRequest, useAdminData } from "./adminApi";

// Missing login ko dash dikhao, audit ke liye local time bhi rakho.
function date(value, time = false) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", ...(time && { timeStyle: "short" }) });
}

// Native dialog se focus aur Escape sambhalo. Pending action ke beech close mat karo.
function Panel({ title, drawer, busy, close, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog ref={ref} aria-label={title} className={drawer ? "ops-panel ops-drawer" : "ops-panel"}
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
    <div className="ops-row"><h2>{title}</h2>
      <button disabled={busy} className="icon" onClick={close} aria-label="Close"><X/></button>
    </div>
    {children}
  </dialog>;
}

// User ke chat cards ya chat ka read-only transcript dikhao.
function Detail({ row, close, open }) {
  const user = Boolean(row.id);
  const { data, error } = useAdminData(user ? "/users/" + row.id : "/chats/" + row.chatId + "/messages");
  return <Panel title={user ? "User details" : "Message history"} drawer close={close}>
    {error ? <p role="alert">{error}</p> : !data ? <div className="ops-skeleton"/> : user ? <>
      <h2>{data.name}</h2><p>{data.email}</p>
      <p>Joined {date(data.createdAt)} · {data.status}</p>
      <p>Last sign-in {date(data.lastLoginAt, true)}</p>
      <h3>Chats ({data.chatCount})</h3>
      {!data.chats.length && <p>No chats yet.</p>}
      {data.chats.map(chat => <button className="ops-chat" key={chat.chatId} onClick={() => open(chat)}>
        <span>{chat.title}<small>{chat.document?.name ?? "General"} · {chat.messageCount} messages</small></span><ChevronRight/>
      </button>)}
    </> : <>
      <h2>{row.title}</h2><p>{row.document?.name ?? "General chat"} · Read only</p>
      {!data.messages.length && <p className="ops-empty">No messages yet.</p>}
      {data.messages.map((message, i) => <div className="ops-message" key={i}>
        <b>{message.role === "user" ? "User" : "DocMind"}</b>
        <div>{message.text}</div>
        {message.sources?.length > 0 && <details><summary>Sources ({message.sources.length})</summary>
          {message.sources.map((source, j) => <p key={j}>Page {source.page} · {source.content ?? source.text}</p>)}
        </details>}
      </div>)}
    </>}
  </Panel>;
}

// Confirm hone tak kuch mat badlo. Generated password sirf is dialog mein rakho.
function Change({ action, row, close, done }) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [temporary, reveal] = useState("");
  const reset = action === "reset-password";
  const remove = action === "delete";
  const label = reset ? "Reset password" : remove ? (row.id ? "Delete user" : "Delete chat") :
    action === "block" ? "Block user" : "Unblock user";

  // Selected record aur action se API path banao, double submit roko.
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const value = new FormData(event.currentTarget).get("password");
    wait(true);
    fail("");
    try {
      const base = row.id ? "/users/" + row.id : "/chats/" + row.chatId;
      const result = await adminRequest(remove ? base : base + "/" + action,
        remove ? "DELETE" : reset ? "POST" : "PATCH", reset ? (value ? { password: value } : {}) : undefined);
      if (result.temporaryPassword) reveal(result.temporaryPassword);
      else done(remove ? (row.id ? "User deleted" : "Chat deleted") : reset ? "Password reset" : "Access updated");
    } catch (err) {
      fail(err.message);
    } finally {
      wait(false);
    }
  }

  return <Panel title={label} busy={busy} close={temporary ? () => done("Password reset") : close}>
    {temporary ? <>
      <p>Save this temporary password now. It will only appear once.</p>
      <code>{temporary}</code><button className="primary" onClick={() => done("Password reset")}>Done</button>
    </> : <form onSubmit={submit}>
      <b>{row.email ?? row.title}</b>
      {remove ? <p>This permanently removes {row.id ? "the account and all its chats" : "this chat"},
        including documents and messages. This cannot be undone.</p> : reset ? <>
        <p>Existing sessions will expire. Leave blank to generate a password.</p>
        <label className="auth-field">Temporary password
          <span className="auth-input"><input name="password" type="password" autoComplete="new-password" minLength={8}/></span>
        </label>
      </> : <p>{action === "block" ? "This account will lose access immediately." : "This account will regain access."}</p>}
      {error && <div className="auth-error" role="alert">{error}</div>}
      <div className="ops-actions">
        <button type="button" disabled={busy} onClick={close}>Cancel</button>
        <button className={remove ? "ops-danger" : "primary"} disabled={busy}>{busy ? "Saving…" : label}</button>
      </div>
    </form>}
  </Panel>;
}

const columns = {
  users: ["Account", "Status", "Joined", "Last sign-in", "Chats", "Messages", "Actions"],
  chats: ["Chat", "Owner", "Document", "Messages", "Actions"],
  logs: ["Time", "Action", "Target", "IP address"],
};

// Table ke buttons ko accessible label aur hover hint do.
function Option({ title, icon: Icon, run }) {
  return <button className="icon" title={title} aria-label={title} onClick={run}><Icon/></button>;
}

// Search thoda ruk kar bhejo. Page badalne par sirf nayi list dikhao.
export default function Records({ kind, revision, refresh, notify }) {
  const [page, go] = useState(1);
  const [input, type] = useState("");
  const [search, filter] = useState("");
  const [panel, setPanel] = useState(null);
  const logs = kind === "logs";
  const users = kind === "users";
  const { data, error } = useAdminData("/" + kind + "?" + new URLSearchParams({ page, search, limit: 12 }), revision);
  const pages = data && Math.max(1, Math.ceil(data.total / data.limit));
  useEffect(() => {
    // Pehli render par timer mat lagao, warna turant khula page 2 reset ho jaayega.
    if (input.trim() === search) return;
    const timer = setTimeout(() => { filter(input.trim()); go(1); }, 300);
    return () => clearTimeout(timer);
  }, [input, search]);
  // Aakhri row delete ho toh pichhle page par jao.
  useEffect(() => { if (pages && page > pages) go(pages); }, [page, pages]);
  useEffect(() => { if (error) notify(error); }, [error, notify]);

  // Detail drawer aur confirmation ke liye selected record rakho.
  const open = row => setPanel({ row });
  const close = () => setPanel(null);
  // Save hone ke baad nayi list aur feedback dikhao.
  function done(message) {
    close();
    refresh();
    notify(message);
  }

  return <section className="ops-card ops-list">
    <div className="ops-row">
      {!logs && <label className="ops-search"><Search/>
        <input type="search" maxLength={100} aria-label={"Search " + kind} value={input}
          placeholder={users ? "Search name or email" : "Search title or document"} onChange={e => type(e.target.value)}/>
      </label>}
      <small>{data && data.total + (logs ? " entries" : " results")}</small>
    </div>
    {error ? <p className="auth-error" role="alert">{error}</p> :
      !data ? <div className="ops-skeleton" aria-label="Loading records" role="status"/> :
      !data.items.length ? <p className="ops-empty">{search ? "No matches. Try another search." : "No records yet."}</p> :
      <div className="ops-scroll"><table>
        <thead><tr>{columns[kind].map(label => <th key={label}>{label}</th>)}</tr></thead>
        <tbody>{data.items.map(row => {
          const blocked = row.status === "blocked";
          const change = action => setPanel({ action, row });
          return <tr key={row.id ?? row.chatId ?? row._id}>
            {logs ? <>
              <td data-label="Time">{date(row.timestamp, true)}</td><td data-label="Action">{row.action}</td><td data-label="Target">{row.target || "—"}</td><td data-label="IP address">{row.ip}</td>
            </> : <>
              <td data-label="Record"><button className="ops-link" onClick={() => open(row)}>{users ? row.name : row.title}</button>
                <small>{users ? row.email : row.chatId}</small></td>
              {users ? <>
                <td data-label="Status"><span className="ops-pill" data-warn={blocked}>{row.status}</span></td>
                <td data-label="Joined">{date(row.createdAt)}</td><td data-label="Last sign-in">{date(row.lastLoginAt)}</td><td data-label="Chats">{row.chatCount}</td>
              </> : <><td data-label="Owner">{row.owner?.name ?? "Unknown"}<small>{row.owner?.email}</small></td>
                <td data-label="Document">{row.document?.name ?? "—"}</td></>}
              <td data-label="Messages">{row.messageCount}</td>
              <td data-label="Actions"><div className="ops-actions">
                {users && <>
                  <Option title={blocked ? "Unblock user" : "Block user"} icon={blocked ? CheckCircle2 : Ban}
                    run={() => change(blocked ? "unblock" : "block")}/>
                  <Option title="Reset password" icon={KeyRound} run={() => change("reset-password")}/>
                </>}
                <Option title={users ? "Delete user" : "Delete chat"} icon={Trash2} run={() => change("delete")}/>
              </div></td>
            </>}
          </tr>;
        })}</tbody>
      </table></div>}
    {data && <div className="ops-pages">
      <button className="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => go(page - 1)}><ChevronLeft/></button>
      Page {page} of {pages}
      <button className="icon" aria-label="Next page" disabled={page >= pages} onClick={() => go(page + 1)}><ChevronRight/></button>
    </div>}
    {panel && (panel.action ? <Change {...panel} close={close} done={done}/> :
      <Detail row={panel.row} close={close} open={open}/>)}
  </section>;
}
