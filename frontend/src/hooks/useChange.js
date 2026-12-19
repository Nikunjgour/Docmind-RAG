// Admin confirmation ka submit aur temporary password sambhalo.
import { useState } from "react";
import { changeRecord } from "../services/api";

// Action se confirmation ka title aur success message do.
function labels(action, user) {
  if (action === "reset-password") return ["Reset password", "Password reset"];
  if (action === "delete") {
    if (user) return ["Delete user", "User deleted"];
    return ["Delete chat", "Chat deleted"];
  }
  if (action === "block") return ["Block user", "Access updated"];
  return ["Unblock user", "Access updated"];
}

// Submit par request bhejo aur generated password ko sirf dialog mein rakho.
export function useChange({ action, row, done }) {
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [temporary, reveal] = useState("");
  const [label, success] = labels(action, row.id);
  // Selected record aur action se API path banao, double submit roko.
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const value = new FormData(event.currentTarget).get("password");
    wait(true);
    fail("");
    try {
      const result = await changeRecord(row, action, value);
      if (result.temporaryPassword) reveal(result.temporaryPassword);
      else done(success);
    } catch (err) {
      fail(err.message);
    } finally {
      wait(false);
    }
  }
  return { busy, error, temporary, label, submit };
}
