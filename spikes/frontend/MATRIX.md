# Frontend — weighted decision matrix

Fill **after** the spikes. Method: `resources/area-bootstrap.pdf`, *The weighted decision matrix*.

## 1. Criteria (lock before anyone scores)

Weight meaning: 1 = nice to have · 2 = affects delivery speed or quality · 3 = critical, failing it blocks a required feature or the deadline

| # | Criterion | Weight (1–3) | What it measures |
| --- | --- | --- | --- |
| 1 | Builder feasibility | 3 | Libraries for a canvas or step-list workflow builder and the node data-mapping editor |
| 2 | Spike distance / team fluency | 3 | How far the spike got within its timebox (from DISTANCE.md); scored here only |
| 3 | WCAG AA | 3 | Accessible component libraries and audit tooling (axe, Lighthouse) |
| 4 | i18n | 2 | Translation library quality, runtime language switch |
| 5 | Typed API client | 2 | Generating a typed client from the server's OpenAPI description |
| 6 | Testing | 1 | Component and end-to-end test tooling |

## 2. Individual scores (1–5, fill alone, no discussion)

Copy one table per member. Total = score × weight.

### Member: <name>

<table>
  <thead>
    <tr>
      <th rowspan="2">Criterion</th>
      <th rowspan="2">Weight</th>
      <th colspan="2">Svelte</th>
      <th colspan="2">Angular</th>
      <th colspan="2">React (TSX)</th>
    </tr>
    <tr>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Builder feasibility</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Spike distance / team fluency</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>WCAG AA</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>i18n</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Typed API client</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Testing</td><td>1</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td colspan="2"><strong>TOTAL</strong></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  </tbody>
</table>

### Member: Célestin

<table>
  <thead>
    <tr>
      <th rowspan="2">Criterion</th>
      <th rowspan="2">Weight</th>
      <th colspan="2">Svelte</th>
      <th colspan="2">Angular</th>
      <th colspan="2">React (TSX)</th>
    </tr>
    <tr>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Builder feasibility</td><td>3</td><td></td><td></td><td>3</td><td>9</td><td>5</td><td>15</td></tr>
    <tr><td>Spike distance / team fluency</td><td>3</td><td></td><td></td><td>3</td><td>9</td><td>4</td><td>12</td></tr>
    <tr><td>WCAG AA</td><td>3</td><td></td><td></td><td>4</td><td>12</td><td>5</td><td>15</td></tr>
    <tr><td>i18n</td><td>2</td><td></td><td></td><td>5</td><td>10</td><td>4</td><td>8</td></tr>
    <tr><td>Typed API client</td><td>2</td><td></td><td></td><td>4</td><td>8</td><td>5</td><td>10</td></tr>
    <tr><td>Testing</td><td>1</td><td></td><td></td><td>4</td><td>4</td><td>5</td><td>5</td></tr>
    <tr><td colspan="2"><strong>TOTAL</strong></td><td></td><td><strong></strong></td><td></td><td><strong>52</strong></td><td></td><td><strong>65</strong></td></tr>
  </tbody>
</table>

## 3. Divergences (> 2 points between two members)

| Criterion | Option | Members | Scores | Finding |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |