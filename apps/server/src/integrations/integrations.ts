import type { Provider } from './provider';
import { todoistProvider } from './todoist/todoist.provider';

// Every service the server knows; a new one adds its folder's provider here (#47, #48).
export const integrations: readonly Provider[] = [todoistProvider];
