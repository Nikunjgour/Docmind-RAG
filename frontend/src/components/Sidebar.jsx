// Desktop aur mobile ke liye chats, file controls aur account menu dikhao.
import { useState } from "react";
import {
  Plus,
  UploadCloud,
  FileText,
  MessageSquare,
  X,
  CircleHelp,
  ChevronDown,
  Trash2,
  LogOut,
} from "lucide-react";

// Auth aur chat ke liye ek hi DocMind logo banao.
export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 36 36" aria-hidden="true">
      <rect width="36" height="36" rx="11" fill="currentColor" />
      <g fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 11v13l9 3 9-3V11M18 27V14M9 11l9 3 9-3" />
        <path d="m14 8 4 1.5L22 8" />
      </g>
    </svg>
  );
}

// Active aur baaki chats ke buttons ek list mein dikhao.
function ChatList({ chats, activeId, busy, switchChat, askDelete }) {
  return (
    <nav aria-label="Chats" className="chat-list">
      {chats.map((chat) => (
        <div key={chat.chatId} className={"chat-row" + (activeId === chat.chatId ? " active" : "")}>
          <button
            className="chat-select"
            disabled={!!busy}
            onClick={() => switchChat(chat.chatId)}
            aria-current={activeId === chat.chatId ? "page" : undefined}
            aria-label={"Open chat " + chat.title}
            title={chat.title}
          >
            {chat.document ? (
              <FileText size={16} aria-label="Document attached" />
            ) : (
              <MessageSquare size={16} />
            )}
            <span>{chat.title}</span>
          </button>
          <button
            className="icon chat-delete"
            disabled={!!busy}
            onClick={() => askDelete(chat)}
            title="Delete chat"
            aria-label={"Delete chat " + chat.title}
          >
            <Trash2 size={16} />
          </button>
        </div>
      ))}
    </nav>
  );
}

// File par drop aur remove actions ko active chat tak bhejo.
function DocumentControls({ doc, busy, removeDocument, browse, choose }) {
  const [over, setOver] = useState(false);
  return (
    <>
      {/* Sirf active chat ki file ke controls dikhao. */}
      <h2>Document</h2>
      {doc && <FileCard {...{ doc, busy, removeDocument }} />}
      <button
        className={"drop" + (over ? " over" : "")}
        disabled={!!busy}
        onClick={browse}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          choose(e.dataTransfer.files);
        }}
      >
        <UploadCloud size={25} />
        <strong>{doc ? "Replace document" : "Upload document"}</strong>
        <span>
          Drop a file or <b>browse</b>
        </span>
        <small>PDF or TXT · Up to 10 MB</small>
      </button>
    </>
  );
}

// User aur chat list se desktop sidebar ya mobile drawer banao.
export default function Sidebar({
  user,
  logout,
  chats,
  activeId,
  newChat,
  switchChat,
  askDelete,
  doc,
  busy,
  removeDocument,
  browse,
  choose,
  close,
}) {
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toUpperCase();
  const full = chats.length >= 2;
  const limit = "Max 2 chats. Delete one to start a new one.";
  return (
    <aside>
      <div className="brand">
        <Mark />
        DocMind
        <button className="icon mobile" aria-label="Close menu" onClick={close}>
          <X />
        </button>
      </div>
      <div className="new-wrap" title={full ? limit : undefined} tabIndex={full ? 0 : undefined}>
        <button
          className="primary new"
          disabled={!!busy || full}
          onClick={newChat}
          title={full ? limit : undefined}
        >
          <Plus />
          New chat
        </button>
        {full && <span role="tooltip">{limit}</span>}
      </div>
      <h2>Chats</h2>
      {/* Account ki chats aur unke delete controls dikhao. */}
      <ChatList {...{ chats, activeId, busy, switchChat, askDelete }} />
      <DocumentControls {...{ doc, busy, removeDocument, browse, choose }} />
      <details className="help">
        <summary>
          <CircleHelp size={18} />
          How it works
          <ChevronDown size={16} />
        </summary>
        <p>
          Ask anything in general chat. Upload a file to get answers from its text. Remove it to return to
          general chat.
        </p>
        <p>Keep up to two chats. Adding, replacing or removing a file clears only that chat’s messages.</p>
      </details>
      {/* Naam dabane par logout ka option kholo. */}
      <details className="account">
        <summary>
          <span className="avatar" aria-hidden="true">
            {initials}
          </span>
          <span title={user.name}>{user.name}</span>
          <ChevronDown size={16} />
        </summary>
        <button onClick={() => logout()}>
          <LogOut size={16} />
          Logout
        </button>
      </details>
    </aside>
  );
}

// Active file ka naam, page count aur remove button dikhao.
function FileCard({ doc, busy, removeDocument }) {
  return (
    <div className="file">
      <FileText />
      <div>
        <strong title={doc.name}>{doc.name}</strong>
        <small>
          {doc.pages} {doc.pages === 1 ? "page" : "pages"}
        </small>
      </div>
      <button
        className="icon"
        aria-label="Remove document"
        title="Remove document"
        disabled={!!busy}
        onClick={removeDocument}
      >
        <Trash2 size={17} />
      </button>
    </div>
  );
}
