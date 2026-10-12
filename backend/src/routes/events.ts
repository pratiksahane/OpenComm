import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { authenticateApiKey } from "../middleware/apiKey.js";

import { MockProvider } from "../providers/mock.js";
import { EmailProvider } from "../providers/email.js";
import { TelegramProvider } from "../providers/telegram.js";
import { dispatchWebhookEvent } from "../services/webhookServices.js";
import { writeLog } from "../lib/logging.js";
import { decryptCredential } from "../lib/credentialEncryption.js";

type RegisteredChannel = {
  channel: "email" | "telegram" | "mock";
};

type TriggerData = Record<string, unknown>;

type ProviderResult = {
  status: string;
  provider: string;
  error?: string;
};

export async function eventRoutes(app: FastifyInstance) {
  /*
   * ============================================================
   * REGISTER EVENT
   *
   * POST /v1/events/register
   *
   * This creates the event rule.
   * It DOES NOT send any message.
   * ============================================================
   */

  app.post(
    "/v1/events/register",
    {
      preHandler: authenticateApiKey,
      schema: {
        body: {
          type: "object",
          required: ["event", "message", "channels"],
          properties: {
            event: { type: "string", minLength: 1 },
            message: { type: "string", minLength: 1 },
            channels: {
              type: "array",
              minItems: 1,
              items: {
                type: "object",
                required: ["channel"],
                properties: {
                  channel: {
                    type: "string",
                    enum: ["email", "telegram", "mock"],
                  },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const body = request.body as {
          event: string;
          message: string;
          channels: RegisteredChannel[];
        };

        if (!body.event || !body.event.trim()) {
          return reply.status(400).send({
            error: "event is required",
          });
        }

        if (!body.message || !body.message.trim()) {
          return reply.status(400).send({
            error: "message is required",
          });
        }

        if (
          !Array.isArray(body.channels) ||
          body.channels.length === 0
        ) {
          return reply.status(400).send({
            error: "At least one channel is required",
          });
        }

        for (const item of body.channels) {
          if (
            item.channel !== "email" &&
            item.channel !== "telegram" &&
            item.channel !== "mock"
          ) {
            return reply.status(400).send({
              error:
                "Supported channels are email, telegram and mock",
            });
          }
        }

        // Prevent duplicate event registration
        const existingEvent = await prisma.event.findFirst({
          where: {
            projectId: request.project.id,
            event: body.event.trim(),
          },
        });

        if (existingEvent) {
          return reply.status(409).send({
            error: `Event '${body.event}' is already registered`,
          });
        }

        const event = await prisma.event.create({
          data: {
            event: body.event.trim(),
            message: body.message.trim(),
            channels: body.channels,
            status: "active",
            projectId: request.project.id,
          },
        });


        return reply.status(201).send({
          id: event.id,
          event: event.event,
          message: event.message,
          channels: event.channels,
          status: event.status,
          createdAt: event.createdAt,
        });
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to register event",
        });
      }
    }
  );

  /*
   * ============================================================
   * GET REGISTERED EVENTS
   *
   * GET /v1/events
   * ============================================================
   */

  app.get(
    "/v1/events",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      try {
        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const events = await prisma.event.findMany({
          where: {
            projectId: request.project.id,
          },
          include: {
            messages: {
              orderBy: {
                createdAt: "desc",
              },
            },
          },
          orderBy: {
            createdAt: "desc",
          },
        });

        return reply.send(events);
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to fetch events",
        });
      }
    }
  );

  /*
   * ============================================================
   * TRIGGER EVENT
   *
   * POST /v1/events/trigger
   *
   * This is what the FOOD DELIVERY APP will call.
   *
   * Example:
   *
   * {
   *   "event": "delivery.completed",
   *   "data": {
   *     "orderId": "FD1024",
   *     "customerName": "Pratik",
   *     "email": "customer@gmail.com",
   *     "telegramChatId": "123456789"
   *   }
   * }
   * ============================================================
   */

  app.post(
    "/v1/events/trigger",
    {
      preHandler: authenticateApiKey,
      schema: {
        body: {
          type: "object",
          required: ["event", "data"],
          properties: {
            event: { type: "string", minLength: 1 },
            data: {
              type: "object",
              additionalProperties: true,
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const body = request.body as {
          event: string;
          data: TriggerData;
        };

        if (!body.event || !body.event.trim()) {
          return reply.status(400).send({
            error: "event is required",
          });
        }

        if (
          !body.data ||
          typeof body.data !== "object" ||
          Array.isArray(body.data)
        ) {
          return reply.status(400).send({
            error: "data is required",
          });
        }

        // Find registered event
        const registeredEvent = await prisma.event.findFirst({
          where: {
            projectId: request.project.id,
            event: body.event.trim(),
            status: "active",
          },
        });

        if (!registeredEvent) {
          return reply.status(404).send({
            error: `Event '${body.event}' is not registered`,
          });
        }

        const templateParameters = [
          ...registeredEvent.message.matchAll(
            /{{\s*([a-zA-Z0-9_]+)\s*}}/g
          ),
        ]
          .map((match) => match[1])
          .filter((parameter): parameter is string => parameter !== undefined);
        const missingParameters = [
          ...new Set(
            templateParameters.filter((parameter) => {
              const value = body.data[parameter];
              return (
                value === undefined ||
                value === null ||
                (typeof value === "string" && !value.trim())
              );
            })
          ),
        ];

        if (missingParameters.length > 0) {
          return reply.status(400).send({
            error: `Missing template parameters: ${missingParameters.join(", ")}`,
          });
        }

        const registeredChannels =
          registeredEvent.channels as unknown as RegisteredChannel[];

        /*
         * Replace template variables.
         *
         * Example:
         *
         * {{customerName}}
         * {{orderId}}
         */

        const finalMessage = registeredEvent.message.replace(
          /{{\s*([a-zA-Z0-9_]+)\s*}}/g,
          (_placeholder, parameter: string) => String(body.data[parameter])
        );

        const results: Array<{
          messageId?: string;
          channel: string;
          recipient: string;
          status: string;
          provider: string | null;
          error?: string;
        }> = [];

        /*
         * Process each registered channel.
         */

        for (const item of registeredChannels) {
          let recipient: string | undefined;

          if (item.channel === "email") {
            if (typeof body.data.email === "string") {
              recipient = body.data.email;
            }
          }

          if (item.channel === "telegram") {
            if (typeof body.data.telegramChatId === "string") {
              recipient = body.data.telegramChatId;
            }
          }

          if (item.channel === "mock") {
            if (typeof body.data.recipient === "string") {
              recipient = body.data.recipient;
            }
          }

          /*
           * Required recipient wasn't supplied.
           */

          if (!recipient) {
            results.push({
              channel: item.channel,
              recipient: "",
              status: "failed",
              provider: null,
              error:
                item.channel === "email"
                  ? "data.email is required"
                  : item.channel === "telegram"
                    ? "data.telegramChatId is required"
                    : "data.recipient is required",
            });

            continue;
          }

          let result: ProviderResult | undefined;

          /*
           * EMAIL
           */

          if (item.channel === "email") {
            const config = await prisma.providerConfig.findUnique({
              where: {
                projectId_channel: {
                  projectId: request.project.id,
                  channel: "email",
                },
              },
            });

            if (
              !config?.enabled ||
              !config.senderEmail ||
              !config.smtpHost ||
              !config.smtpPort ||
              !config.smtpUsername ||
              !config.smtpPasswordEncrypted
            ) {
              results.push({
                channel: item.channel,
                recipient,
                status: "failed",
                provider: "smtp",
                error: config?.enabled
                  ? "Email configuration is incomplete. Check Settings."
                  : "Email is not configured for this project. Configure it in Settings.",
              });
              continue;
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
              recipient,
              message: finalMessage,
            });
          }

          /*
           * TELEGRAM
           */

          if (item.channel === "telegram") {
             const config = await prisma.providerConfig.findUnique({
               where: {
                 projectId_channel: {
                   projectId: request.project.id,
                   channel: "telegram",
                 },
               },
             });

             if (!config?.enabled || !config.telegramBotTokenEncrypted) {
               results.push({
                 channel: item.channel,
                 recipient,
                 status: "failed",
                 provider: "telegram",
                 error:
                   "Telegram is not configured for this project. Configure it in Settings.",
               });
               continue;
             }

             const provider = new TelegramProvider({
               botToken: decryptCredential(config.telegramBotTokenEncrypted),
             });

             result = await provider.send({
              recipient,
              message: finalMessage,
            });
          }

          /*
           * MOCK
           */

          if (item.channel === "mock") {
            const provider = new MockProvider();

            result = await provider.send({
              recipient,
              message: finalMessage,
            });
          }

          if (!result) {
            results.push({
              channel: item.channel,
              recipient,
              status: "failed",
              provider: null,
              error: "No provider result",
            });

            continue;
          }

          await writeLog({
            level: result.status === "failed" ? "error" : "info",
            category: "provider",
            action: "send-event-message",
            message:
              result.status === "failed"
                ? "Provider failed to send an event message"
                : "Provider accepted an event message",
            projectId: request.project.id,
            method: request.method,
            path: "/v1/events/trigger",
            metadata: {
              channel: item.channel,
              provider: result.provider,
              event: registeredEvent.event,
            },
          });

          /*
           * Save the actual message generated by the trigger.
           */

          const savedMessage = await prisma.message.create({
            data: {
              channel: item.channel,
              recipient,
              message: finalMessage,
              status: result.status,
              provider: result.provider,
              projectId: request.project.id,
              eventId: registeredEvent.id,
            },
          });

          const webhookData = {
            messageId: savedMessage.id,
            channel: savedMessage.channel,
            status: savedMessage.status,
            provider: savedMessage.provider,
            eventName: registeredEvent.event,
          };
          const dispatchSafely = async (event: string) => {
            try {
              await dispatchWebhookEvent({
                projectId: request.project!.id,
                event,
                data: webhookData,
              });
            } catch (error) {
              app.log.error(
                { err: error, event, messageId: savedMessage.id },
                "Failed to dispatch webhook for triggered message"
              );
            }
          };

          await dispatchSafely("message.created");
          if (result.status === "failed") {
            await dispatchSafely("message.failed");
          } else {
            await dispatchSafely("message.sent");
            if (result.status === "delivered") {
              await dispatchSafely("message.delivered");
            }
          }

          const messageResult: {
            messageId?: string;
            channel: string;
            recipient: string;
            status: string;
            provider: string | null;
            error?: string;
          } = {
            messageId: savedMessage.id,
            channel: item.channel,
            recipient,
            status: result.status,
            provider: result.provider,
          };

          if (result.error) {
            messageResult.error = result.error;
          }

          results.push(messageResult);
        }

        /*
         * Determine overall trigger status.
         */

        const hasFailed = results.some(
          (result) => result.status === "failed"
        );

        const allFailed =
          results.length > 0 &&
          results.every(
            (result) => result.status === "failed"
          );

        let triggerStatus = "sent";

        if (allFailed) {
          triggerStatus = "failed";
        } else if (hasFailed) {
          triggerStatus = "partial";
        }

        try {
          await dispatchWebhookEvent({
            projectId: request.project.id,
            event: registeredEvent.event,
            data: body.data,
          });
        } catch (error) {
          app.log.error(
            { err: error, event: registeredEvent.event },
            "Failed to dispatch webhook for triggered event"
          );
        }

        return reply.status(201).send({
          eventId: registeredEvent.id,
          event: registeredEvent.event,
          status: triggerStatus,
          message: finalMessage,
          messages: results,
        });
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error: "Failed to trigger event",
        });
      }
    }
  );
}