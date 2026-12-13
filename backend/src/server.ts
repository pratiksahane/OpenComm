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
import { workflowRoutes } from "./routes/workflows.js";
import {
  startMessageRetryWorker,
  stopMessageRetryWorker,
} from "./services/messageService.js";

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

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:3000",
  process.env.CLIENT_URL,
].filter(Boolean) as string[];

app.register(cors, {
  origin: (origin, cb) => {
    // Allow non-browser requests (mobile apps, curl, server-to-server)
    if (!origin) {
      cb(null, true);
      return;
    }
    // Allow configured origins or any local dev server port
    if (
      allowedOrigins.includes(origin) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
    ) {
      cb(null, true);
      return;
    }
    cb(new Error(`Origin ${origin} not allowed by CORS`), false);
  },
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
        url: "http://localhost:3000",
        description: "Local development server",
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
await app.register(workflowRoutes);

const PORT = Number(process.env.PORT) || 3000;

app.listen({ port: PORT, host: "0.0.0.0" })
  .then(() => {
    console.log(`OpenComm API running on port ${PORT}`);
    startMessageRetryWorker(app.log);
  })
  .catch((error) => {
    app.log.error(error);
    process.exit(1);
  });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    stopMessageRetryWorker();
    void app.close().then(() => process.exit(0));
  });
}