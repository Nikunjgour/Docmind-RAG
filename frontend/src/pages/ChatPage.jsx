// Verified account ke liye sidebar, conversation aur composer jodo.
import { useRef } from "react";
import { Menu, X, FileText } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useChats } from "../hooks/useChats";
import { useDocuments } from "../hooks/useDocuments";
import { useReply } from "../hooks/useReply";
import Sidebar from "../components/Sidebar";
import ChatDialogs from "../components/ChatDialogs";
import { Conversation, Composer } from "../components/Chat";
import "@fontsource-variable/inter/index.css";
import "../styles/App.css";

// Desktop rail aur mobile drawer mein wahi controls dikhao.
function Menus({ user, logout, chat, files, locked, drawer }) {
  const { chats, activeId, newChat, switchChat, askDelete, doc } = chat;
  const { removeDocument, choose, browse, picker } = files;
  const actions = { newChat, switchChat, askDelete, removeDocument, choose, browse };
  const sidebar = (
    <Sidebar
      user={user}
      logout={logout}
      chats={chats}
      activeId={activeId}
      doc={doc}
      busy={locked}
      {...actions}
      close={() => drawer.current.close()}
    />
  );
  return (
    <>
      <FilePicker {...{ picker, choose }} />
      <div className="rail">{sidebar}</div>
      <dialog
        className="drawer"
        aria-label="Chat menu"
        ref={drawer}
        onClick={(e) => {
          if (e.target === drawer.current) drawer.current.close();
        }}
      >
        {sidebar}
      </dialog>
    </>
  );
}

// Connection aur active file se header ka label do.
function modeLabel(busy, doc) {
  if (busy === "loading") return "Connecting…";
  if (doc === undefined) return "Disconnected";
  if (doc) return "Chatting with: " + doc.name;
  return "General chat";
}

// Disconnected ho toh retry dikhao, warna active conversation kholo.
function Thread({ chat, locked, send }) {
  const { doc, busy, messages, error, load } = chat;
  if (doc !== undefined) return <Conversation {...{ messages, busy: locked, doc, send }} />;
  return (
    <section className="connection">
      {busy ? (
        <p role="status">Connecting to DocMind…</p>
      ) : (
        <>
          <h1>Can’t open your chat</h1>
          <p role="alert">{error}</p>
          <button className="primary" onClick={load}>
            Retry
          </button>
        </>
      )}
    </section>
  );
}

// Progress aur error ko message box ke paas dikhao.
function ChatFooter({ chat, files, input, send, stop, locked }) {
  const { busy, notice, error, doc, setError, draft, setDraft } = chat;
  const { progress, browse } = files;
  return (
    <footer>
      {busy === "upload" && (
        <div className="status" role="status">
          {progress === 100 ? "Indexing document…" : "Uploading " + progress + "%"}
          <progress value={progress} max="100" aria-label="Upload progress" />
        </div>
      )}
      {notice && (
        <div className="status" role="status">
          {notice}
        </div>
      )}
      {error && doc !== undefined && (
        <div className="status error" role="alert">
          {error}
          <button className="icon" aria-label="Dismiss" onClick={() => setError("")}>
            <X />
          </button>
        </div>
      )}
      <Composer {...{ draft, setDraft, busy: locked, input, send, stop, browse, doc }} />
    </footer>
  );
}

// Verified user ke liye chats, active chat aur drafts alag rakho.
export default function ChatPage() {
  const { user, logout, themeButton } = useAuth();
  const drawer = useRef(null);
  const input = useRef(null);
  const chat = useChats(user.id, drawer);
  const files = useDocuments(chat, drawer, input);
  const { send, stop } = useReply(chat, input);
  const { doc, busy } = chat;
  const locked = busy || (doc === undefined ? "offline" : "");
  return (
    <>
      <Menus {...{ user, logout, chat, files, locked, drawer }} />
      <ChatDialogs chat={chat} files={files} />
      <main>
        <header>
          <button className="icon mobile" aria-label="Open menu" onClick={() => drawer.current.showModal()}>
            <Menu />
          </button>
          <span className="badge" title={doc?.name}>
            {doc ? <FileText size={15} /> : doc === null && <i />}
            <span>{modeLabel(busy, doc)}</span>
          </span>
          {themeButton}
        </header>
        <Thread {...{ chat, locked, send }} />
        <ChatFooter {...{ chat, files, input, send, stop, locked }} />
      </main>
    </>
  );
}

// Selected file bhejo aur same file dobara choose karne ke liye picker saaf karo.
function FilePicker({ picker, choose }) {
  return (
    <input
      ref={picker}
      type="file"
      hidden
      accept=".pdf,.txt"
      onChange={(e) => {
        choose(e.target.files);
        e.target.value = "";
      }}
    />
  );
}
