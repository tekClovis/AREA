import { createHmac } from 'node:crypto';

const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

// Signs by hand so tests can build what JwtService refuses to: a past `exp`, `alg: none`.
export function signJwt(
  payload: object,
  secret: string,
  alg: 'HS256' | 'HS384' | 'none' = 'HS256',
): string {
  const head = `${encode({ alg, typ: 'JWT' })}.${encode(payload)}`;
  if (alg === 'none') return `${head}.`;
  const hash = alg === 'HS256' ? 'sha256' : 'sha384';
  return `${head}.${createHmac(hash, secret).update(head).digest('base64url')}`;
}
