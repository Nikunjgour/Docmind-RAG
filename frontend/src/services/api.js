// User aur admin ki saari HTTP requests, upload progress aur session errors yahaan sambhalo.
import { readEvents } from "./stream";

const API = import.meta.env.VITE_API_URL?.replace(/\/+$/, "");
const offline = "Cannot reach DocMind. Check that the backend is running.";
export const tokenKey = "docmind-token";

// Sirf isi request ka session expire karo. Purani request naye login ko logout nahi karegi.
function checkSession(status, token) {
  if (status === 401 && token && localStorage.getItem(tokenKey) === token) {
    localStorage.removeItem(tokenKey);
    window.dispatchEvent(new Event("docmind-expired"));
  }
}

// HTTP status aur JSON ko UI ke liye ek error mein badlo.
function apiError(status, data, fallback) {
  const error = new Error(data?.error || fallback);
  error.status = status;
  return error;
}

// Path aur request data se JSON lo. Login aur signup par token bhejne ki zaroorat nahi.
export async function request(path, method = "GET", body, { signal, revision, onEvent } = {}) {
  if (!API) throw new Error("Set VITE_API_URL in frontend/.env and restart Vite.");
  const token = ["/auth/login", "/auth/signup"].includes(path) ? null : localStorage.getItem(tokenKey);
  // Login aur signup ke alawa user ka token bhejo.
  const response = await fetch(API + path, {
    method,
    signal,
    headers: {
      ...(onEvent && { Accept: "text/event-stream" }),
      ...(token && { Authorization: "Bearer " + token }),
      ...(body && { "Content-Type": "application/json" }),
      ...(revision && { "X-Document-Revision": revision }),
    },
    body: JSON.stringify(body),
  }).catch(() => {
    if (signal?.reason?.name === "TimeoutError")
      throw new Error("DocMind took too long to respond. Please retry.");
    throw new TypeError(offline);
  });
  checkSession(response.status, token);
  return readResponse(response, onEvent);
}

// JSON aur stream ke liye alag reader chuno.
async function readResponse(response, onEvent) {
  // Chat ka SSE body incrementally padho. Validation errors aur baaki routes JSON hi hain.
  if (response.ok && onEvent) {
    try {
      return await readEvents(response.body, onEvent);
    } catch (error) {
      if (error instanceof TypeError || error instanceof SyntaxError)
        throw new Error("Connection lost. Check the chat before sending again.");
      throw error;
    }
  }
  const data = await response.json().catch(() => {
    throw new Error("Unexpected response from DocMind.");
  });
  if (!response.ok) throw apiError(response.status, data, "Request failed. Try again.");
  return data;
}

// Atlas se connection banne se pehle Vite khul sakta hai. Sirf startup ke GET ko retry karo.
export async function loadInitial(path) {
  for (const delay of [0, 500, 1000, 2000, 3000]) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    // Render ke pehle request ko cold start ke liye zyada samay do.
    const signal = AbortSignal.timeout(90000);
    try {
      return await request(path, "GET", undefined, { signal });
    } catch (err) {
      if (signal.aborted) throw new Error("DocMind took too long to connect.");
      if (!(err instanceof TypeError)) throw err;
    }
  }
  throw new Error(offline);
}

// Active account ki chat summaries laao.
export const loadChats = () => loadInitial("/chats");

// Token aur file revision ke saath upload karo. Progress aur updated chat UI ko do.
export function upload(chatId, file, progress, revision) {
  const token = localStorage.getItem(tokenKey);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", API + "/chats/" + chatId + "/upload");
    if (token) xhr.setRequestHeader("Authorization", "Bearer " + token);
    xhr.setRequestHeader("X-Document-Revision", revision);
    // File transfer ka percent UI ko bhejo.
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(Math.floor((e.loaded / e.total) * 100));
    };
    xhr.responseType = "json";
    // Upload ke beech session expire hua toh login screen dikhao.
    xhr.onload = () => {
      checkSession(xhr.status, token);
      if (xhr.status === 200 && xhr.response?.chat) resolve(xhr.response);
      else reject(apiError(xhr.status, xhr.response, "Could not upload this file."));
    };
    xhr.onerror = () => reject(new Error(offline));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

const adminTokenKey = "docmind-admin-token";

// Sirf is tab ka admin session hatao. User ka token alag hai.
export function signOut() {
  sessionStorage.removeItem(adminTokenKey);
  location.replace("/admin/login");
}

// Expiry sirf UI timer ke liye padho. Signature aur role API verify karegi.
export function expiry() {
  try {
    const payload = sessionStorage.getItem(adminTokenKey).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(payload));
    return claims.role === "admin" && Number.isFinite(claims.exp) ? claims.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

// Admin requests ke saath sirf admin bearer bhejo. Login failure form par hi dikhao.
export async function adminRequest(path, method = "GET", body, signal) {
  if (!API) throw new Error("Set VITE_API_URL and rebuild the frontend.");
  const login = path === "/auth/login";
  const token = sessionStorage.getItem(adminTokenKey);
  const response = await fetch(API + "/admin" + path, {
    method,
    signal: signal ?? AbortSignal.timeout(90000),
    body: JSON.stringify(body),
    headers: {
      ...(!login && { Authorization: "Bearer " + token }),
      ...(body && { "Content-Type": "application/json" }),
    },
  });
  if (!login && [401, 403].includes(response.status) && token === sessionStorage.getItem(adminTokenKey))
    signOut();
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "Could not load admin data. Try again.");
  if (login) {
    sessionStorage.setItem(adminTokenKey, data.token);
    location.replace("/admin");
  }
  return data;
}

// Record aur action ke hisaab se admin API ko sahi method aur body bhejo.
export function changeRecord(row, action, password) {
  const base = row.id ? "/users/" + row.id : "/chats/" + row.chatId;
  if (action === "delete") return adminRequest(base, "DELETE");
  const path = base + "/" + action;
  if (action === "reset-password") {
    const body = password ? { password } : {};
    return adminRequest(path, "POST", body);
  }
  return adminRequest(path, "PATCH");
}
