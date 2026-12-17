import { QueryClient } from '@tanstack/react-query';

// The app's only cache: emptied when the session ends (features/auth/session.ts).
export const queryClient = new QueryClient();
