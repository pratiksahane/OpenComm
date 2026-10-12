
import type { FastifyInstance } from "fastify";
import { prisma } from "../lib/prisma.js";
import { authenticateApiKey } from "../middleware/apiKey.js";
import {
  encryptCredential,
} from "../lib/credentialEncryption.js";

export async function settingsRoutes(app: FastifyInstance) {
  app.get(
    "/v1/settings/providers",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      const project = request.project;
      if (!project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const configs = await prisma.providerConfig.findMany({
        where: { projectId: project.id },
      });

      return {
        providers: configs.map((config) => ({
          channel: config.channel,
          enabled: config.enabled,
          emailProvider: config.emailProvider,
          senderEmail: config.senderEmail,
          senderName: config.senderName,
          smtpHost: config.smtpHost,
          smtpPort: config.smtpPort,
          smtpSecure: config.smtpSecure,
          smtpUsername: config.smtpUsername,
          // Only indicate whether a secret has been saved.
          hasPassword: Boolean(config.smtpPasswordEncrypted),
          hasResendApiKey: Boolean(config.resendApiKeyEncrypted),
          hasBotToken: Boolean(config.telegramBotTokenEncrypted),
        })),
      };
    }
  );

  app.put(
    "/v1/settings/providers/:channel",
    {
      preHandler: authenticateApiKey,
      schema: {
        params: {
          type: "object",
          required: ["channel"],
          properties: {
            channel: { type: "string", enum: ["email", "telegram"] },
          },
        },
        body: {
          type: "object",
          required: ["enabled"],
          properties: {
            enabled: { type: "boolean" },
            emailProvider: { type: "string", enum: ["smtp", "resend"] },
            senderEmail: { type: "string" },
            senderName: { type: "string" },
            smtpHost: { type: "string" },
            smtpPort: {
              anyOf: [
                { type: "integer", minimum: 1, maximum: 65535 },
                { type: "string", pattern: "^\\d+$" },
              ],
            },
            smtpSecure: { type: "boolean" },
            smtpUsername: { type: "string" },
            smtpPassword: { type: "string" },
            resendApiKey: { type: "string" },
            botToken: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const project = request.project;
      if (!project) {
        return reply.status(401).send({ error: "Project not found" });
      }

      const { channel } = request.params as { channel: string };
      const body = request.body as Record<string, unknown>;

      if (channel !== "email" && channel !== "telegram") {
        return reply.status(400).send({
          error: "Channel must be email or telegram",
        });
      }

      if (typeof body.enabled !== "boolean") {
        return reply.status(400).send({
          error: "enabled must be a boolean",
        });
      }

      const existing = await prisma.providerConfig.findUnique({
        where: {
          projectId_channel: {
            projectId: project.id,
            channel,
          },
        },
      });

      let data: Record<string, unknown>;

      if (channel === "email") {
        const emailProvider =
          body.emailProvider === undefined ? "smtp" : body.emailProvider;
        const senderEmail = body.senderEmail;
        const resendApiKey = body.resendApiKey;

        if (emailProvider !== "smtp" && emailProvider !== "resend") {
          return reply.status(400).send({
            error: "Email provider must be smtp or resend",
          });
        }

        if (body.enabled && emailProvider === "resend") {
          const hasNewResendApiKey =
            typeof resendApiKey === "string" && Boolean(resendApiKey.trim());
          if (
            typeof senderEmail !== "string" ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail) ||
            (!hasNewResendApiKey && !existing?.resendApiKeyEncrypted)
          ) {
            return reply.status(400).send({
              error: "Enabled Resend settings require a valid senderEmail and API key",
            });
          }
        }

        if (body.enabled && emailProvider === "smtp") {
          const smtpHost = body.smtpHost;
          const smtpPort = Number(body.smtpPort);
          const smtpUsername = body.smtpUsername;
          const smtpPassword = body.smtpPassword;

          if (
            typeof senderEmail !== "string" ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail) ||
            typeof smtpHost !== "string" ||
            !smtpHost.trim() ||
            !Number.isInteger(smtpPort) ||
            smtpPort < 1 ||
            smtpPort > 65535 ||
            typeof smtpUsername !== "string" ||
            !smtpUsername.trim() ||
            (typeof smtpPassword !== "string" &&
              !existing?.smtpPasswordEncrypted)
          ) {
            return reply.status(400).send({
              error: "Enabled SMTP settings require a valid senderEmail, smtpHost, smtpPort, smtpUsername and smtpPassword",
            });
          }
        }

        data = {
          enabled: body.enabled,
          emailProvider,
          senderEmail:
            typeof senderEmail === "string" ? senderEmail.trim() : null,
          senderName:
            typeof body.senderName === "string"
              ? body.senderName.trim()
              : null,
        };

        if (emailProvider === "smtp") {
          const smtpHost = body.smtpHost;
          const smtpPort = Number(body.smtpPort);
          const smtpUsername = body.smtpUsername;
          const smtpPassword = body.smtpPassword;

          data.smtpHost =
            typeof smtpHost === "string" ? smtpHost.trim() : null;
          data.smtpPort = Number.isInteger(smtpPort) ? smtpPort : null;
          data.smtpSecure = body.smtpSecure === true;
          data.smtpUsername =
            typeof smtpUsername === "string"
              ? smtpUsername.trim()
              : null;

          // Blank password means retain the existing saved password.
          if (typeof smtpPassword === "string" && smtpPassword.length > 0) {
            if (smtpPassword.length > 1024) {
              return reply.status(400).send({
                error: "SMTP password is too long",
              });
            }
            data.smtpPasswordEncrypted = encryptCredential(smtpPassword);
          }
        }

        if (emailProvider === "resend") {
          if (
            typeof resendApiKey === "string" &&
            resendApiKey.trim().length > 0
          ) {
            if (resendApiKey.length > 1024) {
              return reply.status(400).send({
                error: "Resend API key is too long",
              });
            }
            data.resendApiKeyEncrypted = encryptCredential(resendApiKey.trim());
          }
        }
      } else {
        const botToken = body.botToken;

        if (
          body.enabled &&
          typeof botToken !== "string" &&
          !existing?.telegramBotTokenEncrypted
        ) {
          return reply.status(400).send({
            error: "An enabled Telegram configuration requires a bot token",
          });
        }

        data = { enabled: body.enabled };

        if (typeof botToken === "string" && botToken.length > 0) {
          if (botToken.length > 1024) {
            return reply.status(400).send({
              error: "Telegram bot token is too long",
            });
          }
          data.telegramBotTokenEncrypted = encryptCredential(botToken);
        }
      }

      const config = await prisma.providerConfig.upsert({
        where: {
          projectId_channel: {
            projectId: project.id,
            channel,
          },
        },
        create: {
          projectId: project.id,
          channel,
          ...data,
        } as never,
        update: data as never,
      });

      return reply.send({
        success: true,
        channel: config.channel,
        enabled: config.enabled,
      });
    }
  );
}
