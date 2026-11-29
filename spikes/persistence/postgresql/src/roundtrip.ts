import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
  const inserted = await client.query<{ id: string }>(
    "INSERT INTO spike_rows (label, payload) VALUES ($1, $2) RETURNING id",
    ["hello", { source: "spike" }],
  );
  const id = inserted.rows[0].id;
  const read = await client.query(
    "SELECT id, label, payload, created_at FROM spike_rows WHERE id = $1",
    [id],
  );
  if (read.rowCount !== 1 || read.rows[0].label !== "hello") {
    throw new Error(`read-back mismatch: ${JSON.stringify(read.rows)}`);
  }
  console.log("round-trip ok:", JSON.stringify(read.rows[0]));
} finally {
  await client.end();
}
