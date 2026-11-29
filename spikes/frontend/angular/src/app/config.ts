declare global {
  interface Window {
    __APP_CONFIG__?: { apiUrl?: string };
  }
}

export const API_URL: string = window.__APP_CONFIG__?.apiUrl ?? 'http://localhost:8080';
