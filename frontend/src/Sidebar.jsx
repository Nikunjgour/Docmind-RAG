import { useState } from "react";
import { Plus, UploadCloud, FileText, X, CircleHelp, ChevronDown, Trash2 } from "lucide-react";

export function Mark() {
  return <svg className="mark" viewBox="0 0 36 36" aria-hidden="true">
    <rect width="36" height="36" rx="11" fill="currentColor"/>
    <g fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 11v13l9 3 9-3V11M18 27V14M9 11l9 3 9-3"/>
      <path d="m14 8 4 1.5L22 8"/>
    </g>
  </svg>;
}

export default function Sidebar({ doc, busy, reset, browse, choose, close }) {
  const [over, setOver] = useState(false);
  return <aside>
    <div className="brand"><Mark/>DocMind<button className="icon mobile" aria-label="Close menu" onClick={close}><X/></button></div>
    <button className="primary new" disabled={!!busy} onClick={() => reset(false)}><Plus/>New chat</button>
    <h2>Document</h2>
    {doc && <div className="file">
      <FileText/><div><strong title={doc.file}>{doc.file}</strong>
        <small>{doc.pageCount} {doc.pageCount === 1 ? "page" : "pages"}</small></div>
      <button className="icon" aria-label="Remove document" title="Remove document" disabled={!!busy} onClick={() => reset(true)}><Trash2 size={17}/></button>
    </div>}
    <button className={"drop" + (over ? " over" : "")} disabled={!!busy} onClick={browse}
      onDragOver={e => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]); }}>
      <UploadCloud size={25}/>
      <strong>{doc ? "Replace document" : "Upload document"}</strong>
      <span>Drop a file or <b>browse</b></span>
      <small>PDF or TXT · Up to 10 MB</small>
    </button>
    <details className="help">
      <summary><CircleHelp size={18}/>How it works<ChevronDown size={16}/></summary>
      <p>Ask anything in general chat. Upload a file to get answers from its text. Remove it to return to general chat.</p>
      <p>New chat clears your conversation and keeps your file. Changing files clears chat history.</p>
    </details>
  </aside>;
}
