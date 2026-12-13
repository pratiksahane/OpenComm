import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { authenticateApiKey } from "../middleware/apiKey.js";
import {
  checkChannelConfiguration,
  createAndSendMessage,
  resendMessageById,
  retryAllFailedMessages,
} from "../services/messageService.js";

export async function messageRoutes(app: FastifyInstance) {
  // =========================================================
  // GET ALL MESSAGES
  // =========================================================

  app.get(
    "/v1/messages",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      try {
        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const messages = await prisma.message.findMany({
          where: {
            projectId: request.project.id,
          },
          orderBy: {
            createdAt: "desc",
          },
        });

        return reply.send(messages);
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to fetch messages",
        });
      }
    }
  );

  // =========================================================
  // SEND MESSAGE (PERSIST-FIRST + AUTO-RETRY ON NETWORK FAILURE)
  // =========================================================

  app.post(
    "/v1/messages",
    {
      preHandler: authenticateApiKey,
      schema: {
        body: {
          type: "object",
          required: ["channel", "recipient", "message"],
          properties: {
            channel: { type: "string", enum: ["mock", "email", "telegram"] },
            recipient: { type: "string", minLength: 1 },
            message: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const body = request.body as {
          channel: string;
          recipient: string;
          message: string;
        };

        if (!body.channel || !body.recipient || !body.message) {
          return reply.status(400).send({
            error: "channel, recipient and message are required",
          });
        }

        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        if (
          body.channel !== "mock" &&
          body.channel !== "email" &&
          body.channel !== "telegram"
        ) {
          return reply.status(400).send({
            error: "Supported channels are mock, email and telegram",
          });
        }

        const configError = await checkChannelConfiguration(
          request.project.id,
          body.channel
        );
        if (configError) {
          return reply.status(400).send({
            error: configError,
          });
        }

        const { message: savedMessage, outcome } = await createAndSendMessage({
          projectId: request.project.id,
          channel: body.channel,
          recipient: body.recipient,
          message: body.message,
          method: request.method,
          path: "/v1/messages",
          logger: app.log,
        });

        if (savedMessage.status === "retrying") {
          return reply.status(202).send({
            id: savedMessage.id,
            status: savedMessage.status,
            channel: savedMessage.channel,
            provider: savedMessage.provider,
            attempts: savedMessage.attempts,
            maxAttempts: savedMessage.maxAttempts,
            nextRetryAt: savedMessage.nextRetryAt,
            error:
              outcome.error ||
              "Temporary network/system failure; message queued for automatic resend",
          });
        }

        if (savedMessage.status === "failed") {
          return reply.status(502).send({
            id: savedMessage.id,
            status: savedMessage.status,
            channel: savedMessage.channel,
            provider: savedMessage.provider,
            attempts: savedMessage.attempts,
            maxAttempts: savedMessage.maxAttempts,
            error:
              outcome.error ||
              "Message provider failed to send the message",
          });
        }

        return reply.status(201).send({
          id: savedMessage.id,
          status: savedMessage.status,
          channel: savedMessage.channel,
          provider: savedMessage.provider,
          attempts: savedMessage.attempts,
        });
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to send message",
        });
      }
    }
  );

  // =========================================================
  // MANUAL RESEND FOR A SINGLE MESSAGE
  // =========================================================

  app.post(
    "/v1/messages/:id/resend",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      try {
        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const { id } = request.params as { id: string };
        const result = await resendMessageById(request.project.id, id, {
          logger: app.log,
          method: request.method,
          path: `/v1/messages/${id}/resend`,
        });

        if (!result) {
          return reply.status(404).send({
            error: "Message not found",
          });
        }

        const { message: updated, outcome } = result;

        if (updated.status === "failed") {
          return reply.status(502).send({
            message: updated,
            error:
              outcome.error ||
              updated.lastError ||
              "Failed to resend message",
          });
        }

        return reply.status(200).send({
          message: updated,
          ...(outcome.error ? { error: outcome.error } : {}),
        });
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to resend message",
        });
      }
    }
  );

  // =========================================================
  // RETRY ALL FAILED / RETRYING MESSAGES
  // =========================================================

  app.post(
    "/v1/messages/retry-failed",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      try {
        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const results = await retryAllFailedMessages(request.project.id, {
          logger: app.log,
        });

        return reply.status(200).send({
          retriedCount: results.length,
          results,
        });
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to retry failed messages",
        });
      }
    }
  );
}
