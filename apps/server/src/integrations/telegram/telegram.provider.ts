import type { Provider } from '../provider';

// Telegram bot connection (#49): users link their chat via a one-time `/start <code>`
// rather than OAuth2.
export const telegramProvider: Provider = {
  id: 'telegram',
  connect: { kind: 'link-code' },
  nodes: [],
};
