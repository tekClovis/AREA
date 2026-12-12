import '@mantine/core/styles.css';
import { messages } from '@area/shared';
import { MantineProvider } from '@mantine/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MantineProvider>{messages.en.app.name}</MantineProvider>
  </StrictMode>,
);
