import { setBaseUrl, setHeaders } from '@area/shared';
import storage from '@react-native-async-storage/async-storage';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { WorkflowsScreen } from './workflows-screen.tsx';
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

function summary(id: string, name: string, enabled: boolean) {
  return {
    id,
    name,
    enabled,
    version: 1,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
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
});

function listReturns(...lists: unknown[]) {
  for (const list of lists) fetchMock.mockResolvedValueOnce(json(200, list));
}

it('lists the workflows with their state and how many run', async () => {
  listReturns([
    summary('w1', 'Issue alerts', true),
    summary('w2', 'Weekly report', false),
  ]);
  await renderWithClient(<WorkflowsScreen />);
  expect(await screen.findByText('1 of 2 running')).toBeTruthy();
  expect(screen.getByLabelText('Issue alerts running').props.value).toBe(true);
  expect(screen.getByLabelText('Weekly report running').props.value).toBe(
    false,
  );
  expect(screen.getAllByText('Updated Dec 10, 2026')).toHaveLength(2);
  expect(sent(fetchMock.mock.calls[0])).toMatchObject({
    url: 'http://api.test/api/workflows',
    method: 'GET',
  });
});

it('filters running and paused workflows', async () => {
  listReturns([
    summary('w1', 'Issue alerts', true),
    summary('w2', 'Weekly report', false),
  ]);
  await renderWithClient(<WorkflowsScreen />);
  await screen.findByText('Issue alerts');
  await fireEvent.press(screen.getByRole('tab', { name: 'Paused' }));
  expect(screen.queryByText('Issue alerts')).toBeNull();
  expect(screen.getByText('Weekly report')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Running' }));
  expect(screen.getByText('Issue alerts')).toBeTruthy();
  expect(screen.queryByText('Weekly report')).toBeNull();
});

it('says so when a filter matches nothing', async () => {
  listReturns([summary('w1', 'Issue alerts', true)]);
  await renderWithClient(<WorkflowsScreen />);
  await screen.findByText('Issue alerts');
  await fireEvent.press(screen.getByRole('tab', { name: 'Paused' }));
  expect(screen.getByText('No workflow here.')).toBeTruthy();
});

it('pauses a workflow and refreshes the list', async () => {
  listReturns([summary('w1', 'Issue alerts', true)]);
  fetchMock.mockResolvedValueOnce(
    json(200, summary('w1', 'Issue alerts', false)),
  );
  listReturns([summary('w1', 'Issue alerts', false)]);
  await renderWithClient(<WorkflowsScreen />);
  const toggle = await screen.findByLabelText('Issue alerts running');
  await fireEvent(toggle, 'valueChange', false);
  expect(await screen.findByText('0 of 1 running')).toBeTruthy();
  expect(sent(fetchMock.mock.calls[1])).toMatchObject({
    url: 'http://api.test/api/workflows/w1',
    method: 'PATCH',
    body: { enabled: false },
  });
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(screen.getByLabelText('Issue alerts running').props.value).toBe(false);
});

it('shows an error when the switch fails and puts the state back', async () => {
  listReturns([summary('w1', 'Issue alerts', true)]);
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  listReturns([summary('w1', 'Issue alerts', true)]);
  await renderWithClient(<WorkflowsScreen />);
  const toggle = await screen.findByLabelText('Issue alerts running');
  await fireEvent(toggle, 'valueChange', false);
  expect(await screen.findByRole('alert')).toBeTruthy();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  expect(screen.getByLabelText('Issue alerts running').props.value).toBe(true);
});

it('hides the error once dismissed', async () => {
  listReturns([summary('w1', 'Issue alerts', true)]);
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  listReturns([summary('w1', 'Issue alerts', true)]);
  await renderWithClient(<WorkflowsScreen />);
  const toggle = await screen.findByLabelText('Issue alerts running');
  await fireEvent(toggle, 'valueChange', false);
  await screen.findByRole('alert');
  await fireEvent.press(screen.getByRole('button', { name: 'Dismiss' }));
  expect(screen.queryByRole('alert')).toBeNull();
});

it('reloads the list when pulled down', async () => {
  listReturns(
    [summary('w1', 'Issue alerts', true)],
    [summary('w1', 'Issue alerts', true), summary('w2', 'Weekly report', true)],
  );
  await renderWithClient(<WorkflowsScreen />);
  await screen.findByText('1 of 1 running');
  const { refreshControl } = screen.getByTestId('workflows-list').props;
  await act(() => refreshControl.props.onRefresh());
  expect(await screen.findByText('2 of 2 running')).toBeTruthy();
});

it('locks the switches while the list is pulled down', async () => {
  listReturns([summary('w1', 'Issue alerts', true)]);
  let answer: (res: Response) => void = () => {};
  fetchMock.mockReturnValueOnce(
    new Promise<Response>((resolve) => {
      answer = resolve;
    }),
  );
  await renderWithClient(<WorkflowsScreen />);
  await screen.findByText('1 of 1 running');
  const { refreshControl } = screen.getByTestId('workflows-list').props;
  await act(() => {
    refreshControl.props.onRefresh();
  });
  expect(screen.getByLabelText('Issue alerts running').props.disabled).toBe(
    true,
  );
  await act(async () =>
    answer(json(200, [summary('w1', 'Issue alerts', true)])),
  );
  await waitFor(() =>
    expect(screen.getByLabelText('Issue alerts running').props.disabled).toBe(
      false,
    ),
  );
});

it('stays quiet when the workflow was deleted elsewhere', async () => {
  listReturns([summary('w1', 'Issue alerts', true)]);
  fetchMock.mockResolvedValueOnce(problem(404, 'not-found'));
  listReturns([]);
  await renderWithClient(<WorkflowsScreen />);
  const toggle = await screen.findByLabelText('Issue alerts running');
  await fireEvent(toggle, 'valueChange', false);
  expect(await screen.findByText('You have no workflows yet.')).toBeTruthy();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('offers to try again when the list cannot load', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'));
  listReturns([summary('w1', 'Issue alerts', true)]);
  await renderWithClient(<WorkflowsScreen />);
  expect(
    await screen.findByText('We could not load your workflows.'),
  ).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('Issue alerts')).toBeTruthy();
});

it('is in French when the app is', async () => {
  await storage.setItem('language', 'fr');
  await initI18n();
  listReturns([summary('w1', 'Issue alerts', true)]);
  await renderWithClient(<WorkflowsScreen />);
  expect(await screen.findByText('1 sur 1 actifs')).toBeTruthy();
  expect(screen.getByText('Modifié le 10 déc. 2026')).toBeTruthy();
  expect(
    screen.getByText(
      "Les nouveaux workflows se créent dans l'application web.",
    ),
  ).toBeTruthy();
});
