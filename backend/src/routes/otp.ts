import type { FastifyInstance } from "fastify";

import { prisma } from "../lib/prisma.js";
import { authenticateApiKey } from "../middleware/apiKey.js";

import {
  createEmailProvider,
  getEmailConfigurationError,
  type EmailSender,
} from "../providers/email.js";
import { TelegramProvider } from "../providers/telegram.js";
import { decryptCredential } from "../lib/credentialEncryption.js";

import { dispatchWebhookEvent } from "../services/webhookServices.js";
import { writeLog } from "../lib/logging.js";

import {
  generateOtp,
  hashOtp,
  verifyOtpHash,
} from "../services/otp.js";

type OtpChannel = "email" | "telegram";

// Dispatch webhook events without breaking the OTP endpoint.
async function dispatchOtpWebhookSafely(
  app: FastifyInstance,
  projectId: string,
  event: string,
  data: Record<string, unknown>
): Promise<void> {
  try {
    await dispatchWebhookEvent({
      projectId,
      event,
      data,
    });
  } catch (error) {
    app.log.error(
      { err: error, event },
      "Failed to dispatch OTP webhook"
    );
  }
}

export async function otpRoutes(app: FastifyInstance) {
  app.get(
    "/v1/otp/count",
    { preHandler: authenticateApiKey },
    async (request, reply) => {
      try {
        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const count = await prisma.otp.count({
          where: {
            projectId: request.project.id,
          },
        });

        return reply.send({ count });
      } catch (error) {
        app.log.error({ err: error }, "Failed to fetch OTP count");

        return reply.status(500).send({
          error: "Failed to fetch OTP count",
        });
      }
    }
  );

  // =========================================================
  // SEND OTP
  // POST /v1/otp/send
  // =========================================================

  app.post(
    "/v1/otp/send",
    {
      preHandler: authenticateApiKey,
      schema: {
        body: {
          type: "object",
          required: ["channel", "recipient"],
          properties: {
            channel: { type: "string", enum: ["email", "telegram"] },
            recipient: { type: "string", minLength: 1 },
            length: { type: "integer", minimum: 4, maximum: 8 },
            expiryMinutes: { type: "integer", minimum: 1, maximum: 30 },
            maxAttempts: { type: "integer", minimum: 1, maximum: 10 },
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
          channel: OtpChannel;
          recipient: string;
          length?: number;
          expiryMinutes?: number;
          maxAttempts?: number;
        };

        if (
          !body.channel ||
          typeof body.recipient !== "string" ||
          !body.recipient.trim()
        ) {
          return reply.status(400).send({
            error: "channel and recipient are required",
          });
        }

        if (
          body.channel !== "email" &&
          body.channel !== "telegram"
        ) {
          return reply.status(400).send({
            error: "Supported channels are email and telegram",
          });
        }

        const length = body.length ?? 5;
        const expiryMinutes = body.expiryMinutes ?? 5;
        const maxAttempts = body.maxAttempts ?? 3;

        if (
          !Number.isInteger(length) ||
          length < 4 ||
          length > 8
        ) {
          return reply.status(400).send({
            error: "OTP length must be an integer between 4 and 8",
          });
        }

        if (
          !Number.isInteger(expiryMinutes) ||
          expiryMinutes < 1 ||
          expiryMinutes > 30
        ) {
          return reply.status(400).send({
            error: "OTP expiry must be between 1 and 30 minutes",
          });
        }

        if (
          !Number.isInteger(maxAttempts) ||
          maxAttempts < 1 ||
          maxAttempts > 10
        ) {
          return reply.status(400).send({
            error: "Maximum attempts must be between 1 and 10",
          });
        }

        const config = await prisma.providerConfig.findUnique({
          where: {
            projectId_channel: {
              projectId: request.project.id,
              channel: body.channel,
            },
          },
        });

        let provider: EmailSender | TelegramProvider;
        if (body.channel === "email") {
          const emailConfigurationError =
            getEmailConfigurationError(config);
          if (!config || emailConfigurationError) {
            return reply.status(400).send({
              error:
                emailConfigurationError ??
                "Email is not configured for this project. Configure it in Settings.",
            });
          }

          provider = createEmailProvider(config);
        } else {
          if (!config?.enabled || !config.telegramBotTokenEncrypted) {
            return reply.status(400).send({
              error:
                "Telegram is not configured for this project. Configure it in Settings.",
            });
          }

          provider = new TelegramProvider({
            botToken: decryptCredential(config.telegramBotTokenEncrypted),
          });
        }

        const otp = generateOtp(length);
        const otpHash = hashOtp(otp);

        const expiresAt = new Date(
          Date.now() + expiryMinutes * 60 * 1000
        );

        const savedOtp = await prisma.otp.create({
          data: {
            recipient: body.recipient.trim(),
            channel: body.channel,
            otpHash,
            expiresAt,
            maxAttempts,
            projectId: request.project.id,
          },
        });

        // Event 1: OTP record created.
        await dispatchOtpWebhookSafely(
          app,
          request.project.id,
          "otp.created",
          {
            otpId: savedOtp.id,
            channel: body.channel,
            expiresAt: savedOtp.expiresAt.toISOString(),
          }
        );

        const message =
          `Your OpenComm verification code is ${otp}. ` +
          `It expires in ${expiryMinutes} minutes.`;

        const result = await provider.send({
          recipient: body.recipient.trim(),
          message,
        });

        await writeLog({
          level: result.status === "failed" ? "error" : "info",
          category: "provider",
          action: "send-otp",
          message:
            result.status === "failed"
              ? "Provider failed to send an OTP"
              : "Provider accepted an OTP",
          projectId: request.project.id,
          method: request.method,
          path: "/v1/otp/send",
          metadata: {
            channel: body.channel,
            provider: result.provider,
          },
        });

        // Event 2: OTP provider failed to send the message.
        if (result.status === "failed") {
          await prisma.otp.update({
            where: {
              id: savedOtp.id,
            },
            data: {
              status: "failed",
            },
          });

          await dispatchOtpWebhookSafely(
            app,
            request.project.id,
            "otp.failed",
            {
              otpId: savedOtp.id,
              channel: body.channel,
              status: "failed",
              provider: result.provider,
              error: result.error || "OTP provider failed",
            }
          );

          return reply.status(502).send({
            id: savedOtp.id,
            status: "failed",
            channel: body.channel,
            provider: result.provider,
            error: result.error || "OTP provider failed",
          });
        }

        // Event 3: Provider successfully sent the OTP.
        await dispatchOtpWebhookSafely(
          app,
          request.project.id,
          "otp.sent",
          {
            otpId: savedOtp.id,
            channel: body.channel,
            status: "sent",
            expiresAt: savedOtp.expiresAt.toISOString(),
          }
        );

        return reply.status(201).send({
          id: savedOtp.id,
          status: "sent",
          channel: body.channel,
          expiresAt: savedOtp.expiresAt,
          maxAttempts: savedOtp.maxAttempts,
        });
      } catch (error) {
        app.log.error(
          { err: error },
          "Failed to send OTP"
        );

        return reply.status(500).send({
          error: "Failed to send OTP",
        });
      }
    }
  );

  // =========================================================
  // VERIFY OTP
  // POST /v1/otp/verify
  // =========================================================

  app.post(
    "/v1/otp/verify",
    {
      preHandler: authenticateApiKey,
      schema: {
        body: {
          type: "object",
          required: ["otpId", "otp"],
          properties: {
            otpId: { type: "string", minLength: 1 },
            otp: { type: "string", minLength: 1 },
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
          otpId: string;
          otp: string;
        };

        if (
          typeof body.otpId !== "string" ||
          !body.otpId.trim() ||
          typeof body.otp !== "string" ||
          !body.otp.trim()
        ) {
          return reply.status(400).send({
            error: "otpId and otp are required",
          });
        }

        const otpRecord = await prisma.otp.findFirst({
          where: {
            id: body.otpId,
            projectId: request.project.id,
          },
        });

        if (!otpRecord) {
          return reply.status(404).send({
            error: "OTP not found",
          });
        }

        // Prevent reuse of a verified OTP.
        if (
          otpRecord.status === "verified" ||
          otpRecord.usedAt
        ) {
          return reply.status(400).send({
            error: "OTP has already been used",
          });
        }

        // Block OTPs whose verification attempts are exhausted.
        if (otpRecord.status === "locked") {
          return reply.status(400).send({
            error: "OTP verification attempts exceeded",
          });
        }

        // A provider failure means this OTP was not sent successfully.
        if (otpRecord.status === "failed") {
          return reply.status(400).send({
            error: "OTP was not successfully sent",
          });
        }

        // Check expiry.
        if (new Date() > otpRecord.expiresAt) {
          await prisma.otp.update({
            where: {
              id: otpRecord.id,
            },
            data: {
              status: "expired",
            },
          });

          return reply.status(400).send({
            error: "OTP has expired",
          });
        }

        // Enforce the attempt limit.
        if (otpRecord.attempts >= otpRecord.maxAttempts) {
          await prisma.otp.update({
            where: {
              id: otpRecord.id,
            },
            data: {
              status: "locked",
            },
          });

          return reply.status(400).send({
            error: "Maximum OTP attempts exceeded",
          });
        }

        // Compare the supplied OTP with the stored hash.
        const isValid = verifyOtpHash(
          body.otp,
          otpRecord.otpHash
        );

        // Event 4: Incorrect OTP entered.
        if (!isValid) {
          const newAttempts = otpRecord.attempts + 1;

          const newStatus =
            newAttempts >= otpRecord.maxAttempts
              ? "locked"
              : "pending";

          await prisma.otp.update({
            where: {
              id: otpRecord.id,
            },
            data: {
              attempts: newAttempts,
              status: newStatus,
            },
          });

          await dispatchOtpWebhookSafely(
            app,
            request.project.id,
            "otp.failed_verification",
            {
              otpId: otpRecord.id,
              channel: otpRecord.channel,
              attempts: newAttempts,
              attemptsRemaining: Math.max(
                otpRecord.maxAttempts - newAttempts,
                0
              ),
              status: newStatus,
            }
          );

          return reply.status(400).send({
            error: "Invalid OTP",
            attemptsRemaining: Math.max(
              otpRecord.maxAttempts - newAttempts,
              0
            ),
          });
        }

        // Correct OTP: mark it verified and unusable again.
        const verifiedOtp = await prisma.otp.update({
          where: {
            id: otpRecord.id,
          },
          data: {
            status: "verified",
            usedAt: new Date(),
          },
        });

        // Event 5: OTP verified successfully.
        await dispatchOtpWebhookSafely(
          app,
          request.project.id,
          "otp.verified",
          {
            otpId: verifiedOtp.id,
            channel: verifiedOtp.channel,
            status: "verified",
            verifiedAt: verifiedOtp.usedAt?.toISOString(),
          }
        );

        return reply.send({
          id: verifiedOtp.id,
          status: "verified",
          verified: true,
        });
      } catch (error) {
        app.log.error(
          { err: error },
          "Failed to verify OTP"
        );

        return reply.status(500).send({
          error: "Failed to verify OTP",
        });
      }
    }
  );
}
