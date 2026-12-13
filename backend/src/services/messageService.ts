import type { FastifyBaseLogger } from "fastify";
import { prisma } from "../lib/prisma.js";
import { writeLog } from "../lib/logging.js";
import { decryptCredential } from "../lib/credentialEncryption.js";
import { MockProvider } from "../providers/mock.js";
import {
  createEmailProvider,
  getEmailConfigurationError,
} from "../providers/email.js";
import { TelegramProvider } from "../providers/telegram.js";
import { dispatchWebhookEvent } from "./webhookServices.js";

// Exponential backoff delays for network/system retries: 10s, 30s, 1m, 3m, 5m
const BACKOFF_DELAYS_MS = [10_000, 30_000, 60_000, 180_000, 300_000];
const STUCK_PENDING_THRESHOLD_MS = 30_000;
const WORKER_POLL_INTERVAL_MS = 10_000;

const inFlightMessageIds = new Set<string>();
let workerTimer: ReturnType<typeof setInterval> | null = null;
let startupRecoveryTimer: ReturnType<typeof setTimeout> | null = null;
let workerTickRunning = false;
let workerStartedAt: Date | null = null;

export interface ProviderDeliveryOutcome {
  status: "sent" | "delivered" | "failed";
  provider: string | null;
  error?: string;
  retryable: boolean;
  configMissing?: boolean;
}

export interface DeliverOptions {
  method?: string;
  path?: string;
  eventName?: string;
  logger?: FastifyBaseLogger;
  isRetryWorker?: boolean;
}

async function dispatchWebhookSafely(
  projectId: string,
  event: string,
  data: Record<string, unknown>,
  logger?: FastifyBaseLogger
) {
  try {
    await dispatchWebhookEvent({ projectId, event, data });
  } catch (error) {
    logger?.error(
      { err: error, event, ...data },
      "Failed to dispatch OpenComm webhook event"
    );
  }
}

/**
 * Validates whether the project's provider configuration is ready for a channel.
 * Returns an error string if incomplete, or null if ready.
 */
export async function checkChannelConfiguration(
  projectId: string,
  channel: string
): Promise<string | null> {
  if (channel === "mock") return null;

  if (channel === "email") {
    const config = await prisma.providerConfig.findUnique({
      where: { projectId_channel: { projectId, channel: "email" } },
    });
    return (
      getEmailConfigurationError(config) ??
      (config
        ? null
        : "Email is not configured for this project. Configure it in Settings.")
    );
  }

  if (channel === "telegram") {
    const config = await prisma.providerConfig.findUnique({
      where: { projectId_channel: { projectId, channel: "telegram" } },
    });
    if (!config?.enabled || !config.telegramBotTokenEncrypted) {
      return "Telegram is not configured for this project. Configure it in Settings.";
    }
    return null;
  }

  return "Supported channels are mock, email and telegram";
}

/**
 * Dispatches a single message through the configured channel provider.
 */
export async function sendThroughChannelProvider(
  projectId: string,
  channel: string,
  recipient: string,
  message: string
): Promise<ProviderDeliveryOutcome> {
  if (channel === "mock") {
    const provider = new MockProvider();
    const res = await provider.send({ recipient, message });
    return {
      status: res.status,
      provider: res.provider,
      retryable: Boolean(res.retryable),
      ...(res.error ? { error: res.error } : {}),
    };
  }

  if (channel === "email") {
    const config = await prisma.providerConfig.findUnique({
      where: { projectId_channel: { projectId, channel: "email" } },
    });

    const configError = getEmailConfigurationError(config);
    if (!config || configError) {
      return {
        status: "failed",
        provider: config?.emailProvider ?? "email",
        error:
          configError ??
          "Email is not configured for this project. Configure it in Settings.",
        retryable: false,
        configMissing: true,
      };
    }

    const provider = createEmailProvider(config);
    const res = await provider.send({ recipient, message });
    return {
      status: res.status,
      provider: res.provider,
      retryable: Boolean(res.retryable),
      ...(res.error ? { error: res.error } : {}),
    };
  }

  if (channel === "telegram") {
    const config = await prisma.providerConfig.findUnique({
      where: { projectId_channel: { projectId, channel: "telegram" } },
    });

    if (!config?.enabled || !config.telegramBotTokenEncrypted) {
      return {
        status: "failed",
        provider: "telegram",
        error:
          "Telegram is not configured for this project. Configure it in Settings.",
        retryable: false,
        configMissing: true,
      };
    }

    const provider = new TelegramProvider({
      botToken: decryptCredential(config.telegramBotTokenEncrypted),
    });
    const res = await provider.send({ recipient, message });
    return {
      status: res.status,
      provider: res.provider,
      retryable: Boolean(res.retryable),
      ...(res.error ? { error: res.error } : {}),
    };
  }

  return {
    status: "failed",
    provider: null,
    error: `Unsupported channel: ${channel}`,
    retryable: false,
  };
}

