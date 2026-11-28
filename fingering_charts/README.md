# Printable Fingering Charts

Self-contained, single-page A4 static HTML reference sheets for double French horn (`B` / `F` sides), aligned by concert pitch (`Dis/Es1` to `F5`) from bass clef to treble clef.

## View Online

- [Horn in F Fingering Chart](https://horn-quiz.kvn-knzk.workers.dev/fingering_charts/fingering-chart-f.html)
- [Horn in E♭ (Es) Fingering Chart](https://horn-quiz.kvn-knzk.workers.dev/fingering_charts/fingering-chart-eb.html)

## Files

- [`fingering-chart-f.html`](./fingering-chart-f.html) — Written in **Horn in F** score
- [`fingering-chart-eb.html`](./fingering-chart-eb.html) — Written in **Horn in E♭ (Es)** score
- [`generate_charts.py`](./generate_charts.py) — Generator script using [`../js/music.js`](../js/music.js) and [`../vendor/vexflow.js`](../vendor/vexflow.js)

## Regenerate

Requires Node.js and Python with Playwright (`playwright` + Chromium):

```bash
python3 fingering_charts/generate_charts.py
```
