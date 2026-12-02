import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from "@nestjs/swagger";
import { cleanupOpenApiDoc } from "nestjs-zod";
import { AppModule } from "./app.module";

export async function createApp(): Promise<{ app: INestApplication; doc: OpenAPIObject }> {
  const app = await NestFactory.create(AppModule, { logger: ["error", "warn"] });
  app.setGlobalPrefix("api");
  const config = new DocumentBuilder().setTitle("AREA").setVersion("0.0.0").build();
  const doc = cleanupOpenApiDoc(
    SwaggerModule.createDocument(app, config, {
      // operationId = method name, so Orval emits `register`, not `authControllerRegister`.
      operationIdFactory: (_controllerKey, methodKey) => methodKey,
    }),
  );
  SwaggerModule.setup("api/docs", app, doc, { jsonDocumentUrl: "api/openapi.json" });
  return { app, doc };
}
