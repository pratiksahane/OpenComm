import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Copy,
  Check,
  GitBranch,
  Zap,
  Mail,
  Send,
  Terminal,
  Lock,
  Server,
  Activity,
  Sparkles,
  Download,
} from "lucide-react";
import { API_URL } from "./api";
import { isAuthUser, type AuthUser } from "./auth";
import "./AuthPage.css";

type AuthPageProps = {
  onAuthenticated: (user: AuthUser) => void;
  initialError?: string;
};

type FeatureTab = "workflows" | "email" | "telegram" | "otp" | "webhooks";

const CODE_EXAMPLES: Record<FeatureTab, { title: string; lang: string; code: string; desc: string }> = {
  workflows: {
    title: "Graph-Based Visual Workflow Engine",
    lang: "typescript",
    desc: "Design communication flows visually with drag-and-drop triggers, conditions, delays, and multi-channel notification nodes.",
    code: `// Trigger a visual workflow execution programmatically
const response = await fetch("https://api.opencomm.dev/v1/workflows/wf_checkout/execute", {
  method: "POST",
  headers: {
    "Authorization": "Bearer oc_live_994b29f7...",
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    triggerData: {
      order_id: "ORD-9481",
      customer_email: "alex@example.com",
      chat_id: "94810294",
      amount: 149.99
    }
  })
});

const { executionId, status } = await response.json();
console.log(\`Workflow running: \${executionId} (\${status})\`);`,
  },
  email: {
    title: "Multi-Provider Email (Resend HTTPS & SMTP)",
    lang: "typescript",
    desc: "Works seamlessly on Render & Vercel free tiers using Resend HTTPS API, with automatic fallback to custom SMTP servers.",
    code: `// Send transactional email with dynamic templating
const res = await opencomm.messages.send({
  channel: "email",
  recipient: "sarah@acme.corp",
  message: "Your OpenComm API key has been generated successfully.",
  provider: "resend" // or "smtp"
});

console.log(\`Email delivered via \${res.provider}: \${res.messageId}\`);`,
  },
  telegram: {
    title: "Instant Telegram Bot Notifications",
    lang: "typescript",
    desc: "Dispatch sub-100ms transactional alerts and interactive notifications to Telegram channels and private chat IDs.",
    code: `// Dispatch instant alert to DevOps or customer channel
await opencomm.messages.send({
  channel: "telegram",
  recipient: "@devops_alerts_channel",
  message: "🚨 [PRODUCTION] Database CPU load spike: 89% on replica-01"
});`,
  },
  otp: {
    title: "Cryptographic OTP Generation & Verification",
    lang: "typescript",
    desc: "Generate time-limited one-time passwords with scrypt hashing, automatic rate limiting, and brute-force protection.",
    code: `// 1. Generate & send OTP over Email or Telegram
const { id } = await opencomm.otp.send({
  recipient: "user@domain.com",
  channel: "email"
});

// 2. Cryptographically verify the OTP code submitted by user
const isValid = await opencomm.otp.verify({
  recipient: "user@domain.com",
  code: "849201"
});`,
  },
  webhooks: {
    title: "High-Throughput Signed Webhook Bus",
    lang: "typescript",
    desc: "Broadcast custom events with HMAC SHA-256 signatures, automatic retry policies, and delivery status logs.",
    code: `// Publish custom events to all registered webhook endpoints
await opencomm.events.publish({
  event: "invoice.paid",
  data: {
    invoiceId: "INV-2026-04",
    amountPaid: 2500,
    currency: "USD",
    paidAt: new Date().toISOString()
  }
});`,
  },
};

