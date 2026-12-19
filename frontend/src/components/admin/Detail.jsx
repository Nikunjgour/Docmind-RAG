// Account aur read-only conversation ka detail drawer.
import { ChevronRight } from "lucide-react";
import Panel from "./Panel";
import { date } from "./date";
import { useAdminData } from "../../hooks/useAdminData";

// User ki profile aur chats se clickable list dikhao.
function UserDetail({ data, open }) {
  return (
    <>
      <h2>{data.name}</h2>
      <p>{data.email}</p>
      <p>
        Joined {date(data.createdAt)} · {data.status}
      </p>
      <p>Last sign-in {date(data.lastLoginAt, true)}</p>
      <h3>Chats ({data.chatCount})</h3>
      {!data.chats.length && <p>No chats yet.</p>}
      {data.chats.map((chat) => (
        <button className="ops-chat" key={chat.chatId} onClick={() => open(chat)}>
          <span>
            {chat.title}
            <small>
              {chat.document?.name ?? "General"} · {chat.messageCount} messages
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </>
  );
}

// Messages aur sources ko sirf padhne ke liye dikhao.
function Transcript({ row, data }) {
  return (
    <>
      <h2>{row.title}</h2>
      <p>{row.document?.name ?? "General chat"} · Read only</p>
      {!data.messages.length && <p className="ops-empty">No messages yet.</p>}
      {data.messages.map((message, i) => (
        <div className="ops-message" key={i}>
          <b>{message.role === "user" ? "User" : "DocMind"}</b>
          <div>{message.text}</div>
          {message.sources?.length > 0 && (
            <details>
              <summary>Sources ({message.sources.length})</summary>
              {message.sources.map((source, j) => (
                <p key={j}>
                  Page {source.page} · {source.content ?? source.text}
                </p>
              ))}
            </details>
          )}
        </div>
      ))}
    </>
  );
}

// User ke chat cards ya chat ka read-only transcript dikhao.
export default function Detail({ row, close, open }) {
  const user = Boolean(row.id);
  const { data, error } = useAdminData(user ? "/users/" + row.id : "/chats/" + row.chatId + "/messages");
  let content = <div className="ops-skeleton" />;
  if (error) content = <p role="alert">{error}</p>;
  else if (data && user) content = <UserDetail data={data} open={open} />;
  else if (data) content = <Transcript row={row} data={data} />;
  return (
    <Panel title={user ? "User details" : "Message history"} drawer close={close}>
      {content}
    </Panel>
  );
}
