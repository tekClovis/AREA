import { github } from './github/github.provider';
import type { Provider } from './provider';

// Every service the server knows; a new one adds its folder's provider here (#48).
export const integrations: readonly Provider[] = [github];
