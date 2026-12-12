import { createBrowserRouter } from 'react-router';
import { Home } from './home.tsx';
import { NotFound } from './not-found.tsx';

export const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '*', element: <NotFound /> },
]);
