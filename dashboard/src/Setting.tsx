import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
} from "lucide-react";
import { apiFetch } from "./api";

type ProviderConfig = {
  channel: "email" | "telegram";
  enabled: boolean;
  emailProvider: "smtp" | "resend";
  senderEmail: string | null;
  senderName: string | null;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpSecure: boolean;
  smtpUsername: string | null;
  hasPassword: boolean;
  hasResendApiKey: boolean;
  hasBotToken: boolean;
};

type EmailForm = {
  enabled: boolean;
  emailProvider: "smtp" | "resend";
  senderEmail: string;
  senderName: string;
  smtpHost: string;
  smtpPort: string;
  smtpSecure: boolean;
  smtpUsername: string;
  smtpPassword: string;
  resendApiKey: string;
};

type TelegramForm = {
  enabled: boolean;
  botToken: string;
};

const initialEmailForm: EmailForm = {
  enabled: false,
  emailProvider: "resend",
  senderEmail: "",
  senderName: "",
  smtpHost: "",
  smtpPort: "587",
  smtpSecure: false,
  smtpUsername: "",
  smtpPassword: "",
  resendApiKey: "",
};

export default function SettingsPage() {
  const [email, setEmail] = useState<EmailForm>(initialEmailForm);
  const [telegram, setTelegram] = useState<TelegramForm>({
    enabled: false,
    botToken: "",
  });
  const [hasEmailPassword, setHasEmailPassword] = useState(false);
  const [hasResendApiKey, setHasResendApiKey] = useState(false);
  const [hasTelegramToken, setHasTelegramToken] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<"email" | "telegram" | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadSettings = async () => {
    setLoading(true);
    setError("");

    try {
      const response = await apiFetch("/v1/settings/providers");
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to load provider settings");
      }

      const configs = data.providers as ProviderConfig[];
      const emailConfig = configs.find((config) => config.channel === "email");
      const telegramConfig = configs.find(
        (config) => config.channel === "telegram"
      );

      setEmail({
        ...initialEmailForm,
        enabled: emailConfig?.enabled ?? false,
        emailProvider: emailConfig?.emailProvider ?? "resend",
        senderEmail: emailConfig?.senderEmail ?? "",
        senderName: emailConfig?.senderName ?? "",
        smtpHost: emailConfig?.smtpHost ?? "",
        smtpPort: String(emailConfig?.smtpPort ?? 587),
        smtpSecure: emailConfig?.smtpSecure ?? false,
        smtpUsername: emailConfig?.smtpUsername ?? "",
        smtpPassword: "",
        resendApiKey: "",
      });
      setTelegram({
        enabled: telegramConfig?.enabled ?? false,
        botToken: "",
      });
      setHasEmailPassword(emailConfig?.hasPassword ?? false);
      setHasResendApiKey(emailConfig?.hasResendApiKey ?? false);
      setHasTelegramToken(telegramConfig?.hasBotToken ?? false);
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Failed to load provider settings"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const saveEmail = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await saveProvider("email", {
      ...email,
      smtpPort: Number(email.smtpPort),
    });
  };

  const saveTelegram = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await saveProvider("telegram", telegram);
  };

  const saveProvider = async (
    channel: "email" | "telegram",
    form: Record<string, unknown>
  ) => {
    setSaving(channel);
    setError("");
    setSuccess("");

    try {
      const response = await apiFetch(
        `/v1/settings/providers/${channel}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(form),
        }
      );
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || `Failed to save ${channel} settings`);
      }

      if (channel === "email") {
        setEmail((current) => ({
          ...current,
          smtpPassword: "",
          resendApiKey: "",
        }));
        if (email.emailProvider === "smtp") {
          setHasEmailPassword(email.smtpPassword.length > 0 || hasEmailPassword);
        } else {
          setHasResendApiKey(email.resendApiKey.trim().length > 0 || hasResendApiKey);
        }
      } else {
        setTelegram((current) => ({ ...current, botToken: "" }));
        setHasTelegramToken(telegram.botToken.length > 0 || hasTelegramToken);
      }

      setSuccess(
        `${channel === "email" ? "Email" : "Telegram"} settings saved.`
      );
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : `Failed to save ${channel} settings`
      );
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="page-content settings-page">
      <header className="page-header">
        <div>
          <p className="eyebrow">WORKSPACE CONFIGURATION</p>
          <h1>Settings</h1>
          <p>Configure the email and Telegram providers used by this project.</p>
        </div>
        <button
          className="secondary-button"
          type="button"
          onClick={() => void loadSettings()}
          disabled={loading || saving !== null}
        >
          <RefreshCw size={15} />
          Refresh
        </button>
      </header>

      <div className="settings-security-note">
        <ShieldCheck size={19} />
        <p>
          Provider credentials are encrypted before storage. Saved passwords,
          API keys, and bot tokens are never returned to the dashboard.
        </p>
      </div>

      {error && (
        <div className="settings-feedback settings-feedback-error" role="alert">
          <AlertCircle size={17} />
          {error}
        </div>
      )}
      {success && (
        <div className="settings-feedback settings-feedback-success" role="status">
          <CheckCircle2 size={17} />
          {success}
        </div>
      )}

      {loading ? (
        <div className="settings-loading">Loading provider settings...</div>
      ) : (
        <div className="settings-grid">
          <form className="settings-card" onSubmit={saveEmail}>
            <div className="settings-card-heading">
              <span className="settings-provider-icon">
                <Mail size={20} />
              </span>
              <div>
                <h2>Email delivery</h2>
                <p>Send messages and OTPs through SMTP or the Resend API.</p>
              </div>
            </div>

            <label className="settings-toggle">
              <span>
                <strong>Enable email delivery</strong>
                <small>Use this email provider for this project.</small>
              </span>
              <input
                type="checkbox"
                checked={email.enabled}
                onChange={(event) =>
                  setEmail((current) => ({
                    ...current,
                    enabled: event.target.checked,
                  }))
                }
              />
            </label>

            <div className="settings-fields">
              <label>
                Email provider
                <select
                  value={email.emailProvider}
                  onChange={(event) =>
                    setEmail((current) => ({
                      ...current,
                      emailProvider:
                        event.target.value === "smtp" ? "smtp" : "resend",
                    }))
                  }
                >
                  <option value="resend">Resend (HTTPS, works on Render Free)</option>
                  <option value="smtp">SMTP</option>
                </select>
              </label>
              <label>
                Sender email
                <input
                  type="email"
                  autoComplete="email"
                  value={email.senderEmail}
                  onChange={(event) =>
                    setEmail((current) => ({
                      ...current,
                      senderEmail: event.target.value,
                    }))
                  }
                  placeholder="notifications@example.com"
                />
              </label>
              <label>
                Sender name <span className="settings-optional">(optional)</span>
                <input
                  value={email.senderName}
                  onChange={(event) =>
                    setEmail((current) => ({
                      ...current,
                      senderName: event.target.value,
                    }))
                  }
                  placeholder="OpenComm"
                />
              </label>
              {email.emailProvider === "resend" ? (
                <>
                  <label>
                    Resend API key
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={email.resendApiKey}
                      onChange={(event) =>
                        setEmail((current) => ({
                          ...current,
                          resendApiKey: event.target.value,
                        }))
                      }
                      placeholder={
                        hasResendApiKey
                          ? "Saved securely — leave blank to keep"
                          : "Enter your Resend API key"
                      }
                    />
                  </label>
                  <div className="settings-help">
                    Verify your sender domain in Resend and use an address on
                    that domain. API keys are encrypted and never shown again.
                  </div>
                </>
              ) : (
                <>
                  <div className="settings-field-row">
                    <label>
                      SMTP host
                      <input
                        autoComplete="url"
                        value={email.smtpHost}
                        onChange={(event) =>
                          setEmail((current) => ({
                            ...current,
                            smtpHost: event.target.value,
                          }))
                        }
                        placeholder="smtp.example.com"
                      />
                    </label>
                    <label>
                      Port
                      <input
                        type="number"
                        min="1"
                        max="65535"
                        value={email.smtpPort}
                        onChange={(event) =>
                          setEmail((current) => ({
                            ...current,
                            smtpPort: event.target.value,
                          }))
                        }
                      />
                    </label>
                  </div>
                  <label>
                    SMTP username
                    <input
                      autoComplete="username"
                      value={email.smtpUsername}
                      onChange={(event) =>
                        setEmail((current) => ({
                          ...current,
                          smtpUsername: event.target.value,
                        }))
                      }
                      placeholder="SMTP username"
                    />
                  </label>
                  <label>
                    SMTP password
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={email.smtpPassword}
                      onChange={(event) =>
                        setEmail((current) => ({
                          ...current,
                          smtpPassword: event.target.value,
                        }))
                      }
                      placeholder={
                        hasEmailPassword
                          ? "Saved securely — leave blank to keep"
                          : "Enter SMTP password"
                      }
                    />
                  </label>
                  <label className="settings-checkbox">
                    <input
                      type="checkbox"
                      checked={email.smtpSecure}
                      onChange={(event) =>
                        setEmail((current) => ({
                          ...current,
                          smtpSecure: event.target.checked,
                        }))
                      }
                    />
                    Use secure SMTP connection (TLS)
                  </label>
                </>
              )}
            </div>

            <button
              className="primary-button settings-save"
              type="submit"
              disabled={saving !== null}
            >
              {saving === "email" ? "Saving..." : "Save email settings"}
            </button>
          </form>

          <form className="settings-card" onSubmit={saveTelegram}>
            <div className="settings-card-heading">
              <span className="settings-provider-icon">
                <Send size={20} />
              </span>
              <div>
                <h2>Telegram</h2>
                <p>Send messages and OTPs using your Telegram bot.</p>
              </div>
            </div>

            <label className="settings-toggle">
              <span>
                <strong>Enable Telegram delivery</strong>
                <small>Use this bot configuration for this project.</small>
              </span>
              <input
                type="checkbox"
                checked={telegram.enabled}
                onChange={(event) =>
                  setTelegram((current) => ({
                    ...current,
                    enabled: event.target.checked,
                  }))
                }
              />
            </label>

            <div className="settings-fields">
              <label>
                Telegram bot token
                <input
                  type="password"
                  autoComplete="new-password"
                  value={telegram.botToken}
                  onChange={(event) =>
                    setTelegram((current) => ({
                      ...current,
                      botToken: event.target.value,
                    }))
                  }
                  placeholder={
                    hasTelegramToken
                      ? "Saved securely — leave blank to keep"
                      : "Enter token from BotFather"
                  }
                />
              </label>
              <div className="settings-help">
                The bot token is stored encrypted and is never displayed after
                saving. Each recipient must provide the bot chat ID.
              </div>
            </div>

            <button
              className="primary-button settings-save"
              type="submit"
              disabled={saving !== null}
            >
              {saving === "telegram" ? "Saving..." : "Save Telegram settings"}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
