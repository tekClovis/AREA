<script lang="ts">
  type PingState =
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "ok"; status: string }
    | { kind: "error"; message: string };

  let serverUrl = $state("http://localhost:8080");
  let ping = $state<PingState>({ kind: "idle" });

  async function callPing(event: SubmitEvent) {
    event.preventDefault();
    ping = { kind: "loading" };
    try {
      const base = serverUrl.trim().replace(/\/+$/, "");
      const res = await fetch(`${base}/ping`);
      if (!res.ok) {
        ping = { kind: "error", message: `HTTP ${res.status}` };
        return;
      }
      const body: { status?: unknown } = await res.json();
      ping = { kind: "ok", status: String(body.status) };
    } catch (e) {
      ping = { kind: "error", message: e instanceof Error ? e.message : String(e) };
    }
  }
</script>

<main>
  <h1>AREA spike — Svelte</h1>
  <form onsubmit={callPing}>
    <label for="server-url">Server address</label>
    <input
      id="server-url"
      type="url"
      bind:value={serverUrl}
      autocapitalize="none"
      autocomplete="off"
      spellcheck="false"
    />
    <button type="submit" disabled={ping.kind === "loading"}>Ping server</button>
  </form>
  <p class="result" aria-live="polite">
    {#if ping.kind === "loading"}Pinging…{/if}
    {#if ping.kind === "ok"}status: {ping.status}{/if}
    {#if ping.kind === "error"}error: {ping.message}{/if}
  </p>
</main>

<style>
  main {
    max-width: 28rem;
    margin: 4rem auto;
    padding: 0 1.5rem;
    font-family: system-ui, sans-serif;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  label {
    font-weight: 600;
  }
  input {
    min-height: 3rem;
    padding: 0 0.75rem;
    font-size: 1rem;
    border: 1px solid #767676;
    border-radius: 6px;
  }
  button {
    min-height: 3rem;
    font-size: 1rem;
    cursor: pointer;
  }
  .result {
    min-height: 1.75rem;
    font-size: 1.125rem;
  }
</style>
