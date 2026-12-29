import { setBaseUrl, setHeaders } from '@area/shared';
import storage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen } from '@testing-library/react-native';
import { RunsScreen } from './runs-screen.tsx';
import { initI18n } from '../../i18n.ts';
import { queryClient } from '../../query-client.ts';
import { json, problem, sent } from '../../test/http.ts';
import { renderWithClient } from '../../test/render.tsx';

jest.mock('expo-router', () => {
  const { createElement } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return { Link: (props: object) => createElement(Text, props) };
});
jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

function run(id: string, status: string, error: string | null = null) {
  return {
    id,
    workflowVersion: 1,
    status,
    error,
    createdAt: '2026-12-04T17:38:00Z',
    startedAt: '2026-12-04T17:38:00Z',
    finishedAt: '2026-12-04T17:38:01Z',
  };
}

function page(items: unknown[], nextCursor: string | null = null) {
  return json(200, { items, nextCursor });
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

it('lists runs with their status and error', async () => {
  fetchMock.mockResolvedValueOnce(
    page([run('r1', 'succeeded'), run('r2', 'failed', 'chat not found')]),
  );
  await renderWithClient(<RunsScreen workflowId="w1" />);
  expect(await screen.findByText('Done')).toBeTruthy();
  expect(screen.getByText('Failed')).toBeTruthy();
  expect(screen.getByText('chat not found')).toBeTruthy();
  expect(sent(fetchMock.mock.calls[0])).toMatchObject({
    url: 'http://api.test/api/workflows/w1/runs?limit=20',
    method: 'GET',
  });
});

it('loads older runs after the first page', async () => {
  fetchMock
    .mockResolvedValueOnce(page([run('r1', 'succeeded')], 'c1'))
    .mockResolvedValueOnce(page([run('r2', 'failed', 'chat not found')]));
  await renderWithClient(<RunsScreen workflowId="w1" />);
  await screen.findByText('Done');
  await fireEvent.press(
    screen.getByRole('button', { name: 'Show older runs' }),
  );
  expect(await screen.findByText('chat not found')).toBeTruthy();
  expect(screen.getByText('Done')).toBeTruthy();
  expect(sent(fetchMock.mock.calls[1]).url).toContain('cursor=c1');
  expect(screen.queryByRole('button', { name: 'Show older runs' })).toBeNull();
});

it('says so when the workflow has not run yet', async () => {
  fetchMock.mockResolvedValueOnce(page([]));
  await renderWithClient(<RunsScreen workflowId="w1" />);
  expect(
    await screen.findByText('This workflow has not run yet.'),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Show older runs' })).toBeNull();
});

it('says so when the workflow no longer exists', async () => {
  fetchMock.mockResolvedValueOnce(problem(404, 'not-found'));
  await renderWithClient(<RunsScreen workflowId="w1" />);
  expect(
    await screen.findByText('This run or workflow no longer exists.'),
  ).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('treats a malformed id like a missing workflow', async () => {
  fetchMock.mockResolvedValueOnce(problem(400, 'validation'));
  await renderWithClient(<RunsScreen workflowId="nope" />);
  expect(
    await screen.findByText('This run or workflow no longer exists.'),
  ).toBeTruthy();
});

it('retries, then offers to try again when the runs cannot load', async () => {
  jest.useFakeTimers();
  // The first try and three retries (1 s, 2 s, then 4 s apart).
  for (let i = 0; i < 4; i++)
    fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  fetchMock.mockResolvedValueOnce(page([run('r1', 'succeeded')]));
  await renderWithClient(<RunsScreen workflowId="w1" />);
  await act(() => jest.advanceTimersByTimeAsync(7000));
  expect(await screen.findByText('We could not load the runs.')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(4);
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Done')).toBeTruthy();
});

it('reloads the runs when pulled down', async () => {
  fetchMock
    .mockResolvedValueOnce(page([run('r1', 'succeeded')]))
    .mockResolvedValueOnce(
      page([run('r2', 'failed', 'chat not found'), run('r1', 'succeeded')]),
    );
  await renderWithClient(<RunsScreen workflowId="w1" />);
  await screen.findByText('Done');
  const { refreshControl } = screen.getByTestId('runs-list').props;
  await act(() => refreshControl.props.onRefresh());
  expect(await screen.findByText('chat not found')).toBeTruthy();
});
