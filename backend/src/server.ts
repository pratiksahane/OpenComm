import Fastify from "fastify";
import dotenv from "dotenv";
import { projectRoutes } from "./routes/projects.js";
import { messageRoutes } from "./routes/messages.js";
import { sandboxRoutes } from "./routes/sandbox.js";
import { eventRoutes } from "./routes/events.js";
import { otpRoutes } from "./routes/otp.js";
import { apiKeyRoutes } from "./routes/apiKeys.js";
import { webhookRoutes } from "./routes/webhooks.js";
import { logRoutes } from "./routes/logs.js";
import { writeLog } from "./lib/logging.js";
import { settingsRoutes } from "./routes/settings.js";
import swagger from "@fastify/swagger";
import swaggerUI from "@fastify/swagger-ui";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import { authRoutes } from "./routes/auth.js";

dotenv.config();

const app = Fastify({
  logger: true,
});

const requestStartTimes = new WeakMap<object, number>();

app.addHook("onRequest", async (request) => {
  requestStartTimes.set(request, Date.now());
});

app.addHook("onResponse", async (request, reply) => {
  const [path] = request.url.split("?");

  if (!path?.startsWith("/v1/")) {
    return;
  }

  const route = request.routeOptions.url ?? path;
  const statusCode = reply.statusCode;
  const authenticationFailed = statusCode === 401 && !request.project;
  const category =
    authenticationFailed
      ? "authentication"
      : path.startsWith("/v1/messages")
        ? "message"
        : path.startsWith("/v1/otp")
          ? "otp"
          : path.startsWith("/v1/webhooks")
            ? "webhook"
            : path.startsWith("/v1/events")
              ? "event"
              : path.startsWith("/v1/sandbox")
                ? "provider"
                : path.startsWith("/v1/projects") ||
                    path.startsWith("/v1/api-keys") ||
                    path.startsWith("/v1/logs")
                  ? "administration"
                  : "api";

  await writeLog({
    level: statusCode >= 500 ? "error" : statusCode >= 400 ? "warn" : "info",
    category,
    action: `${request.method} ${route}`,
    message: authenticationFailed
      ? "Authentication failed"
      : `API request completed with HTTP ${statusCode}`,
    ...(request.project ? { projectId: request.project.id } : {}),
    method: request.method,
    path,
    statusCode,
    durationMs: Math.max(
      0,
      Date.now() - (requestStartTimes.get(request) ?? Date.now())
    ),
    metadata: { route },
  });
});

app.register(cors, {
  origin: [
    "http://localhost:5173",
    "https://opencomm-nmxx.onrender.com",
  ],
  credentials: true, // Allow cookies to be sent
  allowedHeaders: ["Content-Type", "Authorization", "X-OpenComm-Project-Id"],
  methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
});

app.get("/health", async () => {
  return {
    status: "ok",
    service: "OpenComm API",
  };
});


await app.register(swagger, {
  openapi: {
    info: {
      title: "OpenComm API",
      description:
        "A unified API for sending messages, managing OTPs, configuring providers, and receiving webhook events.",
      version: "1.0.0",
    },
    servers: [
      {
        url: "https://opencomm-nmxx.onrender.com",
        description: "OpenComm API",
      },
    ],
    tags: [
      { name: "Health", description: "API health checks" },
      { name: "Projects", description: "Project management" },
      { name: "API Keys", description: "API key management" },
      { name: "Messages", description: "Send and inspect messages" },
      { name: "OTP", description: "One-time password operations" },
      { name: "Sandbox", description: "Test provider behavior" },
      { name: "Events", description: "Event management" },
      { name: "Webhooks", description: "Webhook configuration and deliveries" },
      { name: "Logs", description: "Project logs" },
      { name: "Settings", description: "Provider configuration" },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "API Key",
          description:
            "Paste your OpenComm project API key only. Swagger UI adds the Bearer prefix.",
        },
      },
    },
  },
  transform: ({ schema, url }) => ({
    schema: url.startsWith("/v1/")
      ? { ...schema, security: [{ bearerAuth: [] }] }
      : schema,
    url,
  }),
});

await app.register(swaggerUI, {
  routePrefix: "/docs",
  uiConfig: {
    docExpansion: "list",
    deepLinking: true,
  },
});

app.register(projectRoutes);
app.register(messageRoutes);
app.register(sandboxRoutes);
app.register(apiKeyRoutes);
await app.register(eventRoutes);
await app.register(otpRoutes);
await app.register(webhookRoutes);
await app.register(logRoutes);
await app.register(settingsRoutes);
await app.register(cookie);
await app.register(authRoutes);

const PORT = Number(process.env.PORT) || 3000;

app.listen({ port: PORT, host: "0.0.0.0" })
  .then(() => {
    console.log(`OpenComm API running on port ${PORT}`);
  })
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });