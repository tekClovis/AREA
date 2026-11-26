# Persistence — weighted decision matrix

Fill **after** the spikes. Method: `resources/area-bootstrap.pdf`, *The weighted decision matrix*.

## 1. Criteria (lock before anyone scores)

Weight meaning: 1 = nice to have · 2 = affects delivery speed or quality · 3 = critical, failing it blocks a required feature or the deadline

| # | Criterion | Weight (1–3) | What it measures |
| --- | --- | --- | --- |
| 1 | Integrity & transactions | 3 | Foreign keys, constraints and atomic saves for users, linked identities, workflows, tokens |
| 2 | Hook dedup & job queueing | 3 | Unique constraints, upsert, SKIP LOCKED-style claiming so an occurrence is never handled twice |
| 3 | Driver / ORM / migrations | 3 | Maturity in the chosen backend language (lock backend first) |
| 4 | Flexible node config & payloads | 2 | JSONB vs JSON vs documents for node parameters and published keys |
| 5 | Ops: backup & encryption at rest | 2 | Backup/restore and at-rest encryption options (SYS-BACKUP, SEC-CRYPTO) |
| 6 | Spike distance / team fluency | 2 | How far the spike got within its timebox (from DISTANCE.md); scored here only |

## 2. Individual scores (1–5, fill alone, no discussion)

Copy one table per member. Total = score × weight.

### Member: <name>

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
    <tr><td>Integrity & transactions</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Hook dedup & job queueing</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Driver / ORM / migrations</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Flexible node config & payloads</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Ops: backup & encryption at rest</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Spike distance / team fluency</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td colspan="2"><strong>TOTAL</strong></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  </tbody>
</table>

## 3. Divergences (> 2 points between two members)

| Criterion | Option | Members | Scores | Finding |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |
