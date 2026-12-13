export interface SendMessageInput {
  recipient: string;
  message: string;
}

export interface SendMessageResult {
  status: "delivered" | "failed";
  provider: string;
  error?: string;
  retryable?: boolean;
}

export class MockProvider {
  async send(
    input: SendMessageInput
  ): Promise<SendMessageResult> {
    console.log("MockProvider received message:");
    console.log("Recipient:", input.recipient);
    console.log("Message:", input.message);

    return {
      status: "delivered",
      provider: "mock",
    };
  }
}