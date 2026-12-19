// Welcome illustration aur mode ke starter sawaal dikhao.
import {
  ArrowUpRight,
  Lightbulb,
  PenLine,
  Compass,
  ListChecks,
  BookOpen,
  MessagesSquare,
} from "lucide-react";

// Mode ke hisaab se alag example sawaal rakho.
const general = [
  [Lightbulb, "Explain a topic", "How do solar panels work?"],
  [PenLine, "Help me write", "Draft a friendly thank-you email."],
  [Compass, "Plan something", "Plan a weekend trip to Jaipur."],
];
const document = [
  [BookOpen, "Summarize", "What is this document about?"],
  [ListChecks, "Key points", "What are the main takeaways?"],
  [MessagesSquare, "Study guide", "What questions can I use to review this document?"],
];

// Welcome aur auth page ke liye document ki drawing dikhao.
export function Illustration() {
  return (
    <svg className="illustration" viewBox="0 0 174 118" fill="none" aria-hidden="true">
      <ellipse cx="87" cy="107" rx="40" ry="4" fill="currentColor" opacity=".09" />
      <g stroke="#282427" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <g transform="rotate(-9 86 56)">
          <path d="M60 24h46l16 18v47q0 7-7 7H60q-7 0-7-7V31q0-7 7-7Z" fill="#ff784e" />
          <path d="M55 18h46l16 18v47q0 7-7 7H55q-7 0-7-7V25q0-7 7-7Z" fill="#fffaf1" />
          <path d="M101 18v13q0 5 5 5h11" fill="#ffcfad" />
          <path d="M69 49v5m26-5v5" strokeWidth="5" />
          <path d="M74 62q8 11 16 0" />
          <path d="M61 60h5m32 0h5" stroke="#ff946e" strokeWidth="4" />
        </g>
        <path d="M132 10q1 15 15 16-14 1-15 16-2-15-15-16 13-1 15-16Z" fill="#ff794d" strokeWidth="2.5" />
        <path d="M31 64q1 10 10 11-9 1-10 11-1-10-10-11 9-1 10-11Z" fill="#ffc661" strokeWidth="2.5" />
        <path d="m26 34 8 5m-15 6 10 2m110 14 9-5m-8 14 11 1" stroke="currentColor" />
      </g>
    </svg>
  );
}

// Active file ke hisaab se greeting aur example buttons do.
export default function Welcome({ doc, send, busy }) {
  return (
    <section className="welcome">
      <Illustration />
      <h1>{doc ? "Let’s explore your document" : "What’s on your mind?"}</h1>
      <p>
        {doc
          ? "Ask a question and check the sources in each answer."
          : "Ask me anything, or upload a document to chat with it."}
      </p>
      <div className="examples">
        {(doc ? document : general).map(([Icon, title, query]) => (
          <button key={title} disabled={!!busy} onClick={() => send(query)}>
            <span className="tile">
              <Icon size={18} />
            </span>
            <ArrowUpRight size={16} />
            <strong>{title}</strong>
            <span>{query}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
