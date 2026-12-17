import { applyDecorators, HttpException, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

// One row per `type` of docs/architecture/api.md §4; a new type adds its row there too.
export const PROBLEMS = {
  validation: { status: 400, title: 'Request is not valid' },
  unauthorized: { status: 401, title: 'Authentication required' },
  'invalid-credentials': { status: 401, title: 'Invalid email or password' },
  'invalid-token': { status: 401, title: 'Invalid or expired token' },
  forbidden: { status: 403, title: 'Forbidden' },
  'email-not-confirmed': { status: 403, title: 'Email not confirmed' },
  'forbidden-origin': { status: 403, title: 'Origin not allowed' },
  'not-found': { status: 404, title: 'Not found' },
  'email-taken': { status: 409, title: 'Email already registered' },
  'already-connected': { status: 409, title: 'Already connected' },
  'last-sign-in-method': { status: 409, title: 'No other sign-in method' },
  'payload-too-large': { status: 413, title: 'Request body too large' },
  'unsupported-media-type': { status: 415, title: 'Unsupported media type' },
  'rate-limited': { status: 429, title: 'Too many requests' },
  internal: { status: 500, title: 'Internal error' },
} as const satisfies Record<string, { status: number; title: string }>;

export type ProblemType = keyof typeof PROBLEMS;

// Declared and sent as RFC 9457; Orval types it like application/json (checked at #36).
export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

const problemIssueSchema = z.looseObject({
  pointer: z.string(),
  code: z.string(),
  detail: z.string().optional(),
});

export type ProblemIssue = z.infer<typeof problemIssueSchema>;

// `status` is a literal so clients can narrow the union of error bodies.
function problemSchema<T extends ProblemType>(type: T) {
  const base = z.object({
    type: z.literal(`/errors/${type}` as const),
    title: z.string(),
    status: z.literal(PROBLEMS[type].status),
    detail: z.string().optional(),
  });
  return type === 'validation'
    ? base.extend({ errors: z.array(problemIssueSchema) })
    : base;
}

export type Problem = {
  type: `/errors/${ProblemType}`;
  title: string;
  status: number;
  detail?: string;
  errors?: ProblemIssue[];
};

const dtos = new Map<ProblemType, Type>();

// One named component per type, e.g. EmailTakenProblem.
export function problemDto(type: ProblemType): Type {
  let dto = dtos.get(type);
  if (!dto) {
    const name = `${type.replace(/(^|-)(\w)/g, (_, _sep, c: string) => c.toUpperCase())}Problem`;
    const Base = createZodDto(problemSchema(type));
    dto = { [name]: class extends Base {} }[name] as Type;
    dtos.set(type, dto);
  }
  return dto;
}

// Declares each problem a route can send; types sharing a status become a oneOf.
export function ApiProblem(
  ...types: ProblemType[]
): ReturnType<typeof applyDecorators> {
  const byStatus = new Map<number, Type[]>();
  for (const type of types) {
    const list = byStatus.get(PROBLEMS[type].status) ?? [];
    list.push(problemDto(type));
    byStatus.set(PROBLEMS[type].status, list);
  }
  return applyDecorators(
    ApiExtraModels(...types.map(problemDto)),
    ...[...byStatus].map(([status, models]) => {
      const refs = models.map((m) => ({ $ref: getSchemaPath(m) }));
      return ApiResponse({
        status,
        content: {
          [PROBLEM_CONTENT_TYPE]: {
            schema: refs.length === 1 ? refs[0] : { oneOf: refs },
          },
        },
      });
    }),
  );
}

// Thrown by domain code for a specific §4 type; the filter turns it into the body.
export class ProblemException extends HttpException {
  constructor(
    readonly problemType: ProblemType,
    readonly detail?: string,
  ) {
    super(PROBLEMS[problemType].title, PROBLEMS[problemType].status);
  }
}
