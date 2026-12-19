// Admin ke delete, block aur password reset actions confirm karo.
import Panel from "./Panel";
import { useChange } from "../../hooks/useChange";

// Record badalne ka asar samjhao. Reset ke liye optional password lo.
function Warning({ action, row }) {
  if (action === "delete")
    return (
      <p>
        This permanently removes {row.id ? "the account and all its chats" : "this chat"}, including documents
        and messages. This cannot be undone.
      </p>
    );
  if (action === "reset-password")
    return (
      <>
        <p>Existing sessions will expire. Leave blank to generate a password.</p>
        <label className="auth-field">
          Temporary password
          <span className="auth-input">
            <input name="password" type="password" autoComplete="new-password" minLength={8} />
          </span>
        </label>
      </>
    );
  return (
    <p>
      {action === "block" ? "This account will lose access immediately." : "This account will regain access."}
    </p>
  );
}

// Confirm hone tak kuch mat badlo. Generated password sirf is dialog mein rakho.
export default function Change({ action, row, close, done }) {
  const { busy, error, temporary, label, submit } = useChange({ action, row, done });
  const remove = action === "delete";
  return (
    <Panel title={label} busy={busy} close={temporary ? () => done("Password reset") : close}>
      {temporary ? (
        <>
          <p>Save this temporary password now. It will only appear once.</p>
          <code>{temporary}</code>
          <button className="primary" onClick={() => done("Password reset")}>
            Done
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <b>{row.email ?? row.title}</b>
          <Warning action={action} row={row} />
          {error && (
            <div className="auth-error" role="alert">
              {error}
            </div>
          )}
          <div className="ops-actions">
            <button type="button" disabled={busy} onClick={close}>
              Cancel
            </button>
            <button className={remove ? "ops-danger" : "primary"} disabled={busy}>
              {busy ? "Saving…" : label}
            </button>
          </div>
        </form>
      )}
    </Panel>
  );
}
