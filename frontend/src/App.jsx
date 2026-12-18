import { useEffect, useRef, useState } from "react";
import { Menu, Moon, Sun, X, FileText } from "lucide-react";
import { loadDocument, request, sessionId, upload } from "./api";
import Sidebar from "./Sidebar";
import { Conversation, Composer } from "./Chat";
import "@fontsource-variable/inter/index.css";
import "./App.css";

const system = window.matchMedia("(prefers-color-scheme: dark)");

export default function App() {
  const [dark, setDark] = useState(() => (localStorage.getItem("docmind-theme") || (system.matches ? "dark" : "light")) === "dark");
  const [doc, setDoc] = useState();
  const revision = doc?.revision ?? "general";
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState("loading");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState(0);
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
      if (err.currentDocument !== undefined) {
        setDoc(err.currentDocument);
        setMessages([]);
      }
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  function load() {
    run("loading", async () => setDoc(await loadDocument()));
  }

  function clear() {
    setMessages([]);
    setDraft("");
    requestAnimationFrame(() => input.current?.focus());
  }

  function reset(remove) {
    drawer.current.close();
    run("reset", async () => {
      await request(remove ? "/document" : "/chat/" + sessionId, "DELETE", undefined, { revision });
      if (remove) setDoc(null);
      clear();
      setNotice(remove ? "Document removed" : "New chat started");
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
      const info = await upload(file, setProgress, revision);
      setDoc(info);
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
        const reply = await request("/chat", "POST", { sessionId, message }, { revision });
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
  const sidebar = <Sidebar {...{ doc, busy: locked, reset, choose, browse }} close={() => drawer.current.close()} />;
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
    <dialog className="confirm" ref={confirm} onClose={() => setPending(null)} aria-labelledby="replace">
      <h2 id="replace">Replace document?</h2>
      <p>Replace {doc?.file} with {pending?.name}? Changing files clears the conversation.</p>
      <div><button onClick={() => confirm.current.close()}>Cancel</button>
      <button className="primary" onClick={() => { confirm.current.close(); submitFile(pending); }}>Replace</button></div>
    </dialog>
    <main>
      <header>
        <button className="icon mobile" aria-label="Open menu" onClick={() => drawer.current.showModal()}><Menu /></button>
        <span className="badge" title={doc?.file}>{doc ? <FileText size={15}/> : doc === null && <i/>}
          <span>{busy === "loading" ? "Connecting…" : doc === undefined ? "Disconnected" : doc ? "Chatting with: " + doc.file : "General chat"}</span>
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
