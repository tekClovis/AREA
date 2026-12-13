import type { z } from 'zod';

// Text clients show, in every language they ship.
export type LocalizedText = { en: string; fr: string };

// node_run.error codes (ADR 0007, Failures); clients translate them.
export type NodeErrorCode =
  | 'missing_value'
  | 'invalid_params'
  | 'provider_error'
  | 'needs_reauth'
  | 'timeout'
  | 'internal';

// A failure no retry can fix: the run fails at once. Any other error a node throws is
// transient and pg-boss retries it. `detail` may quote provider data, never a token.
export class PermanentNodeError extends Error {
  constructor(
    readonly code: NodeErrorCode,
    readonly detail: string,
  ) {
    super(`${code}: ${detail}`);
    this.name = 'PermanentNodeError';
  }
}

// What a node gets besides its params.
export type NodeContext = {
  // The user's connection to the node's provider, decrypted; null when the node needs none.
  connection: {
    accessToken: string | null;
    // Telegram's chat_id.
    externalAccountId: string | null;
  } | null;
  // Aborts the provider call after 10 s (ADR 0007, Queue).
  signal: AbortSignal;
};

// Every declared key, every time: `""`, `[]`, `0`, `false` are values, null is missing.
export type Published<K extends string> = Record<K, unknown>;

type BaseNode<S extends z.ZodObject, K extends string> = {
  // `<provider>.<snake_name>`, e.g. `github.new_issue`.
  type: string;
  name: LocalizedText;
  description: LocalizedText;
  // Plain shapes only, so the JSON Schema export is lossless (ADR 0006); the registry
  // refuses a `.transform()`; only review catches a custom `.refine()`. Each top-level
  // field carries `.meta({ label: LocalizedText })`, which the registry checks.
  params: S;
  // The keys `{{ <nodeId>.<key> }}` may read.
  publishes: readonly K[];
  // Rules spanning several fields; throws PermanentNodeError('invalid_params', …).
  validate?(params: z.infer<S>): void;
};

export type TriggerEvent<K extends string> = {
  // The provider's id of the item: hook_event's dedup key.
  externalId: string;
  payload: Published<K>;
};

export type TriggerNode<
  S extends z.ZodObject = z.ZodObject,
  K extends string = string,
> = BaseNode<S, K> & {
  kind: 'trigger';
  // A null cursor is the baseline: return the current position and no events.
  poll(
    params: z.infer<S>,
    cursor: unknown,
    context: NodeContext,
  ): Promise<{ cursor: unknown; events: TriggerEvent<K>[] }>;
};

export type ReactionNode<
  S extends z.ZodObject = z.ZodObject,
  K extends string = string,
> = BaseNode<S, K> & {
  kind: 'reaction';
  run(params: z.infer<S>, context: NodeContext): Promise<Published<K>>;
};

export type NodeDefinition = TriggerNode | ReactionNode;

// Infer a node's params and keys from its definition.
export const defineTrigger = <S extends z.ZodObject, K extends string>(
  node: Omit<TriggerNode<S, K>, 'kind'>,
): TriggerNode<S, K> => ({ ...node, kind: 'trigger' });

export const defineReaction = <S extends z.ZodObject, K extends string>(
  node: Omit<ReactionNode<S, K>, 'kind'>,
): ReactionNode<S, K> => ({ ...node, kind: 'reaction' });

// Checked where a value is published (a trigger payload before hook_event, a reaction's
// output before its node_run is `succeeded`), so the breach fails the buggy node.
export function checkPublished(
  node: NodeDefinition,
  output: Record<string, unknown>,
): void {
  for (const key of node.publishes) {
    if (output[key] === null || output[key] === undefined)
      throw new PermanentNodeError('missing_value', `${node.type}.${key}`);
  }
}
