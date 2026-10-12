
export interface TelegramSendInput {
  recipient: string;
  message: string;
}

export interface TelegramProviderConfig {
  botToken: string;
}

export interface TelegramSendResult {
  status: "sent" | "failed";
  provider: string;
  error?: string;
}

interface TelegramApiResponse {
  ok: boolean;
  description?: string;
  error_code?: number;
}

export class TelegramProvider {
  constructor(private readonly config: TelegramProviderConfig) {}

  async send(
    input: TelegramSendInput
  ): Promise<TelegramSendResult> {
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${this.config.botToken}/sendMessage`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: input.recipient,
            text: input.message,
          }),
          signal: AbortSignal.timeout(15000),
        }
      );

      const data = (await response.json()) as TelegramApiResponse;

      if (!response.ok || !data.ok) {
        return {
          status: "failed",
          provider: "telegram",
          error:
            data.description ||
            `Telegram API request failed (${response.status})`,
        };
      }

      return { status: "sent", provider: "telegram" };
    } catch {
      return {
        status: "failed",
        provider: "telegram",
        error: "Telegram request failed or timed out",
      };
    }
  }
}
