import { useEffect, useRef, useState } from "react";
import { Menu, Moon, Sun, X, FileText } from "lucide-react";
import { loadChats, request, upload } from "./api";
import Sidebar from "./Sidebar";
import { Conversation, Composer } from "./Chat";
import "@fontsource-variable/inter/index.css";
import "./App.css";

const activeKey = "docmind-active-chat";
const system = window.matchMedia("(prefers-color-scheme: dark)");

export default function App() {
  const [dark, setDark] = useState(() => (localStorage.getItem("docmind-theme") || (system.matches ? "dark" : "light")) === "dark");
  const [chats, setChats] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const active = chats.find(chat => chat.chatId === activeId);
  const doc = active?.document;
  const drafts = useRef(new Map());
  const revision = doc?.revision ?? "general";
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState(0);
  const [deleting, setDeleting] = useState(null);
  const deleteDialog = useRef(null);
  const [pending, setPending] = useState(null);
  const drawer = useRef(null);
  const confirm = useRef(null);
  const picker = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    load();
    const sync = () => {
      if (!localStorage.getItem("docmind-theme")) setDark(system.matches);
    };
    system.addEventListener("change", sync);
    return () => system.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(id);
  }, [notice]);

  async function run(action, task) {
    setBusy(action);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (err) {
      if ([404, 409, 412].includes(err.status)) {
        try {
          await openChat(await loadChats(), activeId);
        } catch {
          setError("Could not refresh your chats. Reload the page to try again.");
          return;
        }
      }
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  function updateChat(updated) {
    setChats(list => list.map(item => item.chatId === updated.chatId ? updated : item));
  }

  async function openChat(list, id) {
    const selected = list.find(item => item.chatId === id) ?? list[0];
    const { chat, messages: history } = await request("/chats/" + selected.chatId + "/messages");
    if (activeId && activeId !== chat.chatId) drafts.current.set(activeId, draft);
    setChats(list.map(item => item.chatId === chat.chatId ? chat : item));
    setActiveId(chat.chatId);
    localStorage.setItem(activeKey, chat.chatId);
    setMessages(history.map(({ role, text, ...info }) =>
      role === "user" ? { message: text } : { ...info, answer: text }));
    if (chat.chatId !== activeId) setDraft(drafts.current.get(chat.chatId) ?? "");
  }

  function load() {
    run("loading", async () => openChat(await loadChats(), localStorage.getItem(activeKey)));
  }

  function switchChat(id) {
    drawer.current.close();
    run("switch", () => openChat(chats, id));
  }

  function newChat() {
    drawer.current.close();
    run("new", async () => {
      const created = await request("/chats", "POST");
      await openChat([...chats, created], created.chatId);
    });
  }

  function askDelete(chat) {
    drawer.current.close();
    setDeleting(chat);
    deleteDialog.current.showModal();
  }

  function deleteChat() {
    deleteDialog.current.close();
    run("delete", async () => {
      const list = await request("/chats/" + deleting.chatId, "DELETE", undefined,
        { revision: deleting.document?.revision ?? "general" });
      if (deleting.chatId === activeId) {
        setActiveId(null);
        setMessages([]);
        setDraft("");
      }
      await openChat(list, activeId);
      drafts.current.delete(deleting.chatId);
      setNotice("Chat deleted");
    });
  }

  function clear() {
    setMessages([]);
    setDraft("");
    drafts.current.delete(activeId);
    requestAnimationFrame(() => input.current?.focus());
  }

  function removeDocument() {
    drawer.current.close();
    run("remove", async () => {
      updateChat(await request("/chats/" + activeId + "/document", "DELETE", undefined, { revision }));
      clear();
      setNotice("Document removed");
    });
  }

  function choose(files) {
    if (!files.length || busy || doc === undefined) return;
    drawer.current.close();
    setNotice("");
    if (files.length > 1) return setError("Choose one document at a time.");
    const file = files[0];
    if (!/\.(pdf|txt)$/i.test(file.name) || !file.size || file.size > 10485760) {
      return setError("Choose a non-empty PDF or TXT file up to 10 MB.");
    }
    if (!doc) return submitFile(file);
    setPending(file);
    confirm.current.showModal();
  }

  function submitFile(file) {
    setProgress(0);
    run("upload", async () => {
      const info = await upload(activeId, file, setProgress, revision);
      updateChat(info.chat);
      if (!info.skipped) clear();
      setNotice(info.skipped ? "This file is already loaded." : "Document ready to chat");
    });
  }

  function send(value) {
    const message = value.trim();
    if (!message || busy || doc === undefined) return;
    setDraft("");
    setMessages([...messages, { message }]);
    run("chat", async () => {
      try {
        const { chat, ...reply } = await request("/chats/" + activeId + "/chat", "POST", { message }, { revision });
        updateChat(chat);
        setMessages([...messages, { message }, reply]);
      } catch (err) {
        setMessages(messages);
        setDraft(value);
        throw err;
      } finally {
        requestAnimationFrame(() => input.current?.focus());
      }
    });
  }

  const browse = () => picker.current.click();
  const locked = busy || (doc === undefined ? "offline" : "");
  const sidebar = <Sidebar {...{ chats, activeId, newChat, switchChat, askDelete, doc, busy: locked,
    removeDocument, choose, browse }} close={() => drawer.current.close()} />;
  const themeLabel = dark ? "Switch to light mode" : "Switch to dark mode";
  return <div className="app" data-theme={dark ? "dark" : "light"}>
    <input ref={picker} type="file" hidden accept=".pdf,.txt" onChange={e => {
      choose(e.target.files);
      e.target.value = "";
    }} />
    <div className="rail">{sidebar}</div>
    <dialog className="drawer" aria-label="Chat menu" ref={drawer} onClick={e => {
      if (e.target === drawer.current) drawer.current.close();
    }}>{sidebar}</dialog>
    <dialog className="confirm" ref={deleteDialog} aria-labelledby="delete-title" onClose={() => setDeleting(null)}>
      <h2 id="delete-title">Delete chat?</h2>
      <p>Delete “{deleting?.title}” and all its messages and files? This can’t be undone.</p>
      <div><button onClick={() => deleteDialog.current.close()}>Cancel</button>
        <button className="primary" onClick={deleteChat}>Delete</button></div>
    </dialog>
    <dialog className="confirm" ref={confirm} onClose={() => setPending(null)} aria-labelledby="replace">
      <h2 id="replace">Replace document?</h2>
      <p>Replace {doc?.name} with {pending?.name}? Changing files clears messages in this chat only.</p>
      <div><button onClick={() => confirm.current.close()}>Cancel</button>
      <button className="primary" onClick={() => { confirm.current.close(); submitFile(pending); }}>Replace</button></div>
    </dialog>
    <main>
      <header>
        <button className="icon mobile" aria-label="Open menu" onClick={() => drawer.current.showModal()}><Menu /></button>
        <span className="badge" title={doc?.name}>{doc ? <FileText size={15}/> : doc === null && <i/>}
          <span>{busy === "loading" ? "Connecting…" : doc === undefined ? "Disconnected" : doc ? "Chatting with: " + doc.name : "General chat"}</span>
        </span>
        <button className="icon theme" title={themeLabel} aria-label={themeLabel} onClick={() => {
          localStorage.setItem("docmind-theme", dark ? "light" : "dark");
          setDark(!dark);
        }}>{dark ? <Sun/> : <Moon/>}</button>
      </header>
      {doc === undefined ? <section className="connection">
        {busy ? <p role="status">Connecting to DocMind…</p> : <>
          <h1>Can’t open your chat</h1>
          <p role="alert">{error}</p>
          <button className="primary" onClick={load}>Retry</button>
        </>}
      </section> : <Conversation {...{ messages, busy: locked, doc, send }} />}
      <footer>
        {busy === "upload" && <div className="status" role="status">
          {progress === 100 ? "Indexing document…" : "Uploading " + progress + "%"}
          <progress value={progress} max="100" aria-label="Upload progress"/>
        </div>}
        {notice && <div className="status" role="status">{notice}</div>}
        {error && doc !== undefined && <div className="status error" role="alert">{error}
          <button className="icon" aria-label="Dismiss" onClick={() => setError("")}><X/></button></div>}
        <Composer {...{ draft, setDraft, busy: locked, input, send, browse, doc }}/>
      </footer>
    </main>
  </div>;
}
