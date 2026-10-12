
import type { FastifyInstance } from "fastify";
import { randomBytes, createHmac } from "node:crypto";
import { isIP } from "node:net";
import { prisma } from "../lib/prisma.js";
import { authenticateApiKey } from "../middleware/apiKey.js";

const allowedEvents = [
  "message.created",
  "message.sent",
  "message.delivered",
  "message.failed",
  "otp.created",
  "otp.sent",
  "otp.verified",
  "otp.failed",
  "otp.failed_verification",
  "test.event",
];

async function getUnsupportedEvents(
  projectId: string,
  events: string[]
): Promise<string[]> {
  const registeredEvents = await prisma.event.findMany({
    where: {
      projectId,
      event: { in: events },
    },
    select: { event: true },
  });
  const supportedEvents = new Set([
    ...allowedEvents,
    ...registeredEvents.map(({ event }) => event),
  ]);

  return events.filter((event) => !supportedEvents.has(event));
}

function isValidWebhookUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;

  try {
    const url = new URL(value);

    // Require HTTPS and reject local/private-looking hostnames.
    if (url.protocol !== "https:") return false;
    if (
      url.username ||
      url.password ||
      url.hostname === "localhost" ||
      url.hostname.endsWith(".localhost") ||
      url.hostname.endsWith(".local")
    ) {
      return false;
    }

    // Reject literal IP addresses for this initial implementation.
    // A production implementation should also resolve DNS and block
    // private, loopback, link-local, and reserved IP ranges.
    if (isIP(url.hostname)) return false;

    return true;
  } catch {
    return false;
  }
}

function getProjectId(request: { project?: { id: string } }) {
  return request.project?.id;
}

