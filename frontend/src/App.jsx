import { useState } from "react";
import "./App.css";

const API = "http://localhost:4000";

export default function App() {
  const [file, setFile] = useState(null);
  const [uploadMsg, setUploadMsg] = useState("");
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  async function handleUpload() {
    const formData = new FormData();
    formData.append("file", file);
    setUploadMsg("Upload ho raha hai...");
    try {
      const res = await fetch(`${API}/upload`, { method: "POST", body: formData });
      const data = await res.json();
      setUploadMsg(res.ok ? `${data.chunksSaved} chunks save ho gaye` : data.error);
    } catch {
      setUploadMsg("Backend se connect nahi hua");
    }
  }

  async function handleAsk() {
    setLoading(true);
    setResult(null);
    try {
      const res = await fetch(`${API}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      setResult(res.ok ? data : { answer: data.error, sources: [] });
    } catch {
      setResult({ answer: "Backend se connect nahi hua", sources: [] });
    }
    setLoading(false);
  }

  return (
    <div className="container">
      <h1>Mini RAG</h1>
      <div className="card">
        <h2>1. Document upload karo</h2>
        <input type="file" accept=".pdf,.txt" onChange={(e) => setFile(e.target.files[0])} />
        <button onClick={handleUpload} disabled={!file}>Upload</button>
        <p className="msg">{uploadMsg}</p>
      </div>
      <div className="card">
        <h2>2. Sawal pucho</h2>
        <input type="text" placeholder="Jaise: refund kitne din me milta hai?"
          value={question} onChange={(e) => setQuestion(e.target.value)} />
        <button onClick={handleAsk} disabled={!question || loading}>
          {loading ? "Soch raha hu..." : "Pucho"}
        </button>
      </div>
      {result && (
        <div className="card">
          <h2>Jawab</h2>
          <p className="answer">{result.answer}</p>
          {result.sources.map((s, i) => (
            <div className="source" key={i}>
              <span className="score">Score {s.score}</span> | {s.source}
              <div>{s.content}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
