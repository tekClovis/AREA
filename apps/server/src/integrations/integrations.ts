import type { Provider } from './provider';
import { telegramProvider } from './telegram/telegram.provider';
import { todoistProvider } from './todoist/todoist.provider';

// Every service the server knows; a new one adds its folder's provider here (#47, #48, #49).
export const integrations: readonly Provider[] = [
  todoistProvider,
  telegramProvider,
];
