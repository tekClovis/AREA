import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { fromDrizzle, PgBoss } from "pg-boss";
import { ddl, hookEvent, hookSubscription } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

class Rollback extends Error {}

const ok = (label: string) => console.log(`ok - ${label}`);

const pool = new pg.Pool({ connectionString: databaseUrl });
const db = drizzle(pool);
const boss = new PgBoss({ connectionString: databaseUrl, schedule: false });
boss.on("error", (err) => console.error("pg-boss error:", err));

async function ensureQueue(name: string, policy: "standard" | "exclusive") {
  const existing = await boss.getQueue(name);
  if (!existing) await boss.createQueue(name, { policy });
  const queue = await boss.getQueue(name);
  assert.equal(queue?.policy, policy, `${name} policy`);
  ok(`${name} queue policy = ${queue.policy}`);
}

async function jobExists(id: string) {
  return (await boss.findJobs("workflow.run", { id })).length === 1;
}

async function eventExists(id: string) {
  return (await db.select().from(hookEvent).where(eq(hookEvent.id, id))).length === 1;
}

// a) hook_event + workflow.run in one Drizzle transaction.
async function proveTransaction(subscriptionId: string) {
  let eventId = "";
  let jobId: string | null = null;

  await assert.rejects(
    db.transaction(async (tx) => {
      const [event] = await tx
        .insert(hookEvent)
        .values({ subscriptionId, externalId: `msg_${randomUUID()}`, payload: { subject: "rollback" } })
        .returning({ id: hookEvent.id });
      eventId = event.id;
      jobId = await boss.send("workflow.run", { hookEventId: eventId }, { db: fromDrizzle(tx, sql) });
      assert.ok(jobId, "send inside the transaction returns a job id");
      // Visible on the transaction's connection, invisible on pg-boss's own pool: same connection.
      assert.equal((await boss.findJobs("workflow.run", { id: jobId, db: fromDrizzle(tx, sql) })).length, 1);
      assert.equal(await jobExists(jobId), false);
      throw new Rollback();
    }),
    Rollback,
  );
  assert.ok(jobId);
  assert.equal(await eventExists(eventId), false, "hook_event row gone after rollback");
  assert.equal(await jobExists(jobId), false, "workflow.run job gone after rollback");
  ok("rollback removes both the hook_event row and the workflow.run job");

  const committed = await db.transaction(async (tx) => {
    const [event] = await tx
      .insert(hookEvent)
      .values({ subscriptionId, externalId: `msg_${randomUUID()}`, payload: { subject: "commit" } })
      .returning({ id: hookEvent.id });
    const id = await boss.send("workflow.run", { hookEventId: event.id }, { db: fromDrizzle(tx, sql) });
    assert.ok(id);
    return { eventId: event.id, jobId: id };
  });
  assert.equal(await eventExists(committed.eventId), true, "hook_event row present after commit");
  assert.equal(await jobExists(committed.jobId), true, "workflow.run job present after commit");
  ok("commit keeps both the hook_event row and the workflow.run job");
}

// b) hook.poll with singletonKey = subscription id on an `exclusive` queue.
async function proveSingleton(subscriptionId: string) {
  const singletonKey = subscriptionId;
  const send = () => boss.send("hook.poll", { subscriptionId }, { singletonKey });
  await boss.deleteAllJobs("hook.poll"); // leftovers from a previous run would be fetched first

  const first = await send();
  assert.ok(first, "first hook.poll accepted");
  assert.equal(await send(), null, "second hook.poll refused while the first is queued");
  ok("second hook.poll with the same singletonKey refused while queued (created)");

  const [fetched] = await boss.fetch("hook.poll", { includeMetadata: true });
  assert.equal(fetched?.id, first, "worker fetched the first hook.poll");
  const [active] = await boss.findJobs("hook.poll", { id: first });
  assert.equal(active?.state, "active");
  assert.equal(await send(), null, "second hook.poll refused while the first is active");
  ok("second hook.poll with the same singletonKey refused while running (active)");

  const other = await boss.send("hook.poll", { subscriptionId: "other" }, { singletonKey: randomUUID() });
  assert.ok(other, "another subscription's hook.poll is not blocked");
  ok("a different singletonKey is accepted meanwhile");

  await boss.complete("hook.poll", first);
  assert.ok(await send(), "hook.poll accepted again once the first completed");
  ok("same singletonKey accepted again after the first completed");
}

try {
  for (const statement of ddl) await db.execute(statement);
  await boss.start();
  await ensureQueue("workflow.run", "standard");
  await ensureQueue("hook.poll", "exclusive");

  const [subscription] = await db
    .insert(hookSubscription)
    .values({ triggerType: "gmail.new_mail" })
    .returning({ id: hookSubscription.id });

  await proveTransaction(subscription.id);
  await proveSingleton(subscription.id);
  console.log("PASS");
} finally {
  await boss.stop({ graceful: false });
  await pool.end();
}
