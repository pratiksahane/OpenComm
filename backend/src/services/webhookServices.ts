
import { randomBytes, createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";
import { writeLog } from "../lib/logging.js";

export interface OpenCommEvent {
  projectId: string;
  event: string;
  data: Record<string, unknown>;
}

export async function dispatchWebhookEvent(
  input: OpenCommEvent
): Promise<void> {
  const webhooks = await prisma.webhook.findMany({
    where: {
      projectId: input.projectId,
      enabled: true,
      events: {
        has: input.event,
      },
    },
    select: {
      id: true,
      url: true,
      secret: true,
    },
  });

  // No subscribers for this event.
  if (webhooks.length === 0) return;

  const payload = {
    id: `evt_${randomBytes(12).toString("hex")}`,
    type: input.event,
    createdAt: new Date().toISOString(),
    data: input.data,
  };

  const body = JSON.stringify(payload);

  // Deliver independently so one failing endpoint doesn't stop others.
  await Promise.all(
    webhooks.map(async (webhook) => {
      const startedAt = Date.now();
      let deliveryId: string | undefined;

      try {
        const delivery = await prisma.webhookDelivery.create({
          data: {
            webhookId: webhook.id,
            event: input.event,
            payload: {
              ...payload,
              data: input.data as Prisma.InputJsonObject,
            },
            status: "pending",
            attempts: 0,
          },
          select: { id: true },
        });
        deliveryId = delivery.id;

        const signature = createHmac("sha256", webhook.secret)
          .update(body)
          .digest("hex");

        const response = await fetch(webhook.url, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(8000),
          headers: {
            "content-type": "application/json",
            "x-opencomm-event": input.event,
            "x-opencomm-delivery": delivery.id,
            "x-opencomm-signature": `sha256=${signature}`,
          },
          body,
        });

        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            attempts: 1,
            status: response.ok ? "delivered" : "failed",
            responseCode: response.status,
            lastError: response.ok
              ? null
              : `Webhook receiver returned HTTP ${response.status}`,
            deliveredAt: response.ok ? new Date() : null,
          },
        });

        await writeLog({
          level: response.ok ? "info" : "warn",
          category: "webhook",
          action: "deliver-event",
          message: response.ok
            ? "Webhook event delivered"
            : "Webhook receiver returned an unsuccessful status",
          projectId: input.projectId,
          method: "POST",
          path: "/webhook-delivery",
          statusCode: response.status,
          durationMs: Date.now() - startedAt,
          metadata: {
            webhookId: webhook.id,
            deliveryId: delivery.id,
            event: input.event,
          },
        });
      } catch {
        // Do not return network errors, webhook URLs, or secrets to callers.
        if (deliveryId) {
          try {
            await prisma.webhookDelivery.update({
              where: { id: deliveryId },
              data: {
                attempts: 1,
                status: "failed",
                lastError: "Webhook request failed or timed out",
              },
            });
          } catch (error) {
            console.error("OpenComm: failed to update webhook delivery", {
              error,
              deliveryId,
            });
          }
        }

        await writeLog({
          level: "error",
          category: "webhook",
          action: "deliver-event",
          message: deliveryId
            ? "Webhook delivery failed or timed out"
            : "Failed to create webhook delivery",
          projectId: input.projectId,
          method: "POST",
          path: "/webhook-delivery",
          durationMs: Date.now() - startedAt,
          metadata: {
            webhookId: webhook.id,
            ...(deliveryId ? { deliveryId } : {}),
            event: input.event,
          },
        });
      }
    })
  );
}
