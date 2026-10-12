import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { MockProvider } from "../providers/mock.js";
import { EmailProvider } from "../providers/email.js";
import { TelegramProvider } from "../providers/telegram.js";
import { authenticateApiKey } from "../middleware/apiKey.js";
import { dispatchWebhookEvent } from "../services/webhookServices.js";
import { writeLog } from "../lib/logging.js";
import { decryptCredential } from "../lib/credentialEncryption.js";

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
  // SEND MESSAGE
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

        // =====================================================
        // VALIDATION
        // =====================================================

        if (
          !body.channel ||
          !body.recipient ||
          !body.message
        ) {
          return reply.status(400).send({
            error:
              "channel, recipient and message are required",
          });
        }

        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        // =====================================================
        // CHANNEL VALIDATION
        // =====================================================

        if (
          body.channel !== "mock" &&
          body.channel !== "email" &&
          body.channel !== "telegram"
        ) {
          return reply.status(400).send({
            error:
              "Supported channels are mock, email and telegram",
          });
        }

        let result;

        // =====================================================
        // MOCK PROVIDER
        // =====================================================

        if (body.channel === "mock") {
          const provider = new MockProvider();

          result = await provider.send({
            recipient: body.recipient,
            message: body.message,
          });
        }

        // =====================================================
        // EMAIL PROVIDER
        // =====================================================

       
        // EMAIL PROVIDER — use this project's SMTP configuration
        if (body.channel === "email") {
          const config = await prisma.providerConfig.findUnique({
            where: {
              projectId_channel: {
                projectId: request.project.id,
                channel: "email",
              },
            },
          });

          if (!config?.enabled) {
            return reply.status(400).send({
              error: "Email is not configured for this project. Configure it in Settings.",
            });
          }

          if (
            !config.senderEmail ||
            !config.smtpHost ||
            !config.smtpPort ||
            !config.smtpUsername ||
            !config.smtpPasswordEncrypted
          ) {
            return reply.status(400).send({
              error: "Email configuration is incomplete.",
            });
          }

          const provider = new EmailProvider({
            senderEmail: config.senderEmail,
            senderName: config.senderName,
            smtpHost: config.smtpHost,
            smtpPort: config.smtpPort,
            smtpSecure: config.smtpSecure,
            smtpUsername: config.smtpUsername,
            smtpPassword: decryptCredential(
              config.smtpPasswordEncrypted
            ),
          });

          result = await provider.send({
            recipient: body.recipient,
            message: body.message,
          });
        }

        // TELEGRAM PROVIDER — use this project's bot token
        if (body.channel === "telegram") {
          const config = await prisma.providerConfig.findUnique({
            where: {
              projectId_channel: {
                projectId: request.project.id,
                channel: "telegram",
              },
            },
          });

          if (!config?.enabled || !config.telegramBotTokenEncrypted) {
            return reply.status(400).send({
              error: "Telegram is not configured for this project. Configure it in Settings.",
            });
          }

          const provider = new TelegramProvider({
            botToken: decryptCredential(
              config.telegramBotTokenEncrypted
            ),
          });

          result = await provider.send({
            recipient: body.recipient,
            message: body.message,
          });
        }

        // =====================================================
        // SAFETY CHECK
        // =====================================================

        if (!result) {
          return reply.status(500).send({
            error: "No provider result",
          });
        }

        await writeLog({
          level: result.status === "failed" ? "error" : "info",
          category: "provider",
          action: "send-message",
          message:
            result.status === "failed"
              ? "Provider failed to send a message"
              : "Provider accepted a message",
          projectId: request.project.id,
          method: request.method,
          path: "/v1/messages",
          metadata: {
            channel: body.channel,
            provider: result.provider,
          },
        });

        // =====================================================
        // SAVE MESSAGE
        // =====================================================

        const savedMessage = await prisma.message.create({
          data: {
            channel: body.channel,
            recipient: body.recipient,
            message: body.message,
            status: result.status,
            provider: result.provider,
            projectId: request.project.id,
          },
        });

        // =====================================================
        // DISPATCH WEBHOOK EVENTS
        // =====================================================

        // Webhook failures must not change the message API result.
        const dispatchSafely = async (
          event: string,
          data: Record<string, unknown>
        ) => {
          try {
            await dispatchWebhookEvent({
              projectId: request.project!.id,
              event,
              data,
            });
          } catch (error) {
            app.log.error(
              { err: error, event, messageId: savedMessage.id },
              "Failed to dispatch OpenComm webhook event"
            );
          }
        };

        // The message record has now been created.
        await dispatchSafely("message.created", {
          messageId: savedMessage.id,
          channel: savedMessage.channel,
          status: savedMessage.status,
          provider: savedMessage.provider,
        });

        // =====================================================
        // PROVIDER FAILURE
        // =====================================================

        if (result.status === "failed") {
          await dispatchSafely("message.failed", {
            messageId: savedMessage.id,
            channel: savedMessage.channel,
            status: savedMessage.status,
            provider: savedMessage.provider,
          });

          return reply.status(502).send({
            id: savedMessage.id,
            status: savedMessage.status,
            channel: savedMessage.channel,
            provider: savedMessage.provider,
            error:
              ("error" in result && result.error) ||
              "Message provider failed to send the message",
          });
        }

        // =====================================================
        // PROVIDER ACCEPTED MESSAGE
        // =====================================================

        await dispatchSafely("message.sent", {
            messageId: savedMessage.id,
            channel: savedMessage.channel,
            status: savedMessage.status,
            provider: savedMessage.provider,
        });

        if (result.status === "delivered") {
          await dispatchSafely("message.delivered", {
            messageId: savedMessage.id,
            channel: savedMessage.channel,
            status: savedMessage.status,
            provider: savedMessage.provider,
          });
        }

        return reply.status(201).send({
          id: savedMessage.id,
          status: savedMessage.status,
          channel: savedMessage.channel,
          provider: savedMessage.provider,
        });



      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to send message",
        });
      }
    }
  );
}