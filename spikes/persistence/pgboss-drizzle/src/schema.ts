import { sql } from "drizzle-orm";
import { jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

// Columns from docs/architecture/hooks-pg-boss.md, reduced to what the spike needs.
export const hookSubscription = pgTable("hook_subscription", {
  id: uuid("id").primaryKey().defaultRandom(),
  triggerType: text("trigger_type").notNull(),
});

export const hookEvent = pgTable(
  "hook_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => hookSubscription.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("hook_event_dedup").on(t.subscriptionId, t.externalId)],
);

// No drizzle-kit in the spike: the DDL matching the tables above.
export const ddl = [
  sql`CREATE TABLE IF NOT EXISTS hook_subscription (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    trigger_type  text NOT NULL
  )`,
  sql`CREATE TABLE IF NOT EXISTS hook_event (
    id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id  uuid        NOT NULL REFERENCES hook_subscription(id) ON DELETE CASCADE,
    external_id      text        NOT NULL,
    payload          jsonb       NOT NULL,
    received_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT hook_event_dedup UNIQUE (subscription_id, external_id)
  )`,
];