/**
 * Executes delivery for an existing persisted Message record and handles
 * retry scheduling or failure finalization.
 */
export async function deliverPersistedMessage(
  messageId: string,
  options: DeliverOptions = {}
) {
  if (inFlightMessageIds.has(messageId)) {
    return null;
  }

  inFlightMessageIds.add(messageId);
  try {
    const record = await prisma.message.findUnique({
      where: { id: messageId },
    });

    if (!record) {
      return null;
    }

    const now = new Date();
    const nextAttempts = record.attempts + 1;

    let outcome: ProviderDeliveryOutcome;
    try {
      outcome = await sendThroughChannelProvider(
        record.projectId,
        record.channel,
        record.recipient,
        record.message
      );
    } catch (unexpectedError) {
      outcome = {
        status: "failed",
        provider: record.provider,
        retryable: true,
        error:
          unexpectedError instanceof Error
            ? unexpectedError.message
            : "Unexpected system error during message delivery",
      };
    }

    const method = options.method ?? "POST";
    const path = options.path ?? "/v1/messages";

    if (outcome.status === "sent" || outcome.status === "delivered") {
      const updated = await prisma.message.update({
        where: { id: record.id },
        data: {
          status: outcome.status,
          provider: outcome.provider,
          attempts: nextAttempts,
          lastAttemptAt: now,
          deliveredAt: now,
          lastError: null,
          nextRetryAt: null,
        },
      });

      await writeLog({
        level: "info",
        category: "provider",
        action: options.isRetryWorker ? "resend-message-worker" : "send-message",
        message: options.isRetryWorker
          ? `Message successfully resent on attempt ${nextAttempts}`
          : "Provider accepted a message",
        projectId: record.projectId,
        method,
        path,
        metadata: {
          messageId: updated.id,
          channel: updated.channel,
          provider: updated.provider,
          attempts: nextAttempts,
          ...(options.eventName ? { event: options.eventName } : {}),
        },
      });

      const webhookData: Record<string, unknown> = {
        messageId: updated.id,
        channel: updated.channel,
        status: updated.status,
        provider: updated.provider,
        attempts: updated.attempts,
        ...(options.eventName ? { eventName: options.eventName } : {}),
      };

      await dispatchWebhookSafely(
        record.projectId,
        "message.sent",
        webhookData,
        options.logger
      );

      if (updated.status === "delivered") {
        await dispatchWebhookSafely(
          record.projectId,
          "message.delivered",
          webhookData,
          options.logger
        );
      }

      return { message: updated, outcome };
    }

    // Delivery failed
    const errorMessage =
      outcome.error || "Message provider failed to send the message";
    const shouldScheduleRetry =
      outcome.retryable && nextAttempts < record.maxAttempts;

    if (shouldScheduleRetry) {
      const delayIndex = Math.min(
        Math.max(nextAttempts - 1, 0),
        BACKOFF_DELAYS_MS.length - 1
      );
      const delayMs = BACKOFF_DELAYS_MS[delayIndex] ?? 60_000;
      const nextRetryAt = new Date(Date.now() + delayMs);

      const updated = await prisma.message.update({
        where: { id: record.id },
        data: {
          status: "retrying",
          provider: outcome.provider,
          attempts: nextAttempts,
          lastAttemptAt: now,
          lastError: errorMessage,
          nextRetryAt,
        },
      });

      await writeLog({
        level: "warn",
        category: "provider",
        action: "schedule-message-retry",
        message: `Delivery failed (${errorMessage}). Scheduled retry ${nextAttempts}/${record.maxAttempts} at ${nextRetryAt.toISOString()}`,
        projectId: record.projectId,
        method,
        path,
        metadata: {
          messageId: updated.id,
          channel: updated.channel,
          provider: updated.provider,
          attempts: nextAttempts,
          maxAttempts: record.maxAttempts,
          nextRetryAt: nextRetryAt.toISOString(),
          error: errorMessage,
        },
      });

      return { message: updated, outcome };
    }

    // Permanent failure or retries exhausted
    const updated = await prisma.message.update({
      where: { id: record.id },
      data: {
        status: "failed",
        provider: outcome.provider,
        attempts: nextAttempts,
        lastAttemptAt: now,
        lastError: errorMessage,
        nextRetryAt: null,
      },
    });

    await writeLog({
      level: "error",
      category: "provider",
      action: options.isRetryWorker ? "resend-message-exhausted" : "send-message",
      message: `Provider failed to send message: ${errorMessage}`,
      projectId: record.projectId,
      method,
      path,
      metadata: {
        messageId: updated.id,
        channel: updated.channel,
        provider: updated.provider,
        attempts: nextAttempts,
        maxAttempts: record.maxAttempts,
        error: errorMessage,
        ...(options.eventName ? { event: options.eventName } : {}),
      },
    });

    await dispatchWebhookSafely(
      record.projectId,
      "message.failed",
      {
        messageId: updated.id,
        channel: updated.channel,
        status: updated.status,
        provider: updated.provider,
        attempts: updated.attempts,
        error: errorMessage,
        ...(options.eventName ? { eventName: options.eventName } : {}),
      },
      options.logger
    );

    return { message: updated, outcome };
  } finally {
    inFlightMessageIds.delete(messageId);
  }
}

