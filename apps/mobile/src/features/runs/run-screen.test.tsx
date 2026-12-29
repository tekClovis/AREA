import { setBaseUrl, setHeaders } from '@area/shared';
import storage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { RunScreen } from './run-screen.tsx';
import { initI18n } from '../../i18n.ts';
import { queryClient } from '../../query-client.ts';
import { json, problem, sent } from '../../test/http.ts';
import { renderWithClient } from '../../test/render.tsx';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

function node(
  nodeId: string,
  type: string,
  status: string,
  extra: { output?: unknown; error?: string } = {},
) {
  return {
    nodeId,
    type,
    status,
    output: extra.output ?? null,
    error: extra.error ?? null,
    startedAt: null,
    finishedAt: null,
  };
}

function runDto(status: string, nodes: unknown[], finished = true) {
  return {
    id: 'r1',
    workflowVersion: 3,
    status,
    error: null,
    createdAt: '2026-12-04T17:38:00Z',
    startedAt: finished ? '2026-12-04T17:38:00.000Z' : null,
    finishedAt: finished ? '2026-12-04T17:38:01.400Z' : null,
    nodes,
  };
}

let fetchMock: jest.Mock;

beforeEach(async () => {
  await storage.clear();
  fetchMock = jest.fn();
  globalThis.fetch = fetchMock;
  setBaseUrl('http://api.test');
  setHeaders(() => ({}));
  queryClient.setDefaultOptions({ queries: { retry: false } });
  await initI18n();
});

afterEach(() => {
  queryClient.clear();
  queryClient.setDefaultOptions({});
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('shows what each node did', async () => {
  fetchMock.mockResolvedValueOnce(
    json(
      200,
      runDto('failed', [
        node('a', 'github.new_issue', 'succeeded', { output: { url: 'x' } }),
        node('b', 'discord.post', 'failed', { error: 'boom' }),
        node('c', 'gmail.send', 'pending'),
      ]),
    ),
  );
  await renderWithClient(<RunScreen workflowId="w1" runId="r1" />);
  expect(await screen.findByText('1. github.new_issue')).toBeTruthy();
  expect(screen.getByText('2. discord.post')).toBeTruthy();
  expect(screen.getByText('3. gmail.send')).toBeTruthy();
  expect(screen.getByText('Done')).toBeTruthy();
  // The run's status and the failed node's both say so.
  expect(screen.getAllByText('Failed')).toHaveLength(2);
  expect(screen.getByText('Not reached')).toBeTruthy();
  expect(screen.getByText('boom')).toBeTruthy();
  expect(screen.getByText(/"url": "x"/)).toBeTruthy();
  // Only the node with an output gets a result block.
  expect(screen.getAllByText('Result')).toHaveLength(1);
  expect(
    screen.getByText('Version 3 · Took 1.4 seconds · Failed at step 2'),
  ).toBeTruthy();
  expect(sent(fetchMock.mock.calls[0])).toMatchObject({
    url: 'http://api.test/api/workflows/w1/runs/r1',
    method: 'GET',
  });
});

it('counts the done steps of a run that did not fail', async () => {
  fetchMock.mockResolvedValueOnce(
    json(200, runDto('succeeded', [node('a', 'timer.every', 'succeeded')])),
  );
  await renderWithClient(<RunScreen workflowId="w1" runId="r1" />);
  expect(
    await screen.findByText('Version 3 · Took 1.4 seconds · 1 of 1 steps done'),
  ).toBeTruthy();
});

it('polls an unfinished run until it finishes', async () => {
  jest.useFakeTimers();
  fetchMock
    .mockResolvedValueOnce(
      json(
        200,
        runDto('running', [node('a', 'timer.every', 'running')], false),
      ),
    )
    .mockResolvedValueOnce(
      json(200, runDto('succeeded', [node('a', 'timer.every', 'succeeded')])),
    );
  await renderWithClient(<RunScreen workflowId="w1" runId="r1" />);
  expect(await screen.findAllByText('Running')).toHaveLength(2);
  // No duration while the run has not finished.
  expect(screen.getByText('Version 3 · 0 of 1 steps done')).toBeTruthy();
  await act(() => jest.advanceTimersByTimeAsync(3000));
  expect(await screen.findAllByText('Done')).toHaveLength(2);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  await act(() => jest.advanceTimersByTimeAsync(3000));
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('says so when the run no longer exists', async () => {
  fetchMock.mockResolvedValueOnce(problem(404, 'not-found'));
  await renderWithClient(<RunScreen workflowId="w1" runId="r1" />);
  expect(
    await screen.findByText('This run or workflow no longer exists.'),
  ).toBeTruthy();
});

it('stops polling after an error and offers to try again', async () => {
  jest.useFakeTimers();
  // The first try and three retries (1 s, 2 s, then 4 s apart).
  for (let i = 0; i < 4; i++)
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  fetchMock.mockResolvedValueOnce(
    json(200, runDto('succeeded', [node('a', 'timer.every', 'succeeded')])),
  );
  await renderWithClient(<RunScreen workflowId="w1" runId="r1" />);
  await act(() => jest.advanceTimersByTimeAsync(7000));
  expect(await screen.findByText('We could not load the runs.')).toBeTruthy();
  await act(() => jest.advanceTimersByTimeAsync(3000));
  expect(fetchMock).toHaveBeenCalledTimes(4);
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('1. timer.every')).toBeTruthy();
});
