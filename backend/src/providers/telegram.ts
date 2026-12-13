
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
  retryable?: boolean;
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
        const retryable =
          response.status === 408 ||
          response.status === 425 ||
          response.status === 429 ||
          response.status >= 500;
        return {
          status: "failed",
          provider: "telegram",
          retryable,
          error:
            data.description ||
            `Telegram API request failed (${response.status})`,
        };
      }

      return { status: "sent", provider: "telegram" };
    } catch (error) {
      return {
        status: "failed",
        provider: "telegram",
        retryable: true,
        error:
          error instanceof Error
            ? `Telegram network/timeout failure: ${error.message}`
            : "Telegram request failed or timed out",
      };
    }
  }
}
