# Persistence — weighted decision matrix

Fill **after** the spikes. Method: `resources/area-bootstrap.pdf`, *The weighted decision matrix*.

## 1. Criteria (lock before anyone scores)

Weight meaning: 1 = nice to have · 2 = affects delivery speed or quality · 3 = critical, failing it blocks a required feature or the deadline

| # | Criterion | Weight (1–3) | What it measures |
| --- | --- | --- | --- |
| 1 | Driver / ORM / migrations | 3 | Maturity in the chosen backend language (TypeScript / NestJS) |
| 2 | Flexible node config & payloads | 2 | JSONB vs JSON vs documents for node parameters and published keys |
| 3 | Spike distance / team fluency | 2 | How far the spike got within its timebox (from DISTANCE.md); scored here only |
| 4 | Launch with Docker | 2 | `docker compose up` starts the DB, applies migrations and runs the app with one command, reproducibly |

## 2. Team scores (1–5)

Total = score × weight.

<table>
  <thead>
    <tr>
      <th rowspan="2">Criterion</th>
      <th rowspan="2">Weight</th>
      <th colspan="2">PostgreSQL</th>
      <th colspan="2">MySQL</th>
      <th colspan="2">MongoDB</th>
    </tr>
    <tr>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Driver / ORM / migrations</td><td>3</td><td>5</td><td>15</td><td>4</td><td>12</td><td>4</td><td>12</td></tr>
    <tr><td>Flexible node config & payloads</td><td>2</td><td>4</td><td>8</td><td>3</td><td>6</td><td>5</td><td>10</td></tr>
    <tr><td>Spike distance / team fluency</td><td>2</td><td>4</td><td>8</td><td>2</td><td>4</td><td>5</td><td>10</td></tr>
    <tr><td>Launch with Docker</td><td>2</td><td>5</td><td>10</td><td>2</td><td>4</td><td>5</td><td>10</td></tr>
    <tr><td colspan="2"><strong>TOTAL</strong></td><td></td><td><strong>41</strong></td><td></td><td><strong>26</strong></td><td></td><td><strong>42</strong></td></tr>
  </tbody>
</table>
