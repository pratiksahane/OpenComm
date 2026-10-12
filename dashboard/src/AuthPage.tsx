import { useState, type FormEvent } from "react";
import { ArrowRight, LoaderCircle, ShieldCheck } from "lucide-react";
import { isAuthUser, type AuthUser } from "./auth";
import "./AuthPage.css";

type AuthPageProps = {
  onAuthenticated: (user: AuthUser) => void;
  initialError?: string;
};

const API_URL = "http://localhost:3000";

export default function AuthPage({
  onAuthenticated,
  initialError = "",
}: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/v1/auth/${mode}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || `Unable to ${mode}`);
      }

      if (!isAuthUser(data.user)) {
        throw new Error("Unexpected response from the authentication service");
      }

      onAuthenticated(data.user);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : `Unable to ${mode}`
      );
    } finally {
      setSubmitting(false);
    }
  };

  const changeMode = (nextMode: "login" | "register") => {
    setMode(nextMode);
    setError("");
  };

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-brand">
          <span className="auth-brand-mark">O</span>
          <span>OpenComm</span>
        </div>

        <div className="auth-heading">
          <span className="auth-icon">
            <ShieldCheck size={21} />
          </span>
          <p className="auth-eyebrow">YOUR COMMUNICATION WORKSPACE</p>
          <h1 id="auth-title">
            {mode === "login" ? "Welcome back" : "Create your account"}
          </h1>
          <p className="auth-description">
            {mode === "login"
              ? "Sign in to continue to your OpenComm dashboard."
              : "Create an account to get started with OpenComm."}
          </p>
        </div>

        {(error || initialError) && (
          <div className="auth-error" role="alert">
            {error || `Session check failed: ${initialError}`}
          </div>
        )}

        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="auth-email">Email address</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            placeholder="At least 8 characters"
            minLength={mode === "register" ? 8 : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />

          <button className="auth-submit" type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <LoaderCircle className="auth-button-spinner" size={17} />
                {mode === "login" ? "Signing in…" : "Creating account…"}
              </>
            ) : (
              <>
                {mode === "login" ? "Sign in" : "Create account"}
                <ArrowRight size={17} />
              </>
            )}
          </button>
        </form>

        <p className="auth-switch">
          {mode === "login" ? "New to OpenComm?" : "Already have an account?"}{" "}
          <button
            type="button"
            onClick={() => changeMode(mode === "login" ? "register" : "login")}
          >
            {mode === "login" ? "Create an account" : "Sign in"}
          </button>
        </p>

        <p className="auth-security">
          <ShieldCheck size={14} />
          Your session is protected with a secure, httpOnly cookie.
        </p>
      </section>
    </main>
  );
}
