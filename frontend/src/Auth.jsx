import { createContext, useContext, useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, Moon, Sun } from "lucide-react";
import { loadInitial, request, tokenKey } from "./api";
import { Mark } from "./Sidebar";
import { Illustration } from "./Welcome";
import "./Auth.css";

const AuthContext = createContext(null);
const system = window.matchMedia("(prefers-color-scheme: dark)");

// Login wale user aur logout action ko chat screen tak pahunchao.
export const useAuth = () => useContext(AuthContext);

// Form ke har galat field ke liye alag message do.
function validate({ name, email, password }, signup) {
  const errors = {};
  if (signup && (!name.trim() || name.trim().length > 80)) errors.name = "Enter your name (up to 80 characters).";
  if (email.trim().length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim()))
    errors.email = "Enter a valid email address.";
  if (Array.from(password).length < 8) errors.password = "Use at least 8 characters.";
  else if (new TextEncoder().encode(password).length > 72) errors.password = "Password must fit within 72 bytes.";
  return errors;
}

// Server ko uthne mein waqt lage toh do second baad status dikhao.
function WakeNotice({ active }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) {
      setSlow(false);
      return;
    }
    const timer = setTimeout(() => setSlow(true), 2000);
    return () => clearTimeout(timer);
  }, [active]);
  return active && slow ? <p role="status">Server is waking up, please wait...</p> : null;
}

// Login aur signup ka form ek jaisa hai. Signup ke liye naam bhi lo.
function AuthPage({ signup, onSuccess, expired, themeButton }) {
  const [visible, setVisible] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState({});
  const [values, setValues] = useState({ name: "", email: "", password: "" });

  // Input badalne par sirf us field ka purana error hatao.
  function change(event) {
    const { name, value } = event.target;
    setValues({ ...values, [name]: value });
    setErrors({ ...errors, [name]: "", form: "" });
  }

  // Form check karke account banao ya login karo. Password ko storage mein mat daalo.
  async function submit(event) {
    event.preventDefault();
    if (pending) return;
    const invalid = validate(values, signup);
    setErrors(invalid);
    if (Object.keys(invalid).length) return;
    setPending(true);
    try {
      const body = signup ? values : { email: values.email, password: values.password };
      onSuccess(await request(signup ? "/auth/signup" : "/auth/login", "POST", body,
        { signal: AbortSignal.timeout(90000) }));
    } catch (error) {
      setErrors({ form: error.message });
    } finally {
      setPending(false);
    }
  }

  // Label, input aur uska error ID se jodo taaki screen reader bhi padh sake.
  function field(name, label, type, autoComplete, placeholder) {
    return <div className="auth-field">
      <label htmlFor={name}>{label}</label>
      <div className="auth-input">
        <input id={name} name={name} type={type} autoComplete={autoComplete} placeholder={placeholder}
          value={values[name]} onChange={change} disabled={pending} required
          aria-invalid={!!errors[name]} aria-describedby={errors[name] ? name + "-error" : undefined}/>
        {name === "password" && <button type="button" className="icon" aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible(!visible)}>{visible ? <EyeOff/> : <Eye/>}</button>}
      </div>
      {errors[name] && <small id={name + "-error"} role="alert">{errors[name]}</small>}
    </div>;
  }

  return <div className="auth-page">
    <section className="auth-brand">
      <div className="brand"><Mark/>DocMind</div>
      <div className="auth-story">
        <Illustration/>
        <h2>Ask your documents.<br/>See the source.</h2>
        <p>Upload a PDF, ask a question and jump back to the passages behind each answer.</p>
      </div>
    </section>
    <div className="auth-main">
      {themeButton}
      <form className="auth-form" onSubmit={submit} noValidate>
        <h1>{signup ? "Create your account" : "Welcome back"}</h1>
        <p>{signup ? "Save your chats and documents in one place." : "Log in to pick up where you left off."}</p>
        {signup && field("name", "Name", "text", "name", "Your full name")}
        {field("email", "Email", "email", "email", "you@example.com")}
        {field("password", "Password", visible ? "text" : "password", signup ? "new-password" : "current-password",
          signup ? "At least 8 characters" : "Enter your password")}
        {(errors.form || expired) && <div className="auth-error" role="alert">{errors.form || "Session expired. Please log in again."}</div>}
        <button className="primary" disabled={pending}>
          {pending ? "Please wait…" : signup ? "Create account" : "Log in"}<ArrowRight size={18}/>
        </button>
        <WakeNotice active={pending}/>
        <p className="auth-link">{signup ? "Already have an account?" : "New to DocMind?"}{" "}
          <a href={signup ? "/login" : "/signup"}>{signup ? "Log in" : "Sign up"}</a></p>
      </form>
    </div>
  </div>;
}

// Token ki expiry se sirf UI timer banao. Server har request par signature check karta hai.
function expiry(token) {
  try {
    const data = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(data)).exp * 1000;
  } catch {
    return 0;
  }
}

// Reload par profile verify hone ke baad hi protected workspace kholo.
export function AuthProvider({ children }) {
  const [dark, setDark] = useState(() => (localStorage.getItem("docmind-theme") || (system.matches ? "dark" : "light")) === "dark");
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

  // Doosre tab mein account badle toh purane session ka UI bhi reset karo.
  useEffect(() => {
    const onExpired = () => logout(true);
    const onStorage = event => {
      if (event.key === tokenKey || event.key === null) location.reload();
    };
    const sync = () => {
      if (!localStorage.getItem("docmind-theme")) setDark(system.matches);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("docmind-expired", onExpired);
    system.addEventListener("change", sync);
    restore();
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("docmind-expired", onExpired);
      system.removeEventListener("change", sync);
    };
  }, []);

  // Tab khula rahe toh bhi saat din baad login screen par laut aao.
  useEffect(() => {
    if (!user) return;
    const delay = expiry(localStorage.getItem(tokenKey)) - Date.now();
    const timer = setTimeout(() => logout(true), Math.max(0, delay));
    return () => clearTimeout(timer);
  }, [user]);

  // Login aur chat dono mein wahi theme rakho.
  function toggleTheme() {
    localStorage.setItem("docmind-theme", dark ? "light" : "dark");
    setDark(!dark);
  }
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  const themeButton = <button type="button" className="icon theme" title={label} aria-label={label}
    onClick={toggleTheme}>{dark ? <Sun/> : <Moon/>}</button>;

  return <AuthContext.Provider value={{ user, logout, themeButton }}>
    <div className="app" data-theme={dark ? "dark" : "light"}>
      {checking ? <section className="connection">
        {failure ? <><p role="alert">{failure}</p><button className="primary" onClick={restore}>Retry</button></>
          : <><p role="status">Opening DocMind…</p><WakeNotice active/></>}
      </section> : user ? children :
        <AuthPage signup={location.pathname === "/signup"} onSuccess={enter} expired={expired} themeButton={themeButton}/>}
    </div>
  </AuthContext.Provider>;
}
