// Conversation, sources aur message composer ke components.
import { useLayoutEffect, useRef } from "react";
import Markdown from "react-markdown";
import { ArrowUp, Square, ChevronDown, Paperclip, BookOpen } from "lucide-react";
import { Mark } from "./Sidebar";
import Welcome from "./Welcome";

// Tool ke naam ko chhote chip label mein badlo.
const labels = {
  get_weather: "Weather · Open-Meteo",
  search_document: "Searched document",
  read_pages: "Read pages",
  get_document_overview: "Checked overview",
};

// Live aur saved reply mein Markdown, tool chips aur citations dikhao.
function Response({ reply }) {
  return (
    <article className="response">
      <Mark />
      <div className="bubble">
        {/* Text aane tak status dikhao. Har naye chunk ke saath Markdown update karo. */}
        {reply.answer ? (
          <div className={reply.streaming ? "typing" : undefined}>
            <Markdown skipHtml components={{ img: () => null }}>
              {reply.answer}
            </Markdown>
          </div>
        ) : (
          <span className="thinking" role="status">
            Thinking…
          </span>
        )}
        <div className="tools">
          {[...new Set(reply.toolsUsed)].map((tool) => (
            <span key={tool}>{labels[tool] || tool}</span>
          ))}
        </div>
        {reply.sources?.length > 0 && <Sources {...{ reply }} />}
      </div>
    </article>
  );
}

// Messages ki list ko order mein dikhao aur naya text aane par scroll karo.
export function Conversation({ messages, busy, doc, send }) {
  const scroll = useRef(null);
  // Nayi reply par latest message tak scroll karo.
  useLayoutEffect(() => {
    const node = scroll.current;
    node.scrollTop = node.scrollHeight;
  }, [messages, busy]);
  return (
    <div className="scroll" ref={scroll}>
      {messages.length ? (
        <div className="thread" role="log" aria-label="Conversation">
          {messages.map((item, i) =>
            item.message ? (
              <div className="question" key={i}>
                {item.message}
              </div>
            ) : (
              <Response reply={item} key={i} />
            ),
          )}
        </div>
      ) : (
        <Welcome {...{ doc, busy, send }} />
      )}
    </div>
  );
}

// Draft ka size adjust karo. Reply aate waqt Send ki jagah Stop dikhao.
export function Composer({ input, draft, setDraft, doc, busy, send, stop, browse }) {
  // Draft ki height ke hisaab se textarea badhao.
  useLayoutEffect(() => {
    input.current.style.height = "auto";
    input.current.style.height = input.current.scrollHeight + "px";
  }, [draft, input]);
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <button
          type="button"
          className="icon"
          title="Upload document"
          aria-label="Attach document"
          disabled={!!busy}
          onClick={browse}
        >
          <Paperclip />
        </button>
        <MessageInput {...{ input, draft, setDraft, busy, doc, send }} />

        <SendControl {...{ busy, stop, draft }} />
      </form>
      <small>DocMind can make mistakes. Check important information.</small>
    </>
  );
}

// Passages ko page aur score ke saath dikhao.
function Sources({ reply }) {
  return (
    <details className="sources">
      <summary>
        <BookOpen size={16} />
        Sources ({reply.sources.length})<ChevronDown size={16} />
      </summary>
      {reply.sources.map(({ page, score, content }, i) => (
        <section key={i}>
          <strong>
            Page {page} · Score {score.toFixed(3)}
          </strong>
          <p>{content}</p>
        </section>
      ))}
    </details>
  );
}

// Draft ko input mein rakho aur Enter par message bhejo.
function MessageInput({ input, draft, setDraft, busy, doc, send }) {
  return (
    <textarea
      aria-label="Message"
      maxLength={4000}
      rows="1"
      ref={input}
      value={draft}
      disabled={!!busy}
      placeholder={doc ? "Ask about your document…" : "Message DocMind…"}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
          e.preventDefault();
          send(draft);
        }
      }}
    />
  );
}

// Reply ke dauraan Stop button dikhao, warna Send.
function SendControl({ busy, stop, draft }) {
  return busy === "chat" ? (
    <button
      key="stop"
      type="button"
      className="primary send"
      aria-label="Stop generating"
      title="Stop generating"
      onClick={stop}
    >
      <Square size={16} fill="currentColor" />
    </button>
  ) : (
    <button key="send" className="primary send" aria-label="Send message" disabled={!!busy || !draft.trim()}>
      <ArrowUp size={21} />
    </button>
  );
}
