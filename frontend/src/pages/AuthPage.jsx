// Signup aur login ke liye ek hi form aur brand panel dikhao.
import { useState } from "react";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { Mark } from "../components/Sidebar";
import { Illustration } from "../components/Welcome";
import WakeNotice from "../components/WakeNotice";
import { useLogin } from "../hooks/useLogin";

// Label, input aur uska error ID se jodo taaki screen reader bhi padh sake.
function Field({ name, label, type, autoComplete, placeholder, form, visible, setVisible }) {
  const { values, errors, pending, change } = form;
  return (
    <div className="auth-field">
      <label htmlFor={name}>{label}</label>
      <div className="auth-input">
        <input
          id={name}
          name={name}
          type={type}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={values[name]}
          onChange={change}
          disabled={pending}
          required
          aria-invalid={!!errors[name]}
          aria-describedby={errors[name] ? name + "-error" : undefined}
        />
        {name === "password" && (
          <button
            type="button"
            className="icon"
            aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff /> : <Eye />}
          </button>
        )}
      </div>
      {errors[name] && (
        <small id={name + "-error"} role="alert">
          {errors[name]}
        </small>
      )}
    </div>
  );
}

// Form ke mode se naam, email aur password ke inputs banao.
function Fields({ signup, form }) {
  const [visible, setVisible] = useState(false);
  return (
    <>
      {signup && (
        <Field
          name="name"
          label="Name"
          type="text"
          autoComplete="name"
          placeholder="Your full name"
          form={form}
        />
      )}
      <Field
        name="email"
        label="Email"
        type="email"
        autoComplete="email"
        placeholder="you@example.com"
        form={form}
      />
      <Field
        name="password"
        label="Password"
        type={visible ? "text" : "password"}
        autoComplete={signup ? "new-password" : "current-password"}
        placeholder={signup ? "At least 8 characters" : "Enter your password"}
        form={form}
        visible={visible}
        setVisible={setVisible}
      />
    </>
  );
}

// Login aur signup ka form ek jaisa hai. Signup ke liye naam bhi lo.
export default function AuthPage({ signup, onSuccess, expired, themeButton }) {
  const form = useLogin(signup, onSuccess);
  const { pending, errors, submit } = form;
  const label = signup ? "Create account" : "Log in";
  return (
    <div className="auth-page">
      <BrandPanel />

      <div className="auth-main">
        {themeButton}
        <form className="auth-form" onSubmit={submit} noValidate>
          <h1>{signup ? "Create your account" : "Welcome back"}</h1>
          <p>
            {signup ? "Save your chats and documents in one place." : "Log in to pick up where you left off."}
          </p>
          <Fields signup={signup} form={form} />
          {(errors.form || expired) && (
            <div className="auth-error" role="alert">
              {errors.form || "Session expired. Please log in again."}
            </div>
          )}
          <button className="primary" disabled={pending}>
            {pending ? "Please wait…" : label}
            <ArrowRight size={18} />
          </button>
          <WakeNotice active={pending} />
          <p className="auth-link">
            {signup ? "Already have an account?" : "New to DocMind?"}{" "}
            <a href={signup ? "/login" : "/signup"}>{signup ? "Log in" : "Sign up"}</a>
          </p>
        </form>
      </div>
    </div>
  );
}

// Login ke saath document illustration aur intro dikhao.
function BrandPanel() {
  return (
    <section className="auth-brand">
      <div className="brand">
        <Mark />
        DocMind
      </div>
      <div className="auth-story">
        <Illustration />
        <h2>
          Ask your documents.
          <br />
          See the source.
        </h2>
        <p>Upload a PDF, ask a question and jump back to the passages behind each answer.</p>
      </div>
    </section>
  );
}
