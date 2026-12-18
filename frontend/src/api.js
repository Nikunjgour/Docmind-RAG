const API = import.meta.env.VITE_API_URL || "http://localhost:4000";
const offline = "Cannot reach DocMind. Check that the backend is running.";
const key = "docmind-session";
export const sessionId = localStorage.getItem(key) || crypto.randomUUID();
localStorage.setItem(key, sessionId);

export async function request(path, method = "GET", body) {
  const response = await fetch(API + path, {
    method,
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  }).catch(() => { throw new Error(offline); });
  const data = await response.json().catch(() => { throw new Error("Unexpected response from DocMind."); });
  if (!response.ok) throw new Error(data?.error || "Request failed. Try again.");
  return data;
}

export function upload(file, progress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", API + "/upload");
    xhr.responseType = "json";
    xhr.upload.onprogress = e => {
      if (e.lengthComputable) progress(Math.floor(e.loaded / e.total * 100));
    };
    xhr.onload = () => {
      if (xhr.status === 200 && xhr.response?.file) resolve(xhr.response);
      else reject(new Error(xhr.response?.error || "Could not upload this file."));
    };
    xhr.onerror = () => reject(new Error(offline));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}