/**
 * Persists a new Message record FIRST (so a system crash/restart never loses it),
 * dispatches message.created, and immediately attempts delivery.
 */
export async function createAndSendMessage(input: {
  projectId: string;
  channel: string;
  recipient: string;
  message: string;
  eventId?: string;
  eventName?: string;
  maxAttempts?: number;
  method?: string;
  path?: string;
  logger?: FastifyBaseLogger;
}) {
  const savedMessage = await prisma.message.create({
    data: {
      projectId: input.projectId,
      channel: input.channel,
      recipient: input.recipient,
      message: input.message,
      status: "pending",
      attempts: 0,
      maxAttempts: input.maxAttempts ?? 5,
      ...(input.eventId ? { eventId: input.eventId } : {}),
    },
  });

  await dispatchWebhookSafely(
    input.projectId,
    "message.created",
    {
      messageId: savedMessage.id,
      channel: savedMessage.channel,
      status: savedMessage.status,
      provider: savedMessage.provider,
      ...(input.eventName ? { eventName: input.eventName } : {}),
    },
    input.logger
  );

  const delivery = await deliverPersistedMessage(savedMessage.id, {
    ...(input.method ? { method: input.method } : {}),
    ...(input.path ? { path: input.path } : {}),
    ...(input.eventName ? { eventName: input.eventName } : {}),
    ...(input.logger ? { logger: input.logger } : {}),
  });

  return (
    delivery ?? {
      message: savedMessage,
      outcome: {
        status: "failed" as const,
        provider: null,
        error: "Message delivery skipped",
        retryable: false,
      },
    }
  );
}

/**
 * Manually triggers a resend for an existing failed, retrying, or pending message.
 */
