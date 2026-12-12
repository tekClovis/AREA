// The #22 spike only bundled a plain constant; this proves the real @area/shared
// (.ts-extension imports, JSON messages, the Orval client) loads under jest-expo.
import { apiFetch, messages, refresh, setBaseUrl, tokens } from '@area/shared';

it('loads messages, tokens and the generated client from @area/shared', () => {
  expect(messages.en.app.name).toBe('AREA');
  expect(messages.fr.language.label).toBeTruthy();
  expect(typeof refresh).toBe('function');
  expect(tokens).toBeDefined();
});

it('sends requests to the configured base URL', async () => {
  const fetchMock = jest
    .fn()
    .mockResolvedValue(new Response(null, { status: 204 }));
  globalThis.fetch = fetchMock;
  setBaseUrl('http://10.0.2.2:8080/');
  await apiFetch('/api/x', { method: 'GET' });
  expect(fetchMock.mock.calls[0][0]).toBe('http://10.0.2.2:8080/api/x');
});
