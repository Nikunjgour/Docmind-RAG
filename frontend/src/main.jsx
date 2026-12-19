import { createRoot } from "react-dom/client";
import { AuthProvider } from "./Auth";
import App from "./App.jsx";
import { lazy, Suspense } from "react";

// Admin ke routes par hi alag bundle aur session kholo.
const Admin = lazy(() => import("./Admin"));
const adminRoute = /^\/admin(?:\/login)?\/?$/.test(location.pathname);
createRoot(document.getElementById("root")).render(adminRoute
  ? <Suspense fallback={<p role="status">Opening DocMind…</p>}><Admin /></Suspense>
  : <AuthProvider><App /></AuthProvider>);