export async function resendMessageById(
  projectId: string,
  messageId: string,
  options: DeliverOptions = {}
) {
  const existing = await prisma.message.findFirst({
    where: { id: messageId, projectId },
  });

  if (!existing) {
    return null;
  }

  // If attempts already reached maxAttempts, grant 3 more retry attempts so
  // subsequent network glitches can still recover.
  if (existing.attempts >= existing.maxAttempts) {
    await prisma.message.update({
      where: { id: existing.id },
      data: {
        maxAttempts: existing.attempts + 3,
      },
    });
  }

  return deliverPersistedMessage(existing.id, {
    ...options,
    method: options.method ?? "POST",
    path: options.path ?? `/v1/messages/${messageId}/resend`,
  });
}

/**
 * Retries all failed or retrying messages for a project.
 */
export async function retryAllFailedMessages(
  projectId: string,
  options: DeliverOptions = {}
) {
  const failedMessages = await prisma.message.findMany({
    where: {
      projectId,
      status: { in: ["failed", "retrying"] },
    },
    orderBy: { createdAt: "asc" },
    take: 50,
  });

  const results: Array<{
    id: string;
    status: string;
    error?: string | null;
  }> = [];

  for (const msg of failedMessages) {
    const res = await resendMessageById(projectId, msg.id, {
      ...options,
      method: "POST",
      path: "/v1/messages/retry-failed",
    });
    if (res) {
      results.push({
        id: res.message.id,
        status: res.message.status,
        error: res.message.lastError,
      });
    }
  }

  return results;
}

/**
 * Polls PostgreSQL for messages scheduled for retry or stranded in "pending"
 * after a system crash/restart, and resends them.
 */
export async function processDueMessageRetries(
  logger?: FastifyBaseLogger,
  options: { startupSweep?: boolean } = {}
) {
  if (workerTickRunning) return;
  workerTickRunning = true;

  try {
    const now = new Date();
    // On startup sweep, recover ALL pending messages created before this process booted;
    // on regular ticks, recover pending messages older than STUCK_PENDING_THRESHOLD_MS.
    const stuckPendingCutoff =
      options.startupSweep && workerStartedAt
        ? workerStartedAt
        : new Date(now.getTime() - STUCK_PENDING_THRESHOLD_MS);

    const dueMessages = await prisma.message.findMany({
      where: {
        OR: [
          {
            status: "retrying",
            OR: [{ nextRetryAt: { lte: now } }, { nextRetryAt: null }],
          },
          {
            status: "pending",
            createdAt: { lte: stuckPendingCutoff },
          },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: 20,
    });

    for (const msg of dueMessages) {
      if (inFlightMessageIds.has(msg.id)) continue;
      await deliverPersistedMessage(msg.id, {
        method: "WORKER",
        path: "/internal/message-retry-worker",
        isRetryWorker: true,
        ...(logger ? { logger } : {}),
      });
    }
  } catch (error) {
    logger?.error(
      { err: error },
      "Error in background message retry worker"
    );
  } finally {
    workerTickRunning = false;
  }
}

/**
 * Starts the durable background retry & crash-recovery worker for localhost.
 */
export function startMessageRetryWorker(logger?: FastifyBaseLogger) {
  if (workerTimer) return;

  workerStartedAt = new Date();

  // Run an initial crash-recovery sweep shortly after startup.
  startupRecoveryTimer = setTimeout(() => {
    void processDueMessageRetries(logger, { startupSweep: true });
  }, 2000);

  workerTimer = setInterval(() => {
    void processDueMessageRetries(logger);
  }, WORKER_POLL_INTERVAL_MS);

  logger?.info(
    `Message retry & recovery worker started (polling every ${WORKER_POLL_INTERVAL_MS / 1000}s)`
  );
}

export function stopMessageRetryWorker() {
  if (startupRecoveryTimer) {
    clearTimeout(startupRecoveryTimer);
    startupRecoveryTimer = null;
  }
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}
