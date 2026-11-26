# Design QA

## Evidence

- Source visual truth
  - `/var/folders/tf/zlj1pwcd2jlbrtyf69mycvvm0000gn/T/codex-clipboard-40c6f6bf-b0bf-4020-a944-67a2f134f5f2.png` (1642 × 162 px), variable-series badge wrapping to two lines.
  - `/var/folders/tf/zlj1pwcd2jlbrtyf69mycvvm0000gn/T/codex-clipboard-8b884431-a3c1-4bf7-b7d1-221fe2e64e00.png` (572 × 490 px), duration, distance, unit, and load split across four columns.
- Browser-rendered implementation
  - `design-implementation-full.png` (797 × 498 px), captured from the local trainer programme route.
  - `design-implementation-variable-row.png` (370 × 58 px), focused badge evidence.
  - `design-implementation-grid.png` (377 × 360 px), focused grid evidence.
- Combined comparison evidence
  - `design-qa-variable-comparison.jpg` (588 × 116 px).
  - `design-qa-grid-comparison.jpg` (796 × 360 px).
- Browser viewport override: 1600 × 1000 CSS px. The in-app browser returned a 797 × 498 px half-density capture. Focused comparisons normalize both source and implementation to the same displayed height before comparison.
- State: light theme, programme editor, first week and first session expanded, mixed isometric, sprint, running, and strength rows.
- Primary interactions tested: opening variable series, ArrowRight within a row, ArrowDown in the same field, Enter wrapping to the next row, and closing the panel.
- Browser console errors: none.

## Findings

No actionable P0, P1, or P2 differences remain for the requested changes.

- The variable-series badge is now a single line inside an 84 px series column. Measured text width and available width are both 67 px, with a 51 px row height and no overflow.
- Duration, distance, unit, load, and cardio speed are condensed into one `Dosis` column. Applicable controls stay inline, including duration plus optional load and distance plus optional load.
- Typography follows the existing openGym controls and remains legible at the compact size.
- Spacing and layout preserve the spreadsheet rhythm and visible grid boundaries. No requested cell wraps into a second row.
- Colors use the existing theme tokens. The light implementation versus dark source is an intentional theme-state difference, not design drift.
- No new image assets or approximate icons were introduced.
- Copy is concise and the unit suffixes make each value readable without another column.

## Comparison history

1. Initial implementation measurement found the `2 variables` label had a 46 px scroll width inside 37 px of available space, so it was still clipped despite `white-space: nowrap`.
2. The series column was fixed at 84 px and recaptured. The badge now has 67 px of content and 67 px of available width, with no clipping or extra row height.
3. The compact dose grid was recaptured with mixed exercise kinds. The four source columns are represented by one `Dosis` column with typed inline controls.

## Follow-up polish

- P3: a future pass may also condense RIR and RPE into one adaptive effort column when a session mixes many exercise kinds. This is outside the current request and does not block the compact dose workflow.

final result: passed
