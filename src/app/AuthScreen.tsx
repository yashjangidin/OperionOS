import { ArrowRight, CheckCircle2, MessageCircle, Users } from "lucide-react";
import { type FormEvent, useState } from "react";
import { resetPassword } from "../services/firebaseAuth";
import { Logo, PasswordField, Squiggle, useSubmit } from "./ui";
import { field } from "./utils";

const TITLES = { signin: "Sign in", signup: "Create your company", reset: "Set a new password" };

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
  const [mode, setMode] = useState<keyof typeof TITLES>("signin");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    (mode === "signup" ? onSignup : onLogin)(new FormData(event.currentTarget));
  };
  return (
    <main className="auth-split">
      <section className="auth-story">
        <div className="auth-brand">
          <Logo size={44} />
          <span>OperionOS</span>
        </div>
        <div>
          <h1>Clients, projects and team in one place</h1>
          <Squiggle />
          <ul>
            <li>
              <Users size={18} /> Give out work and see who is on it
            </li>
            <li>
              <CheckCircle2 size={18} /> Approve it before the client sees it
            </li>
            <li>
              <MessageCircle size={18} /> Send clients their update on WhatsApp
            </li>
          </ul>
        </div>
      </section>
      <section className="auth-form">
        <h2>{TITLES[mode]}</h2>
        {mode === "reset" ? (
          <ResetForm />
        ) : (
          <form className="stack" key={mode} onSubmit={submit}>
            {mode === "signup" && (
              <>
                <label>
                  Company name
                  <input name="companyName" autoComplete="organization" maxLength={120} required />
                </label>
                <label>
                  Your name
                  <input name="employerName" autoComplete="name" maxLength={100} required />
                </label>
              </>
            )}
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <div className="field-block">
              <span>Password</span>
              <PasswordField name="password" placeholder="Password" autoComplete={mode === "signup" ? "new-password" : "current-password"} />
            </div>
            {error && (
              <div className="banner error" role="alert">
                {error}
              </div>
            )}
            <button className="primary-button" type="submit" disabled={busy}>
              {mode === "signup" ? "Create company" : "Sign in"}
              <ArrowRight size={16} />
            </button>
          </form>
        )}
        <div className="auth-links">
          {mode === "signin" ? (
            <>
              <button className="link-button" type="button" onClick={() => setMode("reset")}>
                Forgot password?
              </button>
              <button className="link-button" type="button" onClick={() => setMode("signup")}>
                Create a company
              </button>
            </>
          ) : (
            <button className="link-button" type="button" onClick={() => setMode("signin")}>
              Back to sign in
            </button>
          )}
        </div>
        <p className="muted">Team members: your employer gives you the email and first password.</p>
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
  if (sent) return <div className="banner success">If this email has an account, a link to set a new password is on its way. Check Spam too.</div>;
  return (
    <form className="stack" onSubmit={onSubmit}>
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      {error}
      <button className="primary-button" type="submit" disabled={busy}>
        Send password link
      </button>
    </form>
  );
}
