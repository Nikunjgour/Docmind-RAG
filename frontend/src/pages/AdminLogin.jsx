// Operator ko normal login se alag sign-in form dikhao.
import { ShieldCheck, Eye, EyeOff, ArrowRight } from "lucide-react";
import { Mark } from "../components/Sidebar";
import { useAdminLogin } from "../hooks/useAdminLogin";

// Login handlers ko admin form aur visibility button se jodo.
export default function AdminLogin({ theme }) {
  const { visible, show, pending, error, submit } = useAdminLogin();
  return (
    <div className="ops-login">
      <div className="brand">
        <Mark />
        DocMind
      </div>
      {theme}
      <form className="auth-form" onSubmit={submit}>
        <span className="ops-symbol">
          <ShieldCheck />
        </span>
        <h1>Admin sign in</h1>
        <p>Restricted access • DocMind administration</p>
        <label className="auth-field">
          Admin email
          <span className="auth-input">
            <input name="email" type="email" autoComplete="username" required />
          </span>
        </label>
        <PasswordField {...{ visible, show }} />

        {error && (
          <div className="auth-error" role="alert">
            {error}
          </div>
        )}
        <button disabled={pending} className="primary">
          {pending ? "Signing in…" : "Sign in"}
          <ArrowRight />
        </button>
      </form>
    </div>
  );
}

// Password ko type ya dekhne ke liye field dikhao.
function PasswordField({ visible, show }) {
  return (
    <div className="auth-field">
      <label htmlFor="ops-password">Password</label>
      <div className="auth-input">
        <input
          id="ops-password"
          name="password"
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          required
        />
        <button
          type="button"
          className="icon"
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => show(!visible)}
        >
          {visible ? <EyeOff /> : <Eye />}
        </button>
      </div>
    </div>
  );
}
