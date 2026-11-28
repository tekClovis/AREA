import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";

async function bootstrap(): Promise<void> {
  const port = Number(process.env.PORT ?? 8080);
  const app = await NestFactory.create(AppModule);
  await app.listen(port);
  console.log(`listening on :${port}`);
}

void bootstrap();
