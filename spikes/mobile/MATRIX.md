# Mobile — weighted decision matrix

Fill **after** the spikes. Method: `resources/area-bootstrap.pdf`, *The weighted decision matrix*.

## 1. Criteria (lock before anyone scores)

Weight meaning: 1 = nice to have · 2 = affects delivery speed or quality · 3 = critical, failing it blocks a required feature or the deadline

| # | Criterion | Weight (1–3) | What it measures |
| --- | --- | --- | --- |
| 1 | Android build in Docker | 3 | Docker Compose reproducibly produces an installable APK |
| 2 | Spike distance / team fluency | 3 | How far the spike got within its timebox (from DISTANCE.md); scored here only |
| 3 | Accessibility | 2 | TalkBack support, AA contrast and touch-target sizes |
| 4 | i18n | 2 | Translation library quality, runtime language switch |
| 5 | Reuse with web client | 2 | Shared language, types and API client with the web client |
| 6 | Typed API client & server URL | 1 | Typed OpenAPI client and a runtime-configurable server address |

## 2. Individual scores (1–5, fill alone, no discussion)

Copy one table per member. Total = score × weight.

### Member: Clovis Nédélec

<table>
  <thead>
    <tr>
      <th rowspan="2">Criterion</th>
      <th rowspan="2">Weight</th>
      <th colspan="2">Kotlin (Android)</th>
      <th colspan="2">React Native (Expo)</th>
      <th colspan="2">Flutter</th>
    </tr>
    <tr>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Android build in Docker</td><td>3</td><td></td><td></td><td>5</td><td>15</td><td></td><td></td></tr>
    <tr><td>Spike distance / team fluency</td><td>3</td><td></td><td></td><td>5</td><td>15</td><td></td><td></td></tr>
    <tr><td>Accessibility</td><td>2</td><td></td><td></td><td>4</td><td>8</td><td></td><td></td></tr>
    <tr><td>i18n</td><td>2</td><td></td><td></td><td>4</td><td>8</td><td></td><td></td></tr>
    <tr><td>Reuse with web client</td><td>2</td><td></td><td></td><td>4</td><td>8</td><td></td><td></td></tr>
    <tr><td>Typed API client & server URL</td><td>1</td><td></td><td></td><td>3</td><td>3</td><td></td><td></td></tr>
    <tr><td colspan="2"><strong>TOTAL</strong></td><td></td><td></td><td></td><td><strong>57</strong></td><td></td><td></td></tr>
  </tbody>
</table>

### Member: Paul Dunas

<table>
  <thead>
    <tr>
      <th rowspan="2">Criterion</th>
      <th rowspan="2">Weight</th>
      <th colspan="2">Kotlin (Android)</th>
      <th colspan="2">React Native (Expo)</th>
      <th colspan="2">Flutter</th>
    </tr>
    <tr>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
      <th>Score</th><th>Total</th>
    </tr>
  </thead>
  <tbody>
    <tr><td>Android build in Docker</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Spike distance / team fluency</td><td>3</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Accessibility</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>i18n</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Reuse with web client</td><td>2</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td>Typed API client & server URL</td><td>1</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
    <tr><td colspan="2"><strong>TOTAL</strong></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>
  </tbody>
</table>

## 3. Divergences (> 2 points between two members)

| Criterion | Option | Members | Scores | Finding |
| --- | --- | --- | --- | --- |
|  |  |  |  |  |
