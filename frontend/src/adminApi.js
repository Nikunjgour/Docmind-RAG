import { useEffect, useState } from "react";

const origin = import.meta.env.VITE_API_URL?.replace(/\/+$/, "");
const key = "docmind-admin-token";

// Sirf is tab ka admin session hatao. User ka token alag hai.
export function signOut() {
  sessionStorage.removeItem(key);
  location.replace("/admin/login");
}

// Expiry sirf UI timer ke liye padho. Signature aur role API verify karegi.
export function expiry() {
  try {
    const payload = sessionStorage.getItem(key).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(payload));
    return claims.role === "admin" && Number.isFinite(claims.exp) ? claims.exp * 1000 : 0;
  } catch {
    return 0;
  }
}

// Admin requests ke saath sirf admin bearer bhejo. Login failure form par hi dikhao.
export async function adminRequest(path, method = "GET", body, signal) {
  if (!origin) throw new Error("Set VITE_API_URL and rebuild the frontend.");
  const login = path === "/auth/login";
  const token = sessionStorage.getItem(key);
  const response = await fetch(origin + "/admin" + path, {
    method, signal: signal ?? AbortSignal.timeout(90000), body: JSON.stringify(body),
    headers: {
      ...(!login && { Authorization: "Bearer " + token }),
      ...(body && { "Content-Type": "application/json" }),
    },
  });
  if (!login && [401, 403].includes(response.status) && token === sessionStorage.getItem(key)) signOut();
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || "Could not load admin data. Try again.");
  if (login) {
    sessionStorage.setItem(key, data.token);
    location.replace("/admin");
  }
  return data;
}

// Page ya search badalne par purani request roko. Purana data naye naam ke neeche mat dikhao.
export function useAdminData(path, revision = 0) {
  const [state, setState] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(90000)]);
    adminRequest(path, "GET", undefined, signal).then(data => {
      if (!controller.signal.aborted) setState({ path, revision, data });
    }).catch(error => {
      if (!controller.signal.aborted) setState({ path, revision, error: error.message });
    });
    return () => controller.abort();
  }, [path, revision]);
  return state.path === path && state.revision === revision ? state : {};
}
