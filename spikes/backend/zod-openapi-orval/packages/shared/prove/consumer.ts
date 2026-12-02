// A client using the generated code. `tsc --noEmit` proves the types, and every
// expected-error directive below must fire. Running it against the server proves the shapes.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { MutationObserver, QueryClient } from "@tanstack/react-query";
import {
  getRegisterMutationOptions,
  register,
  setBaseUrl,
  type RegisterMutationError,
  type UserOutput,
} from "../src";

const ok = (label: string) => console.log(`ok - ${label}`);

// Compile-time only: the error type of the mutation is the union of declared error bodies.
function describeError(err: RegisterMutationError): string {
  if (err.info.statusCode === 409) {
    const kind: "Conflict" = err.info.error;
    // @ts-expect-error a 409 body has no `errors` array
    void err.info.errors;
    return `${kind}: ${err.info.message}`;
  }
  const first = err.info.errors[0];
  const path: (string | number)[] = first.path;
  // @ts-expect-error a 400 body has no `error` field
  void err.info.error;
  return `invalid ${path.join(".")}: ${first.message}`;
}

// Compile-time only: wrong request bodies and stripped response fields are rejected.
async function typeOnly(): Promise<void> {
  // @ts-expect-error password is required
  await register({ email: "a@b.co" });
  // @ts-expect-error email must be a string
  await register({ email: 1, password: "x".repeat(12) });
  const user: UserOutput = (await register({ email: "a@b.co", password: "x".repeat(12) })).data;
  // @ts-expect-error the serializer strips `password`, so the type has none
  void user.password;
  // @ts-expect-error the success type is 201 only
  const status: 400 = (await register({ email: "a@b.co", password: "x".repeat(12) })).status;
  void status;
}
void typeOnly;

async function expectError(promise: Promise<unknown>): Promise<RegisterMutationError> {
  try {
    await promise;
  } catch (err) {
    return err as RegisterMutationError;
  }
  throw new Error("expected the request to fail");
}

async function main(): Promise<void> {
  const serverUrl = process.env.SERVER_URL;
  if (!serverUrl) throw new Error("SERVER_URL is not set");
  setBaseUrl(serverUrl);

  const email = `${randomUUID()}@example.com`;
  const password = "correct horse battery";

  // 201 through the plain generated function.
  const created = await register({ email, password });
  assert.equal(created.status, 201);
  assert.deepEqual(Object.keys(created.data).sort(), ["email", "id"]);
  assert.equal(created.data.email, email);
  assert.match(created.data.id, /^[0-9a-f-]{36}$/);
  ok(`201 ${JSON.stringify(created.data)} (password stripped)`);

  // Error responses through the generated TanStack Query mutation options (no React render).
  const client = new QueryClient();
  const observer = () => new MutationObserver(client, getRegisterMutationOptions());

  const conflict = await expectError(observer().mutate({ data: { email, password } }));
  assert.equal(conflict.status, 409);
  assert.deepEqual(conflict.info, {
    statusCode: 409,
    message: "Email already registered",
    error: "Conflict",
  });
  ok(`409 ${JSON.stringify(conflict.info)} -> ${describeError(conflict)}`);

  const invalid = await expectError(observer().mutate({ data: { email: "not-an-email", password } }));
  assert.equal(invalid.status, 400);
  assert.equal(invalid.info.statusCode, 400);
  assert.equal(typeof invalid.info.message, "string");
  assert.ok(!("error" in invalid.info));
  assert.equal(invalid.info.errors.length, 1);
  assert.deepEqual(invalid.info.errors[0].path, ["email"]);
  assert.equal(typeof invalid.info.errors[0].code, "string");
  ok(`400 ${JSON.stringify(invalid.info)} -> ${describeError(invalid)}`);

  console.log("PASS");
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
