const API = import.meta.env.VITE_API_URL || "http://localhost:4000";
const offline = "Cannot reach DocMind. Check that the backend is running.";
const key = "docmind-session";
export const sessionId = localStorage.getItem(key) || crypto.randomUUID();
localStorage.setItem(key, sessionId);

function apiError(status, data, fallback) {
  const error = new Error(data?.error || fallback);
  if (status === 412) error.currentDocument = data.document;
  return error;
}

export async function request(path, method = "GET", body, { signal, revision } = {}) {
  const response = await fetch(API + path, {
    method, signal,
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(revision && { "X-Document-Revision": revision }),
    },
    body: JSON.stringify(body),
  }).catch(() => { throw new TypeError(offline); });
  const data = await response.json().catch(() => { throw new Error("Unexpected response from DocMind."); });
  if (!response.ok) throw apiError(response.status, data, "Request failed. Try again.");
  return data;
}

// Vite can accept connections before Express finishes connecting to Atlas.
// Only retry the read-only startup request.
export async function loadDocument() {
  for (const delay of [0, 500, 1000, 2000, 3000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const signal = AbortSignal.timeout(8000);
    try {
      return await request("/document", "GET", undefined, { signal });
    } catch (err) {
      if (signal.aborted) throw new Error("DocMind took too long to connect.");
      if (!(err instanceof TypeError)) throw err;
    }
  }
  throw new Error(offline);
}

export function upload(file, progress, revision) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", API + "/upload");
    xhr.setRequestHeader("X-Document-Revision", revision);
    xhr.responseType = "json";
    xhr.upload.onprogress = e => {
      if (e.lengthComputable) progress(Math.floor(e.loaded / e.total * 100));
    };
    xhr.onload = () => {
      if (xhr.status === 200 && xhr.response?.file) resolve(xhr.response);
      else reject(apiError(xhr.status, xhr.response, "Could not upload this file."));
    };
    xhr.onerror = () => reject(new Error(offline));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}
