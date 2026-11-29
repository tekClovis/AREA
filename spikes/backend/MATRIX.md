# Backend — weighted decision matrix

Fill **after** the spikes. Method: `resources/area-bootstrap.pdf`, *The weighted decision matrix*.

## 1. Criteria (lock before anyone scores)

Weight meaning: 1 = nice to have · 2 = affects delivery speed or quality · 3 = critical, failing it blocks a required feature or the deadline

| # | Criterion | Weight (1–3) | What it measures |
| --- | --- | --- | --- |
| 1 | OpenAPI contract | 3 | Spec generated from code, browsable UI, and a test that fails when implementation and spec disagree |
| 2 | Spike distance / team fluency | 3 | How far the spike got within its timebox (from DISTANCE.md); scored here only |
| 3 | Hooks & background jobs | 3 | Scheduler, long-running workers, dedup of occurrences, running with no client open |
| 4 | OAuth2 / OIDC libraries | 2 | Maturity of libraries for local auth, OIDC login, delegated-token storage and refresh |
| 5 | Third-party API ecosystem | 2 | HTTP clients and SDKs available for the services we plan to connect |
| 6 | Testability | 2 | Unit and integration tooling, ease of mocking outbound HTTP |
| 7 | Docker build | 1 | Image build time and reproducibility under Docker Compose |

## 2. Individual scores (1–5, fill alone, no discussion)

Copy one table per member. Total = score × weight.

### Member: <name>

<table>
  <thead>
    <tr>
      <th rowspan="2">Criterion</th>
      <th rowspan="2">Weight</th>
      <th colspan="2">C# / .NET</th>
      <th colspan="2">Rust / Axum</th>
      <th colspan="2">TypeScript / Node.js</th>
    </tr>
    <tr>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>OpenAPI contract</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Spike distance / team fluency</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Hooks & background jobs</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>OAuth2 / OIDC libraries</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Third-party API ecosystem</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Testability</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Docker build</td><td>1</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td colspan="2"><strong>TOTAL</strong></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  </tbody>
</table>

### Member: Célestin

<table>
  <thead>
    <tr>
      <th rowspan="2">Criterion</th>
      <th rowspan="2">Weight</th>
      <th colspan="2">C# / .NET</th>
      <th colspan="2">Rust / Axum</th>
      <th colspan="2">TypeScript / Node.js</th>
    </tr>
    <tr>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>OpenAPI contract</td><td>3</td><td>4</td><td>12</td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Spike distance / team fluency</td><td>3</td><td>4</td><td>12</td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Hooks & background jobs</td><td>3</td><td>5</td><td>15</td><td></td><td></td><td></td><td></td></tr>
    <tr><td>OAuth2 / OIDC libraries</td><td>2</td><td>5</td><td>10</td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Third-party API ecosystem</td><td>2</td><td>4</td><td>8</td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Testability</td><td>2</td><td>5</td><td>10</td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Docker build</td><td>1</td><td>4</td><td>4</td><td></td><td></td><td></td><td></td></tr>
    <tr><td colspan="2"><strong>TOTAL</strong></td><td></td><td><strong>71</strong></td><td></td><td></td><td></td><td></td></tr>
  </tbody>
</table>

## 3. Divergences (> 2 points between two members)

| Criterion | Option | Members | Scores | Finding |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |
