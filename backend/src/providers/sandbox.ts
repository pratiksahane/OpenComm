export type SandboxSimulation =
  | "success"
  | "failure"
  | "timeout";

export type SandboxChannel =
  | "email"
  | "telegram";

export interface SandboxInput {
  channel: SandboxChannel;
  recipient: string;
  message: string;
  simulation: SandboxSimulation;
}

export interface SandboxAttempt {
  attempt: number;
  provider: string;
  status: "success" | "failed" | "timeout";
  timestamp: string;
  message: string;
}

export interface SandboxResult {
  status: "delivered" | "failed" | "timeout";
  channel: SandboxChannel;
  provider: string;
  routingReason: string;
  attempts: SandboxAttempt[];
  timeline: string[];
}

export class SandboxProvider {
  async send(
    input: SandboxInput
  ): Promise<SandboxResult> {
    const now = () =>
      new Date().toISOString();

    const provider =
      input.channel === "email"
        ? "email-sandbox"
        : "telegram-sandbox";

    const routingReason =
      `Channel "${input.channel}" was explicitly selected by the developer.`;

    const attempts: SandboxAttempt[] = [];
    const timeline: string[] = [];

    timeline.push(
      `${now()} - Sandbox request received`
    );

    timeline.push(
      `${now()} - Channel selected: ${input.channel}`
    );

    timeline.push(
      `${now()} - Routing reason: ${routingReason}`
    );

    timeline.push(
      `${now()} - Provider selected: ${provider}`
    );

    /*
     * SUCCESS
     */
    if (input.simulation === "success") {
      attempts.push({
        attempt: 1,
        provider,
        status: "success",
        timestamp: now(),
        message:
          "Provider accepted the message and delivery was simulated successfully.",
      });

      timeline.push(
        `${now()} - Provider called`
      );

      timeline.push(
        `${now()} - Provider accepted message`
      );

      timeline.push(
        `${now()} - Delivery simulated successfully`
      );

      return {
        status: "delivered",
        channel: input.channel,
        provider,
        routingReason,
        attempts,
        timeline,
      };
    }

    /*
     * PROVIDER FAILURE
     *
     * Simulate a retry.
     */
    if (input.simulation === "failure") {
      attempts.push({
        attempt: 1,
        provider,
        status: "failed",
        timestamp: now(),
        message:
          "Simulated provider failure.",
      });

      timeline.push(
        `${now()} - Provider called`
      );

      timeline.push(
        `${now()} - Provider failure received`
      );

      timeline.push(
        `${now()} - Retry scheduled`
      );

      attempts.push({
        attempt: 2,
        provider,
        status: "failed",
        timestamp: now(),
        message:
          "Simulated provider failure on retry.",
      });

      timeline.push(
        `${now()} - Retry attempt 1`
      );

      timeline.push(
        `${now()} - Provider failure received again`
      );

      timeline.push(
        `${now()} - Message marked as failed`
      );

      return {
        status: "failed",
        channel: input.channel,
        provider,
        routingReason,
        attempts,
        timeline,
      };
    }

    /*
     * TIMEOUT
     *
     * Simulate provider timeout and retry.
     */
    attempts.push({
      attempt: 1,
      provider,
      status: "timeout",
      timestamp: now(),
      message:
        "Simulated provider timeout.",
    });

    timeline.push(
      `${now()} - Provider called`
    );

    timeline.push(
      `${now()} - Provider request timed out`
    );

    timeline.push(
      `${now()} - Retry scheduled`
    );

    attempts.push({
      attempt: 2,
      provider,
      status: "timeout",
      timestamp: now(),
      message:
        "Simulated provider timeout on retry.",
    });

    timeline.push(
      `${now()} - Retry attempt 1`
    );

    timeline.push(
      `${now()} - Provider request timed out again`
    );

    timeline.push(
      `${now()} - Message marked as timeout`
    );

    return {
      status: "timeout",
      channel: input.channel,
      provider,
      routingReason,
      attempts,
      timeline,
    };
  }
}