export default function AuthPage({
  onAuthenticated,
  initialError = "",
}: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState<FeatureTab>("workflows");
  const [copied, setCopied] = useState(false);

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const scrollToAuth = () => {
    const el = document.getElementById("auth-form-card");
    if (el) {
      el.scrollIntoView({ behavior: "smooth" });
    }
  };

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

  const currentSnippet = CODE_EXAMPLES[activeTab];

  return (
    <div className="as-landing-page">
      {/* Top Navigation Bar */}
      <header className="as-nav-header">
        <div className="as-nav-container">
          <div className="as-nav-brand">
            <span className="as-brand-icon">
              <Zap size={18} />
            </span>
            <span className="as-brand-name">OpenComm Studio</span>
            <span className="as-brand-badge">v2.4 LTS</span>
          </div>

          <nav className="as-nav-links">
            <a href="#features">Features</a>
            <a href="#showcase">API & Workflows</a>
            <a href="#architecture">Architecture</a>
            <a href="#auth-form-card" onClick={scrollToAuth}>Docs</a>
          </nav>

          <div className="as-nav-actions">
            <button className="as-btn-nav-outline" onClick={() => { changeMode("login"); scrollToAuth(); }}>
              Sign In
            </button>
            <button className="as-btn-nav-primary" onClick={() => { changeMode("register"); scrollToAuth(); }}>
              Get Started Free
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="as-hero-section">
        <div className="as-hero-container">
          <div className="as-hero-badge">
            <Sparkles size={14} className="as-sparkle-icon" />
            <span>Introducing Visual Workflows & Graph Execution Engine</span>
          </div>

          <h1 className="as-hero-title">
            The Unified Communication <br />
            <span className="as-text-gradient">Platform for Modern Teams</span>
          </h1>

          <p className="as-hero-subtitle">
            Orchestrate multi-channel messaging pipelines visually with drag-and-drop nodes.
            Dispatch emails via Resend HTTPS or SMTP, trigger Telegram bot notifications,
            verify OTPs, and stream signed webhooks — all from a single robust API.
          </p>

          <div className="as-hero-cta-group">
            <button className="as-btn-hero-download" onClick={scrollToAuth}>
              <Download size={18} />
              <span>Launch Studio Console</span>
            </button>

            <div className="as-quick-install-pill">
              <Terminal size={14} />
              <code>npm i @opencomm/client</code>
              <button
                className="as-copy-btn"
                onClick={() => copyCode("npm i @opencomm/client")}
                title="Copy command"
              >
                {copied ? <Check size={14} color="#3ddc84" /> : <Copy size={14} />}
              </button>
            </div>
          </div>

          <div className="as-compatibility-ribbon">
            <span>Free Tier Compatible</span>
            <span className="as-ribbon-dot">•</span>
            <span>Resend HTTPS & SMTP</span>
            <span className="as-ribbon-dot">•</span>
            <span>Telegram Bot API</span>
            <span className="as-ribbon-dot">•</span>
            <span>PostgreSQL & Supabase</span>
            <span className="as-ribbon-dot">•</span>
            <span>AES-256 Encrypted</span>
          </div>
        </div>
      </section>

      {/* Interactive Product & API Showcase */}
      <section id="showcase" className="as-showcase-section">
        <div className="as-section-container">
          <div className="as-section-header">
            <span className="as-section-tag">API & WORKFLOW SUITE</span>
            <h2>Explore OpenComm Capabilities</h2>
            <p>Every tool and channel you need to manage communication workflows at scale.</p>
          </div>

          {/* Tab Selector */}
          <div className="as-tabs-bar">
            <button
              className={`as-tab-btn ${activeTab === "workflows" ? "active" : ""}`}
              onClick={() => setActiveTab("workflows")}
            >
              <GitBranch size={16} /> Visual Workflows
            </button>
            <button
              className={`as-tab-btn ${activeTab === "email" ? "active" : ""}`}
              onClick={() => setActiveTab("email")}
            >
              <Mail size={16} /> Email API
            </button>
            <button
              className={`as-tab-btn ${activeTab === "telegram" ? "active" : ""}`}
              onClick={() => setActiveTab("telegram")}
            >
              <Send size={16} /> Telegram Bots
            </button>
            <button
              className={`as-tab-btn ${activeTab === "otp" ? "active" : ""}`}
              onClick={() => setActiveTab("otp")}
            >
              <ShieldCheck size={16} /> OTP & Auth
            </button>
            <button
              className={`as-tab-btn ${activeTab === "webhooks" ? "active" : ""}`}
              onClick={() => setActiveTab("webhooks")}
            >
              <Activity size={16} /> Webhooks
            </button>
          </div>

          {/* Tab Content Display */}
          <div className="as-code-preview-card">
            <div className="as-preview-info">
              <h3>{currentSnippet.title}</h3>
              <p>{currentSnippet.desc}</p>

              <div className="as-feature-highlights">
                <div className="as-highlight-item">
                  <CheckCircle2 size={16} color="#3ddc84" />
                  <span>Sub-millisecond graph traversal and step status tracking</span>
                </div>
                <div className="as-highlight-item">
                  <CheckCircle2 size={16} color="#3ddc84" />
                  <span>Automatic credential encryption via AES-256</span>
                </div>
                <div className="as-highlight-item">
                  <CheckCircle2 size={16} color="#3ddc84" />
                  <span>Audit logging and real-time delivery confirmations</span>
                </div>
              </div>

              <button className="as-btn-tab-action" onClick={scrollToAuth}>
                Try in Studio <ArrowRight size={15} />
              </button>
            </div>

            <div className="as-terminal-window">
              <div className="as-terminal-header">
                <div className="as-terminal-dots">
                  <span className="dot dot-red"></span>
                  <span className="dot dot-yellow"></span>
                  <span className="dot dot-green"></span>
                </div>
                <span className="as-terminal-title">{activeTab}.ts — OpenComm SDK</span>
                <button
                  className="as-terminal-copy"
                  onClick={() => copyCode(currentSnippet.code)}
                  title="Copy snippet"
                >
                  {copied ? <Check size={14} color="#3ddc84" /> : <Copy size={14} />}
                </button>
              </div>
              <pre className="as-terminal-body">
                <code>{currentSnippet.code}</code>
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section id="features" className="as-features-section">
        <div className="as-section-container">
          <div className="as-section-header">
            <span className="as-section-tag">ENGINE ARCHITECTURE</span>
            <h2>Designed for Reliability & Developer Velocity</h2>
          </div>

          <div className="as-features-grid">
            <div className="as-feature-card">
              <div className="as-card-icon-box blue">
                <GitBranch size={22} />
              </div>
              <h3>Visual Graph Engine</h3>
              <p>
                Drag and drop nodes on a React Flow canvas to map user journeys.
                Add condition branches, delays, and multi-channel actions with zero boilerplate.
              </p>
            </div>

            <div className="as-feature-card">
              <div className="as-card-icon-box green">
                <Mail size={22} />
              </div>
              <h3>Render & Vercel Immune</h3>
              <p>
                Bypass free-tier cloud SMTP port restrictions with built-in Resend HTTPS delivery,
                or connect your own custom SMTP servers with automated TLS.
              </p>
            </div>

            <div className="as-feature-card">
              <div className="as-card-icon-box purple">
                <Lock size={22} />
              </div>
              <h3>Zero-Leak Encryption</h3>
              <p>
                All provider credentials, bot tokens, and SMTP passwords are encrypted using
                AES-256-GCM before saving to PostgreSQL.
              </p>
            </div>

            <div className="as-feature-card">
              <div className="as-card-icon-box amber">
                <Server size={22} />
              </div>
              <h3>Serverless & Postgres Ready</h3>
              <p>
                Engineered with Fastify and Prisma client connection pooling, ready to scale on
                Supabase, Render, Fly.io, or Vercel Functions.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Sign In & Register Card Section */}
      <section id="auth-form-card" className="as-auth-section">
        <div className="as-section-container as-auth-layout">
          <div className="as-auth-pitch">
            <h2>Ready to transform your messaging architecture?</h2>
            <p>
              Log in to your workspace or create a new developer account.
              Enjoy free multi-channel delivery, visual workflow editing, and full audit logs.
            </p>

            <div className="as-pitch-badges">
              <div className="as-pitch-badge-item">
                <CheckCircle2 size={18} color="#3ddc84" />
                <span>Instant access to visual graph builder</span>
              </div>
              <div className="as-pitch-badge-item">
                <CheckCircle2 size={18} color="#3ddc84" />
                <span>Free Supabase PostgreSQL backend integration</span>
              </div>
              <div className="as-pitch-badge-item">
                <CheckCircle2 size={18} color="#3ddc84" />
                <span>Encrypted API keys and sandbox simulator</span>
              </div>
            </div>
          </div>

          <div className="as-auth-card-wrapper">
            <div className="as-auth-card">
              {/* Mode Toggle Tabs */}
              <div className="as-auth-mode-tabs">
                <button
                  type="button"
                  className={`as-auth-mode-btn ${mode === "login" ? "active" : ""}`}
                  onClick={() => changeMode("login")}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  className={`as-auth-mode-btn ${mode === "register" ? "active" : ""}`}
                  onClick={() => changeMode("register")}
                >
                  Create Account
                </button>
              </div>

              <div className="as-card-header">
                <h3>{mode === "login" ? "Welcome back" : "Create Developer Account"}</h3>
                <p>
                  {mode === "login"
                    ? "Enter your credentials to access your OpenComm console."
                    : "Get started with full access to OpenComm APIs and Workflows."}
                </p>
              </div>

              {(error || initialError) && (
                <div className="as-auth-error-alert" role="alert">
                  {error || `Session check failed: ${initialError}`}
                </div>
              )}

              <form className="as-auth-form" onSubmit={submit}>
                <div className="as-input-group">
                  <label htmlFor="auth-email">Developer Email</label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    placeholder="dev@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <div className="as-input-group">
                  <label htmlFor="auth-password">Password</label>
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    placeholder={mode === "register" ? "At least 8 characters" : "Your password"}
                    minLength={mode === "register" ? 8 : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>

                <button className="as-btn-submit" type="submit" disabled={submitting}>
                  {submitting ? (
                    <span>Authenticating...</span>
                  ) : (
                    <>
                      <span>{mode === "login" ? "Sign In to Studio" : "Create Account"}</span>
                      <ArrowRight size={16} />
                    </>
                  )}
                </button>
              </form>

              <div className="as-auth-footer-note">
                <ShieldCheck size={14} color="#3ddc84" />
                <span>Secure session protected with httpOnly cryptographic cookies.</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="as-footer">
        <div className="as-footer-container">
          <div className="as-footer-left">
            <span className="as-footer-brand">OpenComm Studio</span>
            <p>Unified Communication Platform & Visual Workflow Automation.</p>
          </div>
          <div className="as-footer-right">
            <span>© 2026 OpenComm Engine. All rights reserved.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
