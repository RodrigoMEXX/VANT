# Program Grid Selection and Keyboard Design

## Intent

Make the programme spreadsheet faster and visually quieter for coaches who build sessions on desktop and mobile. Exercise rows should stay on one compact line, support batch operations, and remain fully usable without a mouse.

## Chosen interaction

- Remove the up/down buttons and the per-row delete button from the exercise cell.
- Keep one compact line containing the drag/selection grip, optional A1/A2 label, exercise name, and optional play button.
- Desktop: pressing and sweeping across unselected row grips selects every crossed row. Dragging a row that is already selected reorders the selected block; dragging an unselected row reorders that single row.
- Mobile: a 420 ms press selects the first row and enables selection mode. Further taps toggle rows. Dragging a selected grip reorders the selected block.
- A sticky contextual toolbar appears for one or more selected rows with Copy, Delete, Create superserie, Remove superserie, and Cancel.
- Copy inserts independent duplicates immediately after the final selected row, gives every copy a new id, and remaps copied superserie ids so originals and copies never share a group.
- Delete removes all selected exercises and clears any one-member superserie left behind.
- Arrow keys navigate the spreadsheet inputs by row and column. Tab and Shift+Tab retain linear navigation. Enter in the smart row never guesses a catalogue result.

## Approaches considered

1. Separate selection checkboxes and drag handles. Clear but too visually busy for the compact cell the coach requested.
2. A dedicated selection mode toggled by a toolbar button. Predictable, but adds a mode switch that slows repeated editing.
3. One grip with gesture-aware behavior. Chosen because it preserves a single-line cell: sweep selects, an already-selected row drags, and mobile long-press enters selection mode.

## Constraints

- No new drag-and-drop dependency.
- Preserve the existing OpenGym athlete routine format and `sg` superset compilation.
- Empty smart rows are never persisted or shown to athletes.
- Existing dark/light theme tokens and responsive card layout remain intact.

## Success criteria

- No up/down or inline delete controls appear inside a normal exercise row.
- Batch copy and delete work for one or many selected rows.
- Superset labels stay compact and accurate after copying, deleting, or reordering.
- The name cell is one visual line at desktop and mobile widths.
- Arrow keys move focus to the expected adjacent editable cell without changing exercise values.
