import { randomUUID } from "node:crypto";
import { MongoClient, MongoServerError } from "mongodb";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

type SpikeRow = {
  label: string;
  dedup_key: string;
  payload: Record<string, unknown>;
  created_at: Date;
};

const client = new MongoClient(databaseUrl, { serverSelectionTimeoutMS: 5000 });
await client.connect();
try {
  // Database name comes from the DATABASE_URL path.
  const rows = client.db().collection<SpikeRow>("spike_rows");

  // 1. Insert one document, then read it back.
  const dedupKey = randomUUID();
  const inserted = await rows.insertOne({
    label: "hello",
    dedup_key: dedupKey,
    payload: { source: "spike" },
    created_at: new Date(),
  });
  const read = await rows.findOne({ _id: inserted.insertedId });
  if (!read || read.label !== "hello" || read.dedup_key !== dedupKey) {
    throw new Error(`read-back mismatch: ${JSON.stringify(read)}`);
  }
  console.log("round-trip ok:", JSON.stringify(read));

  // 2. The unique index rejects the same occurrence twice.
  await expectServerError("duplicate dedup_key", 11000, () =>
    rows.insertOne({ label: "dup", dedup_key: dedupKey, payload: {}, created_at: new Date() }),
  );

  // 3. The schema validator rejects a document missing required fields.
  await expectServerError("schema validator", 121, () =>
    rows.insertOne({ label: "invalid" } as unknown as SpikeRow),
  );
} finally {
  await client.close();
}

async function expectServerError(what: string, code: number, op: () => Promise<unknown>) {
  try {
    await op();
  } catch (err) {
    if (err instanceof MongoServerError && err.code === code) {
      console.log(`${what} rejected as expected (code ${code})`);
      return;
    }
    throw err;
  }
  throw new Error(`${what} was NOT rejected`);
}
