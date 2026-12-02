// Bootstraps the app without listening and writes the OpenAPI document to argv[2].
import { writeFileSync } from "node:fs";
import { createApp } from "./app";

async function emit(): Promise<void> {
  const out = process.argv[2];
  if (!out) throw new Error("usage: emit-openapi <out.json>");
  const { app, doc } = await createApp();
  writeFileSync(out, `${JSON.stringify(doc, null, 2)}\n`);
  await app.close();
  console.log(`wrote ${out}`);
}

void emit();
