import { type FastifyInstance } from "fastify";
import {
  SandboxProvider,
  type SandboxChannel,
  type SandboxSimulation,
} from "../providers/sandbox.js";
import { authenticateApiKey } from "../middleware/apiKey.js";
import { writeLog } from "../lib/logging.js";

export async function sandboxRoutes(
  app: FastifyInstance
) {
  app.post(
    "/v1/sandbox/test",
    {
      preHandler: authenticateApiKey,
      schema: {
        body: {
          type: "object",
          required: ["channel", "recipient", "message", "simulation"],
          properties: {
            channel: { type: "string", enum: ["email", "telegram"] },
            recipient: { type: "string", minLength: 1 },
            message: { type: "string", minLength: 1 },
            simulation: {
              type: "string",
              enum: ["success", "failure", "timeout"],
            },
          },
        },
      },
    },
    async (request, reply) => {
      try {
        const body = request.body as {
          channel: SandboxChannel;
          recipient: string;
          message: string;
          simulation: SandboxSimulation;
        };

        if (
          !body.channel ||
          !body.recipient ||
          !body.message ||
          !body.simulation
        ) {
          return reply.status(400).send({
            error:
              "channel, recipient, message and simulation are required",
          });
        }

        if (
          body.channel !== "email" &&
          body.channel !== "telegram"
        ) {
          return reply.status(400).send({
            error:
              "Supported sandbox channels are email and telegram",
          });
        }

        if (
          body.simulation !== "success" &&
          body.simulation !== "failure" &&
          body.simulation !== "timeout"
        ) {
          return reply.status(400).send({
            error:
              "Simulation must be success, failure or timeout",
          });
        }

        if (!request.project) {
          return reply.status(401).send({
            error: "Project not found",
          });
        }

        const provider =
          new SandboxProvider();

        const result =
          await provider.send({
            channel: body.channel,
            recipient: body.recipient,
            message: body.message,
            simulation: body.simulation,
          });

        await writeLog({
          level:
            result.status === "failed"
              ? "error"
              : result.status === "timeout"
                ? "warn"
                : "info",
          category: "provider",
          action: "sandbox-test",
          message:
            `Sandbox provider test completed with status "${result.status}"`,
          projectId: request.project.id,
          method: request.method,
          path: "/v1/sandbox/test",
          metadata: {
            channel: body.channel,
            provider: result.provider,
            simulation: body.simulation,
          },
        });

        return reply.send({
          ...result,
          projectId: request.project.id,
        });
      } catch (error) {
        app.log.error(error);

        return reply.status(500).send({
          error:
            "Failed to execute sandbox test",
        });
      }
    }
  );
}