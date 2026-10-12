
import nodemailer from "nodemailer";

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
}

export class EmailProvider {
  constructor(private readonly config: EmailProviderConfig) {}

  async send(input: EmailSendInput): Promise<EmailSendResult> {
    try {
      const transporter = nodemailer.createTransport({
        host: this.config.smtpHost,
        port: this.config.smtpPort,
        secure: this.config.smtpSecure,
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
        error:
          error instanceof Error
            ? error.message
            : "Email sending failed",
      };
    }
  }
}
