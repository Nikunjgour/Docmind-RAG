// Browser path dekh kar admin ya normal user ka React app kholo.
import { createRoot } from "react-dom/client";
import { AuthProvider } from "./context/AuthContext";
import ChatPage from "./pages/ChatPage";
import { lazy, Suspense } from "react";

// Admin ke routes par hi alag bundle aur session kholo.
const Admin = lazy(() => import("./pages/AdminPage"));
const adminRoute = /^\/admin(?:\/login)?\/?$/.test(location.pathname);
createRoot(document.getElementById("root")).render(
  adminRoute ? (
    <Suspense fallback={<p role="status">Opening DocMind…</p>}>
      <Admin />
    </Suspense>
  ) : (
    <AuthProvider>
      <ChatPage />
    </AuthProvider>
  ),
);
