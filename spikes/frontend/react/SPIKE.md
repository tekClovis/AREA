# Spike - React (TSX) (frontend)

- **Owner:** Célestin
- **Timebox:** 60min
- **Date:** 2026-11-28

## Where we were when time ran out

One TSX component calls `GET <API_URL>/ping` with `fetch` in a `useEffect` and displays `status: ok`.
Production build : `vite build`, React 19
served by nginx on **port 8081** via `docker compose up --build`.
Url can be changed with `API_URL`

```
API_URL=http://localhost:8080
docker compose up --build # then open http://localhost:8081
```

Without Docker:
```
npm ci && npm run build && npm run preview
```


## What consumed the most minutes

- Project generation and install.
- Config: Angular has no built-in runtime env
- CORS: The backend need custom CORS policy

## What we would need to go further

- Router and pages, typed API client.
- Auth/forms, error and loading states beyond a text field.
- Tests (Vitest is configured by the CLI), CI build, nginx reverse proxy to avoid CORS in production.