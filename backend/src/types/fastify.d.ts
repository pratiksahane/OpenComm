import type { Project } from "@prisma/client";

declare module "fastify" {
  interface FastifyRequest {
    project?: Project;
  }
}

declare module "fastify" {
  interface FastifyRequest {
    user?: User;
  }
}