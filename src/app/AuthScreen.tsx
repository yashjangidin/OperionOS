import { ArrowRight } from "lucide-react";
import { type FormEvent, useState } from "react";
import { resetPassword } from "../services/firebaseAuth";
import { PasswordField, useSubmit } from "./ui";
import { field } from "./utils";

export function AuthScreen({
  error,
  busy,
  onSignup,
  onLogin,
}: {
  error: string;
  busy: boolean;
  onSignup: (form: FormData) => void;
  onLogin: (form: FormData) => void;
}) {
  const [mode, setMode] = useState<"signup" | "signin" | "reset">("signup");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    (mode === "signup" ? onSignup : onLogin)(new FormData(event.currentTarget));
  };
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <div className="brand-lockup">
          <div>
            <p className="eyebrow">Operion OS</p>
            <h1>Run your agency from one place</h1>
          </div>
        </div>
        <p className="auth-copy">Create an employer workspace, invite your team, and manage work by project.</p>
        <div className="mode-switch compact">
          <button className={mode === "signup" ? "active" : ""} type="button" onClick={() => setMode("signup")}>
            Employer signup
          </button>
          <button className={mode === "signup" ? "" : "active"} type="button" onClick={() => setMode("signin")}>
            Sign in
          </button>
        </div>
        {mode === "reset" ? (
          <ResetForm />
        ) : (
        <form className="stack" key={mode} onSubmit={submit}>
          {mode === "signup" && (
            <>
              <input name="companyName" placeholder="Company name" maxLength={120} required />
              <input name="employerName" placeholder="Your name" maxLength={100} required />
            </>
          )}
          <input name="email" type="email" autoComplete="email" placeholder={mode === "signup" ? "Employer email" : "Email"} aria-label="Email" required />
          <PasswordField name="password" placeholder="Password" autoComplete={mode === "signup" ? "new-password" : "current-password"} />
          <button className="primary-button" type="submit" disabled={busy}>
            {mode === "signup" ? "Create employer account" : "Sign in"}
            <ArrowRight size={16} />
          </button>
        </form>
        )}
        {mode === "signin" && (
          <button className="link-button" type="button" onClick={() => setMode("reset")}>
            Forgot password?
          </button>
        )}
        {error && mode !== "reset" && (
          <div className="banner error" role="alert">
            {error}
          </div>
        )}
        <p className="auth-note">Employees join through an employer invitation.</p>
      </section>
    </main>
  );
}

function ResetForm() {
  const [sent, setSent] = useState(false);
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    await resetPassword(field(form, "email"));
    setSent(true);
  }, "Could not send the email.");
  if (sent) return <div className="banner success">If this email has an account, a link to set a new password is on its way.</div>;
  return (
    <form className="stack" onSubmit={onSubmit}>
      <input name="email" type="email" autoComplete="email" placeholder="Email" aria-label="Email" required />
      {error}
      <button className="primary-button" type="submit" disabled={busy}>
        Send password link
      </button>
    </form>
  );
}
