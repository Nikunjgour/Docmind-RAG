import { useEffect, useRef, useState } from "react";
import { Menu, X, FileText } from "lucide-react";
import { loadChats, request, upload } from "./api";
import { useAuth } from "./Auth";
import Sidebar from "./Sidebar";
import { Conversation, Composer } from "./Chat";
import "@fontsource-variable/inter/index.css";
import "./App.css";

// Verified user ke liye chats, active chat aur drafts alag rakho.
export default function App() {
  const { user, logout, themeButton } = useAuth();
  const activeKey = "docmind-active-chat:" + user.id;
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
  const generation = useRef(null);

  // Logout ya screen band hone par chalti hui request cancel karo.
  useEffect(() => () => generation.current?.abort(), []);

  // Stop button se sirf isi reply ka network connection band karo.
  function stop() {
    generation.current?.abort();
  }

  // Pehli baar account ki list aur last active chat kholo.
  useEffect(() => {
    load();
  }, []);
  // Success message thodi der baad hatao.
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(id);
  }, [notice]);

  // Action chalate waqt controls lock karo aur errors UI ko do.
  async function run(action, task) {
    setBusy(action);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (err) {
      // Doosre tab mein chat badle toh fresh list se screen milao.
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

  // Updated summary ko list mein isi chat ki jagah rakho.
  function updateChat(updated) {
    setChats(list => list.map(item => item.chatId === updated.chatId ? updated : item));
  }

  // List aur ID se conversation kholo, purane chat ka draft bachao.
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

  // Account ki saved ID se history restore karo.
  function load() {
    run("loading", async () => openChat(await loadChats(), localStorage.getItem(activeKey)));
  }

  // Chuni hui ID se chat badlo aur mobile menu band karo.
  function switchChat(id) {
    drawer.current.close();
    run("switch", () => openChat(chats, id));
  }

  // Nayi chat banao aur uske khaali messages dikhao.
  function newChat() {
    drawer.current.close();
    run("new", async () => {
      const created = await request("/chats", "POST");
      await openChat([...chats, created], created.chatId);
    });
  }

  // Chuni hui chat ka naam confirmation mein dikhao.
  function askDelete(chat) {
    drawer.current.close();
    setDeleting(chat);
    deleteDialog.current.showModal();
  }

  // Confirmation milne par chat hatao aur bachi hui chat kholo.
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

  // File badalne par active chat ka draft aur messages hatao.
  function clear() {
    setMessages([]);
    setDraft("");
    drafts.current.delete(activeId);
    requestAnimationFrame(() => input.current?.focus());
  }

  // Current revision match ho toh file hata kar general mode dikhao.
  function removeDocument() {
    drawer.current.close();
    run("remove", async () => {
      updateChat(await request("/chats/" + activeId + "/document", "DELETE", undefined, { revision }));
      clear();
      setNotice("Document removed");
    });
  }

  // Selected file ka size aur type check karo, replacement par poochho.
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

  // File upload karo aur nayi summary dikhao.
  function submitFile(file) {
    setProgress(0);
    run("upload", async () => {
      const info = await upload(activeId, file, setProgress, revision);
      updateChat(info.chat);
      if (!info.skipped) clear();
      setNotice(info.skipped ? "This file is already loaded." : "Document ready to chat");
    });
  }

  // Message bhejo, reply dikhao aur failure par draft lautao.
  function send(value) {
    const message = value.trim();
    if (!message || busy || doc === undefined) return;
    setDraft("");
    const controller = new AbortController();
    generation.current = controller;
    const turn = [...messages, { message }];
    let reply = { answer: "", sources: [], toolsUsed: [], streaming: true };
    setMessages([...turn, reply]);

    // Tool chip, live Markdown aur sources ko usi reply mein update karo.
    function onEvent(event, data) {
      if (controller.signal.aborted) return;
      if (event === "tool") reply = { ...reply, toolsUsed: [...reply.toolsUsed, data.name] };
      if (event === "token") reply = { ...reply, answer: reply.answer + data.text };
      if (event === "sources") reply = { ...reply, sources: data.sources };
      setMessages([...turn, reply]);
    }

    // Done par title aur answer finalize karo. Adhura reply session mein nahi rehta.
    run("chat", async () => {
      try {
        const { chat, ...metadata } = await request("/chats/" + activeId + "/chat", "POST", { message },
          { revision, signal: controller.signal, onEvent });
        updateChat(chat);
        setMessages([...turn, { ...reply, answer: reply.answer.trim(), ...metadata, streaming: false }]);
      } catch (err) {
        setMessages(messages);
        setDraft(value);
        if (controller.signal.aborted) {
          setNotice("Generation stopped. Your question is back in the composer.");
          return;
        }
        throw err;
      } finally {
        generation.current = null;
        requestAnimationFrame(() => input.current?.focus());
      }
    });
  }

  // File picker kholo aur busy hone par controls lock rakho.
  const browse = () => picker.current.click();
  const locked = busy || (doc === undefined ? "offline" : "");
  const sidebar = <Sidebar {...{ user, logout, chats, activeId, newChat, switchChat, askDelete, doc, busy: locked,
    removeDocument, choose, browse }} close={() => drawer.current.close()} />;
  return <>
    <input ref={picker} type="file" hidden accept=".pdf,.txt" onChange={e => {
      choose(e.target.files);
      e.target.value = "";
    }} />
    <div className="rail">{sidebar}</div>
    <dialog className="drawer" aria-label="Chat menu" ref={drawer} onClick={e => {
      if (e.target === drawer.current) drawer.current.close();
    }}>{sidebar}</dialog>
    {/* Delete aur file replacement ke alag confirmation dialogs hain. */}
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
        {themeButton}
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
        <Composer {...{ draft, setDraft, busy: locked, input, send, stop, browse, doc }}/>
      </footer>
    </main>
  </>;
}
