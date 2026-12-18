const API = import.meta.env.VITE_API_URL || "http://localhost:4000";
const offline = "Cannot reach DocMind. Check that the backend is running.";
const key = "docmind-client";
const clientId = localStorage.getItem(key) || crypto.randomUUID();
localStorage.setItem(key, clientId);

function apiError(status, data, fallback) {
  const error = new Error(data?.error || fallback);
  error.status = status;
  return error;
}

export async function request(path, method = "GET", body, { signal, revision } = {}) {
  const response = await fetch(API + path, {
    method, signal,
    headers: {
      "X-Client-Id": clientId,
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
export async function loadChats() {
  for (const delay of [0, 500, 1000, 2000, 3000]) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const signal = AbortSignal.timeout(8000);
    try {
      return await request("/chats", "GET", undefined, { signal });
    } catch (err) {
      if (signal.aborted) throw new Error("DocMind took too long to connect.");
      if (!(err instanceof TypeError)) throw err;
    }
  }
  throw new Error(offline);
}

export function upload(chatId, file, progress, revision) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", API + "/chats/" + chatId + "/upload");
    xhr.setRequestHeader("X-Client-Id", clientId);
    xhr.setRequestHeader("X-Document-Revision", revision);
    xhr.responseType = "json";
    xhr.upload.onprogress = e => {
      if (e.lengthComputable) progress(Math.floor(e.loaded / e.total * 100));
    };
    xhr.onload = () => {
      if (xhr.status === 200 && xhr.response?.chat) resolve(xhr.response);
      else reject(apiError(xhr.status, xhr.response, "Could not upload this file."));
    };
    xhr.onerror = () => reject(new Error(offline));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}
