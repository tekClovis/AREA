import { useEffect, useState } from "react";
import { API_URL } from "./config";

interface PingResponse {
  status: string;
}

export function App() {
  const [status, setStatus] = useState("loading...");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_URL}/ping`, { signal: controller.signal }).then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<PingResponse>;
      }).then((data) => setStatus(data.status)).catch((err: Error) => {
        if (err.name !== "AbortError") setStatus(`error: ${err.message}`);
      });
    return () => controller.abort();
  }, []);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: "40rem", margin: "3rem auto" }}>
      <h1>Stack React</h1>
      <p>
        Backend: <code>{API_URL}/ping</code>
      </p>
      <p>
        status: <strong data-testid="status">{status}</strong>
      </p>
    </main>
  );
}
