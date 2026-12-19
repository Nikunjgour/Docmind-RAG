// Saved login, expiry timer aur doosre tabs ke logout ko sambhalo.
import { useState, useEffect } from "react";
import { loadInitial, tokenKey } from "../services/api";

// Token ki expiry se sirf UI timer banao. Server har request par signature check karta hai.
function expiry(token) {
  try {
    const data = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(data)).exp * 1000;
  } catch {
    return 0;
  }
}

// Session badalne par browser ke events aur expiry timer lagao.
function useSessionEvents(user, logout, restore) {
  // Doosre tab mein account badle toh purane session ka UI bhi reset karo.
  useEffect(() => {
    // Unauthorized response par expired message dikhao.
    const onExpired = () => logout(true);
    // Dusre tab mein token badla toh current account dobara check karo.
    const onStorage = (event) => {
      if (event.key === tokenKey || event.key === null) location.reload();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("docmind-expired", onExpired);
    restore();
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("docmind-expired", onExpired);
    };
  }, []);

  // Tab khula rahe toh bhi saat din baad login screen par laut aao.
  useEffect(() => {
    if (!user) return;
    const delay = expiry(localStorage.getItem(tokenKey)) - Date.now();
    const timer = setTimeout(() => logout(true), Math.max(0, delay));
    return () => clearTimeout(timer);
  }, [user]);
}

// Profile restore, login aur logout ke liye ek jagah state rakho.
export function useSession() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(() => !!localStorage.getItem(tokenKey));
  const [failure, setFailure] = useState("");
  const [expired, setExpired] = useState(false);

  // Logout ke baad pura chat component hatao, taaki doosra user purana data na dekhe.
  function logout(expiredSession = false) {
    localStorage.removeItem(tokenKey);
    window.history.replaceState(null, "", "/login");
    setExpired(expiredSession);
    setChecking(false);
    setFailure("");
    setUser(null);
  }

  // Verified token aur profile se account kholo.
  function enter({ token, user }) {
    localStorage.setItem(tokenKey, token);
    window.history.replaceState(null, "", "/");
    setUser(user);
    setChecking(false);
    setExpired(false);
  }
  const restore = useRestoreSession({ enter, logout, user, setChecking, setFailure });
  return { user, checking, failure, expired, logout, enter, restore };
}

// Profile dobara laane ka function do aur tab ke events jodo.
function useRestoreSession({ enter, logout, user, setChecking, setFailure }) {
  // Network fail ho toh saved token bacha kar retry ka option do.
  async function restore() {
    const token = localStorage.getItem(tokenKey);
    if (!token) {
      if (location.pathname !== "/signup") logout();
      return;
    }
    setChecking(true);
    setFailure("");
    try {
      const { user } = await loadInitial("/auth/me");
      if (token === localStorage.getItem(tokenKey)) enter({ token, user });
    } catch (error) {
      if (error.status !== 401) setFailure(error.message);
    }
  }
  useSessionEvents(user, logout, restore);
  return restore;
}
