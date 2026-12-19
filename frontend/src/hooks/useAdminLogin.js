// Admin sign-in ke liye form state aur request sambhalo.
import { useState } from "react";
import { adminRequest } from "../services/api";

// Email aur password form se bhejo. Failure par dobara submit karne do.
export function useAdminLogin() {
  const [visible, show] = useState(false);
  const [pending, wait] = useState(false);
  const [error, fail] = useState("");

  // Credentials ko component state ya local storage mein mat rakho.
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    wait(true);
    fail("");
    try {
      await adminRequest("/auth/login", "POST", Object.fromEntries(form));
    } catch (err) {
      fail(err.message);
      wait(false);
    }
  }
  return { visible, show, pending, error, submit };
}
