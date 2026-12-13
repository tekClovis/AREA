import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './users';

export type JsonObject = Record<string, unknown>;

export const WORKFLOW_RUN_STATUSES = [
  'queued',
  'running',
  'succeeded',
  'failed',
] as const;
export type WorkflowRunStatus = (typeof WORKFLOW_RUN_STATUSES)[number];

export const NODE_RUN_STATUSES = [
  'running',
  'succeeded',
  'failed',
  'skipped',
] as const;
export type NodeRunStatus = (typeof NODE_RUN_STATUSES)[number];

// Builds a CHECK body from the status list, so the constraint cannot drift from the type.
const sqlList = (values: readonly string[]) =>
  sql.raw(values.map((v) => `'${v}'`).join(', '));

export const workflow = pgTable(
  'workflow',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    // User's toggle; the only flag that disables a workflow.
    enabled: boolean('enabled').default(true).notNull(),
    currentVersion: integer('current_version').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [
    index('workflow_user_idx').on(t.userId),
    // DEFERRABLE INITIALLY DEFERRED is added by hand in the migration: drizzle cannot express it,
    // and it lets a workflow and its first version be inserted in one transaction.
    foreignKey({
      name: 'workflow_current_version_fk',
      columns: [t.id, t.currentVersion],
      foreignColumns: [workflowVersion.workflowId, workflowVersion.version],
    }),
  ],
);

export const workflowVersion = pgTable(
  'workflow_version',
  {
    workflowId: uuid('workflow_id')
      .notNull()
      // Annotated: workflow and workflow_version reference each other.
      .references((): AnyPgColumn => workflow.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    definition: jsonb('definition').$type<JsonObject>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.workflowId, t.version] })],
);

export const hookSubscription = pgTable(
  'hook_subscription',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workflowId: uuid('workflow_id')
      .notNull()
      .unique()
      .references(() => workflow.id, { onDelete: 'cascade' }),
    provider: text('provider'),
    triggerType: text('trigger_type').notNull(),
    params: jsonb('params').$type<JsonObject>().default({}).notNull(),
    cursor: jsonb('cursor').$type<JsonObject>(),
    nextRunAt: timestamp('next_run_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index('hook_subscription_due_idx').on(t.nextRunAt)],
);

export const hookEvent = pgTable(
  'hook_event',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subscriptionId: uuid('subscription_id')
      .notNull()
      .references(() => hookSubscription.id, { onDelete: 'cascade' }),
    externalId: text('external_id').notNull(),
    payload: jsonb('payload').$type<JsonObject>().notNull(),
    receivedAt: timestamp('received_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [unique('hook_event_dedup').on(t.subscriptionId, t.externalId)],
);

export const workflowRun = pgTable(
  'workflow_run',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    workflowId: uuid('workflow_id').notNull(),
    workflowVersion: integer('workflow_version').notNull(),
    // Null for manual test runs or when the trigger node changed and its hook_event cascaded.
    hookEventId: uuid('hook_event_id')
      .unique()
      .references(() => hookEvent.id, { onDelete: 'set null' }),
    status: text('status')
      .$type<WorkflowRunStatus>()
      .default('queued')
      .notNull(),
    error: text('error'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      columns: [t.workflowId, t.workflowVersion],
      foreignColumns: [workflowVersion.workflowId, workflowVersion.version],
    }).onDelete('cascade'),
    index('workflow_run_history_idx').on(t.workflowId, t.createdAt.desc()),
    check(
      'workflow_run_status_check',
      sql`${t.status} IN (${sqlList(WORKFLOW_RUN_STATUSES)})`,
    ),
  ],
);

export const nodeRun = pgTable(
  'node_run',
  {
    runId: uuid('run_id')
      .notNull()
      .references(() => workflowRun.id, { onDelete: 'cascade' }),
    nodeId: text('node_id').notNull(),
    status: text('status').$type<NodeRunStatus>().default('running').notNull(),
    output: jsonb('output').$type<JsonObject>(),
    error: text('error'),
    startedAt: timestamp('started_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    finishedAt: timestamp('finished_at', { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.runId, t.nodeId] }),
    check(
      'node_run_status_check',
      sql`${t.status} IN (${sqlList(NODE_RUN_STATUSES)})`,
    ),
  ],
);