export async function webhookRoutes(app: FastifyInstance) {
  // CREATE WEBHOOK
  app.post(
    "/v1/webhooks",
    {
      preHandler: authenticateApiKey,
      schema: {
        body: {
          type: "object",
          required: ["url", "events"],
          properties: {
            url: { type: "string", minLength: 1 },
            events: {
              type: "array",
              minItems: 1,
              items: { type: "string", minLength: 1 },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const projectId = getProjectId(request);

        if (!projectId) {
          return reply.status(401).send({ error: "Project not found" });
        }

        const body = request.body as {
          url?: string;
          events?: string[];
        };

        if (!isValidWebhookUrl(body?.url)) {
          return reply.status(400).send({
            error: "A valid HTTPS webhook URL is required",
          });
        }

        if (
          !Array.isArray(body.events) ||
          body.events.length === 0 ||
          !body.events.every(
            (event) => typeof event === "string" && event.length > 0
          )
        ) {
          return reply.status(400).send({
            error: "Provide one or more supported webhook events",
            allowedEvents,
          });
        }

        const unsupportedEvents = await getUnsupportedEvents(
          projectId,
          body.events
        );
        if (unsupportedEvents.length > 0) {
          return reply.status(400).send({
            error: "Webhook events must be supported or registered for this project",
            unsupportedEvents,
            allowedEvents,
          });
        }

        const secret = `whsec_${randomBytes(32).toString("hex")}`;

        const webhook = await prisma.webhook.create({
          data: {
            url: body.url,
            events: [...new Set(body.events)],
            secret,
            projectId,
          },
          select: {
            id: true,
            url: true,
            events: true,
            enabled: true,
            createdAt: true,
          },
        });

        // Show the secret only when it is first created.
        return reply.status(201).send({
          ...webhook,
          secret,
          message: "Store this signing secret securely. It will not be shown again.",
        });
      } catch (error) {
        app.log.error(error);
        return reply.status(500).send({ error: "Failed to create webhook" });
      }
    }
  );

  // LIST WEBHOOKS
  app.get(
    "/v1/webhooks",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      try {
        const projectId = getProjectId(request);

        if (!projectId) {
          return reply.status(401).send({ error: "Project not found" });
        }

        const webhooks = await prisma.webhook.findMany({
          where: { projectId },
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            url: true,
            events: true,
            enabled: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        return reply.send(webhooks);
      } catch (error) {
        app.log.error(error);
        return reply.status(500).send({ error: "Failed to fetch webhooks" });
      }
    }
  );

  // UPDATE URL, EVENTS, OR ENABLED STATUS
  app.patch<{ Params: { id: string } }>(
    "/v1/webhooks/:id",
    {
      preHandler: authenticateApiKey,
      schema: {
        params: {
          type: "object",
          required: ["id"],
          properties: { id: { type: "string" } },
        },
        body: {
          type: "object",
          minProperties: 1,
          properties: {
            url: { type: "string", minLength: 1 },
            events: {
              type: "array",
              minItems: 1,
              items: { type: "string", minLength: 1 },
            },
            enabled: { type: "boolean" },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const projectId = getProjectId(request);
        if (!projectId) {
          return reply.status(401).send({ error: "Project not found" });
        }

        const body = request.body as {
          url?: string;
          events?: string[];
          enabled?: boolean;
        };

        if (
          body.url === undefined &&
          body.events === undefined &&
          body.enabled === undefined
        ) {
          return reply.status(400).send({ error: "No fields to update" });
        }

        if (body.url !== undefined && !isValidWebhookUrl(body.url)) {
          return reply.status(400).send({
            error: "A valid HTTPS webhook URL is required",
          });
        }

        if (
          body.events !== undefined &&
          (!Array.isArray(body.events) ||
            body.events.length === 0 ||
            !body.events.every(
              (event) => typeof event === "string" && event.length > 0
            ))
        ) {
          return reply.status(400).send({
            error: "Provide one or more supported webhook events",
            allowedEvents,
          });
        }

        if (body.events !== undefined) {
          const unsupportedEvents = await getUnsupportedEvents(
            projectId,
            body.events
          );
          if (unsupportedEvents.length > 0) {
            return reply.status(400).send({
              error: "Webhook events must be supported or registered for this project",
              unsupportedEvents,
              allowedEvents,
            });
          }
        }

        if (
          body.enabled !== undefined &&
          typeof body.enabled !== "boolean"
        ) {
          return reply.status(400).send({
            error: "enabled must be true or false",
          });
        }

        const existing = await prisma.webhook.findFirst({
          where: { id: request.params.id, projectId },
          select: { id: true },
        });

        if (!existing) {
          return reply.status(404).send({ error: "Webhook not found" });
        }

        const webhook = await prisma.webhook.update({
          where: { id: existing.id },
          data: {
            ...(body.url !== undefined ? { url: body.url } : {}),
            ...(body.events !== undefined
              ? { events: [...new Set(body.events)] }
              : {}),
            ...(body.enabled !== undefined ? { enabled: body.enabled } : {}),
          },
          select: {
            id: true,
            url: true,
            events: true,
            enabled: true,
            createdAt: true,
            updatedAt: true,
          },
        });

        return reply.send(webhook);
      } catch (error) {
        app.log.error(error);
        return reply.status(500).send({ error: "Failed to update webhook" });
      }
    }
  );

  // DELETE WEBHOOK
  app.delete<{ Params: { id: string } }>(
    "/v1/webhooks/:id",
    {
      preHandler: authenticateApiKey,
      schema: {
        params: {
          type: "object",
          required: ["id"],
          properties: { id: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      try {
        const projectId = getProjectId(request);
        if (!projectId) {
          return reply.status(401).send({ error: "Project not found" });
        }

        const existing = await prisma.webhook.findFirst({
          where: { id: request.params.id, projectId },
          select: { id: true },
        });

        if (!existing) {
          return reply.status(404).send({ error: "Webhook not found" });
        }

        await prisma.webhook.delete({ where: { id: existing.id } });

        return reply.send({ success: true, message: "Webhook deleted" });
      } catch (error) {
        app.log.error(error);
        return reply.status(500).send({ error: "Failed to delete webhook" });
      }
    }
  );

  // DELIVERY HISTORY
  app.get<{ Params: { id: string } }>(
    "/v1/webhooks/:id/deliveries",
    {
      preHandler: authenticateApiKey,
      schema: {
        params: {
          type: "object",
          required: ["id"],
          properties: { id: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      try {
        const projectId = getProjectId(request);
        if (!projectId) {
          return reply.status(401).send({ error: "Project not found" });
        }

        const webhook = await prisma.webhook.findFirst({
          where: { id: request.params.id, projectId },
          select: { id: true },
        });

        if (!webhook) {
          return reply.status(404).send({ error: "Webhook not found" });
        }

        const deliveries = await prisma.webhookDelivery.findMany({
          where: { webhookId: webhook.id },
          orderBy: { createdAt: "desc" },
          take: 100,
          select: {
            id: true,
            event: true,
            status: true,
            attempts: true,
            responseCode: true,
            lastError: true,
            nextAttemptAt: true,
            createdAt: true,
            deliveredAt: true,
          },
        });

        return reply.send(deliveries);
      } catch (error) {
        app.log.error(error);
        return reply.status(500).send({
          error: "Failed to fetch webhook deliveries",
        });
      }
    }
  );

  // SEND A TEST EVENT
  app.post<{ Params: { id: string } }>(
    "/v1/webhooks/:id/test",
    {
      preHandler: authenticateApiKey,
      schema: {
        params: {
          type: "object",
          required: ["id"],
          properties: { id: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const projectId = getProjectId(request);

      if (!projectId) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const webhook = await prisma.webhook.findFirst({
        where: {
          id: request.params.id,
          projectId,
        },
      });

      if (!webhook) {
        return reply.status(404).send({ error: "Webhook not found" });
      }

      if (!webhook.enabled) {
        return reply.status(400).send({ error: "Webhook is disabled" });
      }

      const event = "test.event";
      const payload = {
        id: `evt_${randomBytes(12).toString("hex")}`,
        type: event,
        createdAt: new Date().toISOString(),
        data: {
          message: "This is a test event from OpenComm",
          webhookId: webhook.id,
        },
      };

      const delivery = await prisma.webhookDelivery.create({
        data: {
          webhookId: webhook.id,
          event,
          payload,
          status: "pending",
          attempts: 1,
        },
      });

      try {
        const body = JSON.stringify(payload);
        const signature = createHmac("sha256", webhook.secret)
          .update(body)
          .digest("hex");

        const response = await fetch(webhook.url, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(8000),
          headers: {
            "content-type": "application/json",
            "x-opencomm-event": event,
            "x-opencomm-delivery": delivery.id,
            "x-opencomm-signature": `sha256=${signature}`,
          },
          body,
        });

        const updated = await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: response.ok ? "delivered" : "failed",
            responseCode: response.status,
            lastError: response.ok ? null : `Receiver returned HTTP ${response.status}`,
            deliveredAt: response.ok ? new Date() : null,
          },
          select: {
            id: true,
            event: true,
            status: true,
            attempts: true,
            responseCode: true,
            createdAt: true,
            deliveredAt: true,
          },
        });

        return reply.status(response.ok ? 200 : 502).send(updated);
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Webhook request failed";

        const updated = await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: "failed",
            lastError: message.slice(0, 500),
          },
          select: {
            id: true,
            event: true,
            status: true,
            attempts: true,
            lastError: true,
            createdAt: true,
          },
        });

        return reply.status(502).send({
          error: "Webhook delivery failed",
          delivery: updated,
        });
      }
    }
  );
}
