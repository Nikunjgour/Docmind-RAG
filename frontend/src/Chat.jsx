import { useLayoutEffect, useRef } from "react";
import Markdown from "react-markdown";
import { ArrowUp, ChevronDown, Paperclip, BookOpen } from "lucide-react";
import { Mark } from "./Sidebar";
import Welcome from "./Welcome";

const labels = { get_weather: "Weather · Open-Meteo", search_document: "Searched document", read_pages: "Read pages", get_document_overview: "Checked overview" };

function Response({ reply }) {
  return <article className="response">
    <Mark/>
    {!reply ? <span className="thinking" role="status">Thinking…</span> :
      <div className="bubble">
        <Markdown skipHtml components={{ img: () => null }}>{reply.answer}</Markdown>
        <div className="tools">{[...new Set(reply.toolsUsed)].map(tool => <span key={tool}>{labels[tool] || tool}</span>)}</div>
        {reply.sources?.length > 0 && <details className="sources">
          <summary><BookOpen size={16}/>Sources ({reply.sources.length})<ChevronDown size={16}/></summary>
          {reply.sources.map(({ page, score, content }, i) => <section key={i}>
            <strong>Page {page} · Score {score.toFixed(3)}</strong>
            <p>{content}</p>
          </section>)}
        </details>}
      </div>}
  </article>;
}

export function Conversation({ messages, busy, doc, send }) {
  const scroll = useRef(null);
  useLayoutEffect(() => {
    const node = scroll.current;
    node.scrollTop = node.scrollHeight;
  }, [messages, busy]);
  return <div className="scroll" ref={scroll}>
    {messages.length ? <div className="thread" role="log" aria-label="Conversation">
      {messages.map((item, i) => item.message ? <div className="question" key={i}>{item.message}</div> : <Response reply={item} key={i}/>)}
      {busy === "chat" && <Response/>}
    </div> : <Welcome {...{ doc, busy, send }}/>}
  </div>;
}

export function Composer({ input, draft, setDraft, doc, busy, send, browse }) {
  useLayoutEffect(() => {
    input.current.style.height = "auto";
    input.current.style.height = input.current.scrollHeight + "px";
  }, [draft, input]);
  return <>
    <form onSubmit={e => { e.preventDefault(); send(draft); }}>
      <button type="button" className="icon" title="Upload document" aria-label="Attach document" disabled={!!busy} onClick={browse}><Paperclip/></button>
      <textarea aria-label="Message" maxLength={4000} rows="1" ref={input} value={draft} disabled={!!busy}
        placeholder={doc ? "Ask about your document…" : "Message DocMind…"}
        onChange={e => setDraft(e.target.value)} onKeyDown={e => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send(draft);
          }
        }}/>
      <button className="primary send" aria-label="Send message" disabled={!!busy || !draft.trim()}><ArrowUp size={21}/></button>
    </form>
    <small>DocMind can make mistakes. Check important information.</small>
  </>;
}
