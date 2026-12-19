// Login aur signup ke fields, validation aur submit ka state sambhalo.
import { useState } from "react";
import { request } from "../services/api";

// Form ke har galat field ke liye alag message do.
function validate({ name, email, password }, signup) {
  const errors = {};
  if (signup && (!name.trim() || name.trim().length > 80))
    errors.name = "Enter your name (up to 80 characters).";
  if (email.trim().length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.trim()))
    errors.email = "Enter a valid email address.";
  if (Array.from(password).length < 8) errors.password = "Use at least 8 characters.";
  else if (new TextEncoder().encode(password).length > 72)
    errors.password = "Password must fit within 72 bytes.";
  return errors;
}

// Form mode aur success callback se values aur handlers do.
export function useLogin(signup, onSuccess) {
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
      onSuccess(
        await request(signup ? "/auth/signup" : "/auth/login", "POST", body, {
          signal: AbortSignal.timeout(90000),
        }),
      );
    } catch (error) {
      setErrors({ form: error.message });
    } finally {
      setPending(false);
    }
  }
  return { values, errors, pending, change, submit };
}
