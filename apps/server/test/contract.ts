import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import supertest, { type Response } from 'supertest';

const METHODS = ['get', 'put', 'post', 'delete', 'patch'] as const;
type Method = (typeof METHODS)[number];

// The part of an OpenAPI 3.0 document the check reads.
export type Contract = {
  paths: Record<
    string,
    Partial<
      Record<
        Method,
        { responses: Record<string, { content?: Record<string, unknown> }> }
      >
    >
  >;
  components?: unknown;
};

// One JSON pointer segment (RFC 6901), URI-encoded: Ajv reads a ref as a URI fragment.
function segment(name: string): string {
  return encodeURIComponent(name.replace(/~/g, '~0').replace(/\//g, '~1'));
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Throws when a response is not one the document declares for its operation:
// undeclared status or content type, body off its schema, or a body where none
// is declared. Routes outside the document (test probes, unknown URLs) pass.
export function contractChecker(doc: Contract): (res: Response) => void {
  // The document is not a JSON Schema: strict mode rejects its OpenAPI keywords.
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  ajv.addSchema(doc, 'contract');

  const operations = Object.entries(doc.paths).flatMap(([template, item]) =>
    METHODS.flatMap((method) => {
      const operation = item[method];
      if (!operation) return [];
      const pattern = template
        .split(/\{[^}]+\}/)
        .map(escapeRegex)
        .join('[^/]+');
      return [
        {
          method,
          template,
          responses: operation.responses,
          regex: new RegExp(`^${pattern}$`),
        },
      ];
    }),
  );

  return (res) => {
    // The request supertest sent (node's ClientRequest; its path keeps the query).
    const { req } = res as unknown as { req: { method: string; path: string } };
    const method = req.method.toLowerCase();
    const [path = ''] = req.path.split('?');
    const found = operations.find(
      (op) => op.method === method && op.regex.test(path),
    );
    if (!found) return;

    const where = `${method.toUpperCase()} ${found.template} → ${res.status}`;
    const declared = found.responses[String(res.status)];
    if (!declared) {
      throw new Error(`${where}: status not declared in openapi.json`);
    }
    if (!declared.content) {
      if (res.text) throw new Error(`${where}: body where none is declared`);
      return;
    }
    const [type = ''] = String(res.headers['content-type'] ?? '').split(';');
    if (!(type in declared.content)) {
      throw new Error(`${where}: content type "${type}" not declared`);
    }
    const pointer = ['paths', found.template, method, 'responses']
      .concat(String(res.status), 'content', type, 'schema')
      .map(segment)
      .join('/');
    const validate = ajv.getSchema(`contract#/${pointer}`);
    if (!validate) throw new Error(`${where}: no schema in openapi.json`);
    if (!validate(res.body)) {
      throw new Error(
        `${where}: ${ajv.errorsText(validate.errors, { dataVar: 'body' })}`,
      );
    }
  };
}

// The committed contract, the one clients are generated from; CI keeps it in
// step with the code.
export const matchesContract = contractChecker(
  JSON.parse(
    readFileSync(join(__dirname, '..', '..', '..', 'openapi.json'), 'utf8'),
  ) as Contract,
);

// Use instead of supertest (ESLint forbids it in tests): every response is
// checked against the contract before the test's own expectations.
export function request(
  app: Parameters<typeof supertest>[0],
  check = matchesContract,
) {
  const agent = supertest(app);
  return {
    get: (url: string) => agent.get(url).expect(check),
    put: (url: string) => agent.put(url).expect(check),
    post: (url: string) => agent.post(url).expect(check),
    delete: (url: string) => agent.delete(url).expect(check),
    patch: (url: string) => agent.patch(url).expect(check),
  };
}
