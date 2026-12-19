// Verified account, logout aur theme ko chat page tak pahunchao.
import { createContext, useContext } from "react";
import { Moon, Sun } from "lucide-react";
import { useSession } from "../hooks/useSession";
import { useTheme } from "../hooks/useTheme";
import AuthPage from "../pages/AuthPage";
import WakeNotice from "../components/WakeNotice";
import "../styles/Auth.css";

const AuthContext = createContext(null);

// Login wale user aur logout action ko chat screen tak pahunchao.
export const useAuth = () => useContext(AuthContext);

// Pehle session check dikhao. Phir account ho toh chat, warna login form kholo.
function ProtectedPage({ session, themeButton, children }) {
  const { checking, failure, restore, user, enter, expired } = session;
  if (checking) {
    return (
      <section className="connection">
        {failure ? (
          <>
            <p role="alert">{failure}</p>
            <button className="primary" onClick={restore}>
              Retry
            </button>
          </>
        ) : (
          <>
            <p role="status">Opening DocMind…</p>
            <WakeNotice active />
          </>
        )}
      </section>
    );
  }
  if (user) return children;
  return (
    <AuthPage
      signup={location.pathname === "/signup"}
      onSuccess={enter}
      expired={expired}
      themeButton={themeButton}
    />
  );
}

// Reload par profile verify hone ke baad hi protected workspace kholo.
export function AuthProvider({ children }) {
  const session = useSession();
  const { user, logout } = session;
  const { dark, toggleTheme } = useTheme();
  const label = dark ? "Switch to light mode" : "Switch to dark mode";
  const themeButton = (
    <button type="button" className="icon theme" title={label} aria-label={label} onClick={toggleTheme}>
      {dark ? <Sun /> : <Moon />}
    </button>
  );

  return (
    <AuthContext.Provider value={{ user, logout, themeButton }}>
      <div className="app" data-theme={dark ? "dark" : "light"}>
        <ProtectedPage session={session} themeButton={themeButton}>
          {children}
        </ProtectedPage>
      </div>
    </AuthContext.Provider>
  );
}
