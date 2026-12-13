// Responses as the API sends them (docs/architecture/api.md §4).
export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/problem+json' },
  });
}

export function problem(status: number, type: string): Response {
  return json(status, { type: `/errors/${type}`, title: 'Problem', status });
}

export function session(accessToken: string, refreshToken?: string): Response {
  return json(200, { accessToken, refreshToken });
}

// The request a mocked fetch received: [url, init] -> parsed JSON body and headers.
export function sent(call: [string, RequestInit]) {
  const [url, init] = call;
  return {
    url,
    method: init.method,
    body: init.body === undefined ? undefined : JSON.parse(init.body as string),
    headers: new Headers(init.headers),
  };
}
