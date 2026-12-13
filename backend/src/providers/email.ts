import nodemailer from "nodemailer";
import { decryptCredential } from "../lib/credentialEncryption.js";

export interface EmailSendInput {
  recipient: string;
  message: string;
}

export interface EmailProviderConfig {
  senderEmail: string;
  senderName?: string | null;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUsername: string;
  smtpPassword: string;
}

export interface EmailSendResult {
  status: "sent" | "failed";
  provider: string;
  messageId?: string;
  error?: string;
  retryable?: boolean;
}

const TRANSIENT_ERROR_CODES = new Set([
  "ETIMEDOUT",
  "ETIMEOUT",
  "ESOCKETTIMEDOUT",
  "ECONNRESET",
  "ECONNREFUSED",
  "ECONNABORTED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EAI_NODATA",
  "EDNS",
  "EPIPE",
  "ENETUNREACH",
  "ENETDOWN",
  "ENETRESET",
  "EHOSTUNREACH",
  "EHOSTDOWN",
  "ESOCKET",
  "ECONNECTION",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_SOCKET",
]);

function isTransientSmtpError(error: unknown): boolean {
  if (!error || typeof error !== "object") return true;
  const err = error as {
    code?: string;
    responseCode?: number;
    message?: string;
    name?: string;
    cause?: { code?: string; message?: string };
  };
  if (err.code && TRANSIENT_ERROR_CODES.has(err.code)) return true;
  if (err.cause?.code && TRANSIENT_ERROR_CODES.has(err.cause.code)) return true;
  if (typeof err.responseCode === "number") {
    // SMTP 4xx codes are temporary/transient failures; 5xx are usually permanent.
    if (err.responseCode >= 400 && err.responseCode < 500) return true;
    if (err.responseCode >= 500) return false;
  }
  const msg = `${err.message || ""} ${err.cause?.message || ""}`.toLowerCase();
  if (
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("greeting never received") ||
    msg.includes("connection closed") ||
    msg.includes("unexpected close") ||
    msg.includes("econn") ||
    msg.includes("socket") ||
    msg.includes("network") ||
    msg.includes("enotfound") ||
    msg.includes("eai_again") ||
    msg.includes("try again") ||
    msg.includes("temporarily")
  ) {
    return true;
  }
  return false;
}

function isTransientHttpStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

export interface EmailSender {
  send(input: EmailSendInput): Promise<EmailSendResult>;
}

export type EmailProviderSettings = {
  enabled: boolean;
  emailProvider: string;
  senderEmail: string | null;
  senderName: string | null;
  smtpHost: string | null;
  smtpPort: number | null;
  smtpSecure: boolean;
  smtpUsername: string | null;
  smtpPasswordEncrypted: string | null;
  resendApiKeyEncrypted: string | null;
};

export function getEmailConfigurationError(
  config: EmailProviderSettings | null
): string | null {
  if (!config?.enabled) {
    return "Email is not configured for this project. Configure it in Settings.";
  }
  if (!config.senderEmail) {
    return "Email configuration is incomplete. Check Settings.";
  }
  if (config.emailProvider === "resend") {
    return config.resendApiKeyEncrypted
      ? null
      : "Resend API key is missing. Check Settings.";
  }
  if (
    config.emailProvider !== "smtp" ||
    !config.smtpHost ||
    !config.smtpPort ||
    !config.smtpUsername ||
    !config.smtpPasswordEncrypted
  ) {
    return "Email configuration is incomplete. Check Settings.";
  }
  return null;
}

export function createEmailProvider(
  config: EmailProviderSettings
): EmailSender {
  if (!config.senderEmail) {
    throw new Error("Email sender address is missing");
  }
  if (config.emailProvider === "resend") {
    if (!config.resendApiKeyEncrypted) {
      throw new Error("Resend API key is missing");
    }
    return new ResendEmailProvider({
      senderEmail: config.senderEmail,
      senderName: config.senderName,
      apiKey: decryptCredential(config.resendApiKeyEncrypted),
    });
  }
  if (
    !config.smtpHost ||
    !config.smtpPort ||
    !config.smtpUsername ||
    !config.smtpPasswordEncrypted
  ) {
    throw new Error("SMTP configuration is incomplete");
  }
  return new EmailProvider({
    senderEmail: config.senderEmail,
    senderName: config.senderName,
    smtpHost: config.smtpHost,
    smtpPort: config.smtpPort,
    smtpSecure: config.smtpSecure,
    smtpUsername: config.smtpUsername,
    smtpPassword: decryptCredential(config.smtpPasswordEncrypted),
  });
}

export class EmailProvider implements EmailSender {
  constructor(private readonly config: EmailProviderConfig) {}

  async send(input: EmailSendInput): Promise<EmailSendResult> {
    try {
      const transporter = nodemailer.createTransport({
        host: this.config.smtpHost,
        port: this.config.smtpPort,
        secure: this.config.smtpSecure,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        tls: {
          rejectUnauthorized: false,
        },
        auth: {
          user: this.config.smtpUsername,
          pass: this.config.smtpPassword,
        },
      });

      const result = await transporter.sendMail({
        from: this.config.senderName
          ? `"${this.config.senderName}" <${this.config.senderEmail}>`
          : this.config.senderEmail,
        to: input.recipient,
        subject: "OpenComm Message",
        text: input.message,
      });

      return {
        status: "sent",
        provider: "smtp",
        messageId: result.messageId,
      };
    } catch (error) {
      // Do not log credentials or the complete provider configuration.
      return {
        status: "failed",
        provider: "smtp",
        retryable: isTransientSmtpError(error),
        error:
          error instanceof Error
            ? error.message
            : "Email sending failed",
      };
    }
  }
}

type ResendEmailProviderConfig = {
  senderEmail: string;
  senderName: string | null;
  apiKey: string;
};

class ResendEmailProvider implements EmailSender {
  constructor(private readonly config: ResendEmailProviderConfig) {}

  async send(input: EmailSendInput): Promise<EmailSendResult> {
    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: this.config.senderName
            ? `${this.config.senderName} <${this.config.senderEmail}>`
            : this.config.senderEmail,
          to: [input.recipient],
          subject: "OpenComm Message",
          text: input.message,
        }),
        signal: AbortSignal.timeout(15000),
      });

      const result = (await response.json()) as {
        id?: string;
        message?: string;
      };
      if (!response.ok) {
        return {
          status: "failed",
          provider: "resend",
          retryable: isTransientHttpStatus(response.status),
          error:
            result.message ||
            `Resend API request failed (${response.status})`,
        };
      }

      return {
        status: "sent",
        provider: "resend",
        ...(result.id ? { messageId: result.id } : {}),
      };
    } catch (error) {
      return {
        status: "failed",
        provider: "resend",
        retryable: true,
        error:
          error instanceof Error ? error.message : "Resend request failed",
      };
    }
  }
}
