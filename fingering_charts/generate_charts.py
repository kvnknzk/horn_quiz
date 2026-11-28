#!/usr/bin/env python3
"""
Generate two minimalist, print-ready static HTML French horn fingering charts:
  - fingering_charts/fingering-chart-f.html   (Written in Horn in F)
  - fingering_charts/fingering-chart-eb.html  (Written in Horn in Eb / Es)

Both charts are aligned by CONCERT PITCH (F1 = MIDI 29 through A5 = MIDI 81,
53 chromatic notes, no duplicated notes across clefs), rising naturally across
6 systems of up to 9 notes per row (3 Bass Clef rows -> 3 Treble Clef rows)
sized to fit cleanly on 1 A4 portrait page.

Usage:
  python3 fingering_charts/generate_charts.py
"""

import json
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT_DIR = Path(__file__).resolve().parent
REPO_DIR = OUT_DIR.parent


def extract_music_data():
    """Import js/music.js in Node and build concert-pitch-aligned chart data for F and Eb."""
    node_script = r"""
    import * as m from './js/music.js';

    // Extended pedal-register double horn fingerings below concert Bb1 (34) down to F1 (29)
    // (written C2 = 2 ledger lines below bass clef in F, written D2 in Eb)
    const LOW_EXT_FINGERINGS = {
      29: { B: ['13'], F: ['0'] },
      30: { B: ['23'], F: [] },
      31: { B: ['12'], F: [] },
      32: { B: ['1'],  F: [] },
      33: { B: ['2'],  F: [] },
    };

    // Extended high-register double horn fingerings above concert F5 (77) up to A5 (81)
    // (written C#6..E6 in F, written D#6..F#6/Gb6 in Eb)
    const HIGH_EXT_FINGERINGS = {
      78: { B: ['12', '23'], F: ['12', '2'] },
      79: { B: ['1', '12'],  F: ['1', '0'] },
      80: { B: ['2', '1'],   F: ['2'] },
      81: { B: ['0', '2'],   F: ['0'] },
    };

    function getFingerings(concertMidi) {
      if (LOW_EXT_FINGERINGS[concertMidi]) {
        return LOW_EXT_FINGERINGS[concertMidi];
      }
      if (HIGH_EXT_FINGERINGS[concertMidi]) {
        return HIGH_EXT_FINGERINGS[concertMidi];
      }
      return m.getFingeringsForMidi(concertMidi);
    }

    // Standard preferred side(s) on a modern F/Bb double horn (Bb-dominant school)
    // by concert MIDI pitch:
    //   29 (F1):          F      (pedal F fundamental; avoids B 13)
    //   30-34 (F#1-Bb1):  B      (B-only gap on F)
    //   35-41 (B1-F2):    F      (F-only 35-39; avoids sharp B 123/13 on E2-F2)
    //   42-44 (F#2-Ab2):  B      (avoids sharp/stuffy F 123/13/23)
    //   45-46 (A2-Bb2):   B & F  (both sides commonly used)
    //   47-48 (B2-C3):    F      (F 2/0; avoids sharp B 123/13)
    //   49-58 (C#3-Bb3):  B      (Bb-dominant from Cis/Des3 upward)
    //   59-60 (B3-C4):    F      (F 2/0 exception; avoids flat 5th / sharp 6th on B)
    //   61-81 (C#4-A5):   B      (Bb-dominant upper register)
    function getPreferredSides(concertMidi) {
      if (concertMidi <= 29) return ['F'];
      if (concertMidi <= 34) return ['B'];
      if (concertMidi <= 41) return ['F'];
      if (concertMidi <= 44) return ['B'];
      if (concertMidi <= 46) return ['B', 'F'];
      if (concertMidi <= 48) return ['F'];
      if (concertMidi <= 58) return ['B'];
      if (concertMidi <= 60) return ['F'];
      return ['B'];
    }

    const WRITTEN_SPELLINGS = [
      [{ letter: 'C', acc: '' }],
      [{ letter: 'C', acc: '#' }, { letter: 'D', acc: 'b' }],
      [{ letter: 'D', acc: '' }],
      [{ letter: 'D', acc: '#' }, { letter: 'E', acc: 'b' }],
      [{ letter: 'E', acc: '' }],
      [{ letter: 'F', acc: '' }],
      [{ letter: 'F', acc: '#' }, { letter: 'G', acc: 'b' }],
      [{ letter: 'G', acc: '' }],
      [{ letter: 'G', acc: '#' }, { letter: 'A', acc: 'b' }],
      [{ letter: 'A', acc: '' }],
      [{ letter: 'A', acc: '#' }, { letter: 'B', acc: 'b' }],
      [{ letter: 'B', acc: '' }],
    ];

    // 53 chromatic notes (Concert F1=29 .. A5=81) across 6 rows of 9 (last row 8)
    // Bass Clef:   Rows 1-3 (Concert F1..G3   -> F: C2..D4,  Eb: D2..E4)
    // Treble Clef: Rows 4-6 (Concert G#3..A5  -> F: D#4..E6, Eb: F4..F#6/Gb6)
    const ROW_DEFS = [
      { clef: 'bass',   startConcert: 29, endConcert: 37, staveY: -28, svgHeight: 84  },
      { clef: 'bass',   startConcert: 38, endConcert: 46, staveY: -24, svgHeight: 68  },
      { clef: 'bass',   startConcert: 47, endConcert: 55, staveY: -8,  svgHeight: 74  },
      { clef: 'treble', startConcert: 56, endConcert: 64, staveY: -26, svgHeight: 70  },
      { clef: 'treble', startConcert: 65, endConcert: 73, staveY: -14, svgHeight: 80  },
      { clef: 'treble', startConcert: 74, endConcert: 81, staveY: 26,  svgHeight: 120 },
    ];

    function buildRowsForKey(hornKeyId) {
      const keyInfo = m.HORN_KEYS[hornKeyId];
      const transposeUp = -keyInfo.semitones;

      const rows = ROW_DEFS.map((rd) => {
        const columns = [];
        for (let concertMidi = rd.startConcert; concertMidi <= rd.endConcert; concertMidi++) {
          const writtenMidi = concertMidi + transposeUp;
          const pc = ((writtenMidi % 12) + 12) % 12;
          const octave = Math.floor(writtenMidi / 12) - 1;
          const spellings = WRITTEN_SPELLINGS[pc].map((s) => ({
            letter: s.letter,
            accidental: s.acc,
            octave,
            vexKey: `${s.letter.toLowerCase()}${s.acc}/${octave}`,
          }));

          const concertPc = ((concertMidi % 12) + 12) % 12;
          const concertOctave = Math.floor(concertMidi / 12) - 1;
          const concertPcInfo = m.GERMAN_PITCH_CLASSES[concertPc];
          const concertLabel = concertPcInfo.flat
            ? `${concertPcInfo.sharp}/${concertPcInfo.flat}${concertOctave}`
            : `${concertPcInfo.sharp}${concertOctave}`;

          const fingerings = getFingerings(concertMidi);

          columns.push({
            concertMidi,
            concertLabel,
            writtenMidi,
            isAccidental: spellings.length > 1,
            spellings,
            preferredSides: getPreferredSides(concertMidi),
            B: fingerings.B,
            F: fingerings.F,
          });
        }
        return { ...rd, columns };
      });

      return {
        keyId: hornKeyId,
        keyInfo,
        rows,
      };
    }

    console.log(JSON.stringify({
      F: buildRowsForKey('F'),
      Eb: buildRowsForKey('Eb'),
    }));
    """
    res = subprocess.run(
        ["node", "--input-type=module", "-e", node_script],
        cwd=str(REPO_DIR),
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(res.stdout)


def extract_bravura_data_uri():
    """Extract the embedded Bravura WOFF2 data URI from vendor/vexflow.js."""
    src = (REPO_DIR / "vendor" / "vexflow.js").read_text(encoding="utf-8")
    marker = 'load("Bravura","'
    idx = src.index(marker) + len(marker)
    end = src.index('"', idx)
    return src[idx:end]


VEXFLOW_RENDER_JS = r"""
({ rows, totalWidth, clefMargin, maxCols }) => {
  const VF = window.VexFlow;
  const { Renderer, Stave, StaveNote, Accidental, TickContext } = VF;
  const results = [];
  const colWidth = (totalWidth - clefMargin) / maxCols;

  for (const row of rows) {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const colCount = row.columns.length;
    const staveWidth = clefMargin + colCount * colWidth;
    const width = totalWidth;
    const height = row.svgHeight;

    const renderer = new Renderer(container, Renderer.Backends.SVG);
    renderer.resize(width, height);
    const context = renderer.getContext();

    // Draw stave spanning exactly the active columns
    const stave = new Stave(0, row.staveY, staveWidth);
    stave.addClef(row.clef);
    stave.setContext(context).draw();

    const svg = container.querySelector('svg');
    const bgGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    bgGroup.setAttribute('class', 'col-guides');

    for (let i = 0; i < colCount; i++) {
      const colLeft = clefMargin + i * colWidth;
      if (row.columns[i].isAccidental) {
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', colLeft.toFixed(2));
        rect.setAttribute('y', '0');
        rect.setAttribute('width', colWidth.toFixed(2));
        rect.setAttribute('height', String(height));
        rect.setAttribute('fill', '#f6f5f2');
        rect.setAttribute('stroke', 'none');
        bgGroup.appendChild(rect);
      }
    }
    svg.insertBefore(bgGroup, svg.firstChild);

    // Draw each column's note(s) and visually center them via exact getBBox()
    const noteStartX = stave.getNoteStartX();
    for (let i = 0; i < colCount; i++) {
      const col = row.columns[i];
      const colCenter = clefMargin + (i + 0.5) * colWidth;

      if (col.spellings.length === 1) {
        const sp = col.spellings[0];
        const note = new StaveNote({
          keys: [sp.vexKey],
          clef: row.clef,
          duration: 'w',
        });
        note.setStave(stave);
        const tc = new TickContext();
        tc.addTickable(note).preFormat();
        tc.setX(colCenter - noteStartX - 8);
        note.setContext(context).draw();

        const noteEl = note.getSVGElement();
        if (noteEl) {
          const headEl = noteEl.querySelector('.vf-notehead') || noteEl;
          const bb = headEl.getBBox();
          const dx = colCenter - (bb.x + bb.width / 2);
          noteEl.setAttribute('transform', `translate(${dx.toFixed(2)}, 0)`);
        }
      } else {
        const initialOffsets = [-16, 12];
        const drawnEls = [];
        col.spellings.forEach((sp, idx) => {
          const note = new StaveNote({
            keys: [sp.vexKey],
            clef: row.clef,
            duration: 'w',
          });
          if (sp.accidental) {
            note.addModifier(new Accidental(sp.accidental), 0);
          }
          note.setStave(stave);
          const tc = new TickContext();
          tc.addTickable(note).preFormat();
          tc.setX(colCenter + initialOffsets[idx] - noteStartX);
          note.setContext(context).draw();
          const el = note.getSVGElement();
          if (el) drawnEls.push(el);
        });

        if (drawnEls.length === 2) {
          let minX = Infinity;
          let maxX = -Infinity;
          for (const el of drawnEls) {
            const parts = el.querySelectorAll('.vf-notehead, .vf-modifiers, text');
            const targets = parts.length > 0 ? parts : [el];
            for (const t of targets) {
              const bb = t.getBBox();
              if (bb.width > 0) {
                minX = Math.min(minX, bb.x);
                maxX = Math.max(maxX, bb.x + bb.width);
              }
            }
          }
          if (Number.isFinite(minX) && Number.isFinite(maxX)) {
            const pairCenter = (minX + maxX) / 2;
            const dx = colCenter - pairCenter;
            for (const el of drawnEls) {
              el.setAttribute('transform', `translate(${dx.toFixed(2)}, 0)`);
            }
          }
        }
      }
    }

    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.removeAttribute('style');
    svg.setAttribute('style', 'width: 100%; height: auto; display: block;');

    results.push(svg.outerHTML);
    container.remove();
  }
  return results;
}
"""


def format_fingering_html(valves, is_preferred=True):
    if not valves:
        return '<span class="fing-empty">—</span>'
    primary_cls = "fing-primary" if is_preferred else "fing-secondary"
    primary = f'<span class="{primary_cls}">{valves[0]}</span>'
    if len(valves) == 1:
        return primary
    alts = "/".join(valves[1:])
    return f'{primary}<span class="fing-alt">/{alts}</span>'


def build_html(key_data, svgs, bravura_uri, total_width=720, clef_margin=46, max_cols=9):
    key_id = key_data["keyId"]
    if key_id == "F":
        title = "Horn in F — Fingerings"
        heading = "Horn in F"
    else:
        title = "Horn in E♭ (Es) — Fingerings"
        heading = "Horn in E♭ (Es)"

    clef_pct = (clef_margin / total_width) * 100.0
    col_pct = ((total_width - clef_margin) / max_cols / total_width) * 100.0

    row_blocks = []
    for row, svg_markup in zip(key_data["rows"], svgs):
        b_cells = []
        f_cells = []
        p_cells = []
        for col in row["columns"]:
            acc_cls = " is-acc" if col["isAccidental"] else ""
            pref = set(col.get("preferredSides", ["B", "F"]))
            b_cells.append(
                f'<div class="cell{acc_cls}">{format_fingering_html(col["B"], "B" in pref)}</div>'
            )
            f_cells.append(
                f'<div class="cell{acc_cls}">{format_fingering_html(col["F"], "F" in pref)}</div>'
            )
            p_cells.append(f'<div class="cell cell-pitch{acc_cls}">{col["concertLabel"]}</div>')
        for _ in range(max_cols - len(row["columns"])):
            b_cells.append('<div class="cell is-pad"></div>')
            f_cells.append('<div class="cell is-pad"></div>')
            p_cells.append('<div class="cell cell-pitch is-pad"></div>')

        row_blocks.append(f"""
        <section class="system">
          <div class="staff-wrap">{svg_markup}</div>
          <div class="fing-row row-b">
            <div class="side-label side-b">B</div>
            {''.join(b_cells)}
          </div>
          <div class="fing-row row-f">
            <div class="side-label side-f">F</div>
            {''.join(f_cells)}
          </div>
          <div class="fing-row row-pitch">
            <div class="side-label side-pitch">Concert</div>
            {''.join(p_cells)}
          </div>
        </section>
        """)

    html = f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="robots" content="noindex, nofollow">
  <title>{title}</title>
  <style>
    @font-face {{
      font-family: 'Bravura';
      src: url('{bravura_uri}') format('woff2');
      font-weight: normal;
      font-style: normal;
      font-display: block;
    }}

    @page {{
      size: A4 portrait;
      margin: 8mm 10mm;
    }}

    *, *::before, *::after {{
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }}

    :root {{
      --ink: #111110;
      --ink-muted: #76726a;
      --accent: #8f6014;
      --acc-tint: #f6f5f2;
      --rule: #e4e2dc;
      --rule-strong: #c8c5bc;
      --surface: #ffffff;
      --page-bg: #f0eee9;
    }}

    html, body {{
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: var(--ink);
      background: var(--page-bg);
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }}

    .sheet {{
      width: 190mm;
      max-width: 100%;
      margin: 14px auto;
      padding: 6mm 8mm 5mm;
      background: var(--surface);
      box-shadow: 0 6px 24px rgba(0, 0, 0, 0.08);
      border-radius: 3px;
    }}

    .sheet-header {{
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 6px;
      margin-bottom: 7px;
      border-bottom: 1.5px solid var(--ink);
    }}

    .sheet-legend {{
      font-size: 8pt;
      font-weight: 400;
      color: var(--ink-muted);
      letter-spacing: 0.01em;
    }}

    .sheet-legend strong {{
      font-weight: 700;
      color: var(--ink);
    }}

    h1 {{
      font-family: Georgia, "Times New Roman", serif;
      font-size: 17pt;
      font-weight: 700;
      letter-spacing: -0.015em;
      line-height: 1;
      color: var(--ink);
    }}

    .systems {{
      display: flex;
      flex-direction: column;
      gap: 6px;
    }}

    .system {{
      break-inside: avoid;
      page-break-inside: avoid;
    }}

    .staff-wrap {{
      width: 100%;
      line-height: 0;
    }}

    .fing-row {{
      display: grid;
      grid-template-columns: {clef_pct:.4f}% repeat({max_cols}, {col_pct:.4f}%);
      align-items: stretch;
    }}

    .row-b {{
      border-top: 1px solid var(--rule-strong);
      border-bottom: 0.5px solid var(--rule);
    }}

    .row-f {{
      border-bottom: 0.5px solid var(--rule);
    }}

    .row-pitch {{
      border-bottom: 1px solid var(--rule-strong);
    }}

    .side-label {{
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 700;
      letter-spacing: 0.02em;
      user-select: none;
    }}

    .side-b {{
      font-size: 8.5pt;
      color: var(--accent);
    }}

    .side-f {{
      font-size: 8.5pt;
      color: var(--ink-muted);
    }}

    .side-pitch {{
      font-size: 6pt;
      font-weight: 600;
      color: var(--ink-muted);
    }}

    .cell {{
      display: flex;
      align-items: baseline;
      justify-content: center;
      padding: 2.5px 1px;
      line-height: 1.12;
      white-space: nowrap;
    }}

    .row-b .cell,
    .row-f .cell {{
      min-height: 21px;
    }}

    .cell.is-acc {{
      background: var(--acc-tint);
    }}

    .fing-primary {{
      font-size: 11pt;
      font-weight: 700;
      color: var(--ink);
      letter-spacing: 0.015em;
    }}

    .fing-secondary {{
      font-size: 9.5pt;
      font-weight: 400;
      color: var(--ink-muted);
      letter-spacing: 0.01em;
    }}

    .fing-alt {{
      font-size: 7.5pt;
      font-weight: 500;
      color: var(--ink-muted);
      margin-left: 1px;
    }}

    .fing-secondary + .fing-alt {{
      font-weight: 400;
    }}

    .fing-empty {{
      font-size: 9pt;
      color: #c2beb4;
    }}

    .cell-pitch {{
      padding: 1.5px 1px 2px;
      font-size: 7pt;
      font-weight: 500;
      color: var(--ink-muted);
      line-height: 1.15;
    }}

    @media print {{
      html, body {{
        background: #ffffff;
      }}
      .sheet {{
        width: 100%;
        margin: 0;
        padding: 0;
        box-shadow: none;
        border-radius: 0;
      }}
    }}
  </style>
</head>
<body>
  <main class="sheet">
    <header class="sheet-header">
      <h1>{heading}</h1>
      <span class="sheet-legend"><strong>Bold</strong> = standard side</span>
    </header>

    <div class="systems">
      {''.join(row_blocks)}
    </div>
  </main>
</body>
</html>
"""
    return html


def main():
    data = extract_music_data()
    bravura_uri = extract_bravura_data_uri()
    vexflow_path = REPO_DIR / "vendor" / "vexflow.js"
    total_width = 720
    clef_margin = 46
    max_cols = 9

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.set_content("<!DOCTYPE html><html><body></body></html>")
        page.add_script_tag(path=str(vexflow_path))
        page.evaluate("() => document.fonts.ready")

        outputs = [
            ("F", OUT_DIR / "fingering-chart-f.html"),
            ("Eb", OUT_DIR / "fingering-chart-eb.html"),
        ]

        for key_id, out_path in outputs:
            key_data = data[key_id]
            svgs = page.evaluate(
                VEXFLOW_RENDER_JS,
                {
                    "rows": key_data["rows"],
                    "totalWidth": total_width,
                    "clefMargin": clef_margin,
                    "maxCols": max_cols,
                },
            )
            html = build_html(
                key_data,
                svgs,
                bravura_uri,
                total_width=total_width,
                clef_margin=clef_margin,
                max_cols=max_cols,
            )
            out_path.write_text(html, encoding="utf-8")
            print(f"Wrote {out_path} ({len(html):,} bytes)")

        browser.close()


if __name__ == "__main__":
    main()
