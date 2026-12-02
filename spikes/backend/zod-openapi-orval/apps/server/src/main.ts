import { createApp } from "./app";

async function bootstrap(): Promise<void> {
  const port = Number(process.env.PORT ?? 8080);
  const { app } = await createApp();
  await app.listen(port);
  console.log(`listening on :${port}`);
}

void bootstrap();
