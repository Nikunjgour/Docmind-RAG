// Admin session ki expiry aur tab change par logout check karo.
import { useEffect } from "react";
import { expiry, signOut } from "../services/api";

// Login page ke bahar sirf valid session ka dashboard render hone do.
export function useAdminSession(login) {
  const deadline = expiry();

  // Token khatam ho ya tab wapas khule toh private page band karo.
  useEffect(() => {
    if (login) return;
    if (deadline <= Date.now()) return signOut();
    const timer = setTimeout(signOut, deadline - Date.now());
    const check = () => {
      if (expiry() <= Date.now()) signOut();
    };
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [login, deadline]);
  return login || deadline > Date.now();
}
