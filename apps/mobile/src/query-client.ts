import { QueryClient } from '@tanstack/react-query';

// The app's only cache: changing the server address clears it (features/settings).
export const queryClient = new QueryClient();
