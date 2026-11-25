# Program Builder Selection and Preview Drawer Plan

**Goal:** Give the trainer the full spreadsheet width by default, make exercise lookup explicit, and add fast row selection, supersets, deletion, and reordering across desktop and touch devices.

## Task 1: Collapsible athlete preview

- Add a `Vista del cliente` control to the program header.
- Keep the preview closed by default and render it as a right-side drawer with a close control.
- Preserve the active-session preview and responsive full-height drawer behavior.
- Cover open, close, and active-session updates in the component test.

## Task 2: Explicit library selection

- Keep the smart trailing row, but show matching catalogue results inside the editor instead of a clipped overlay.
- Do not let plain Enter guess the first result.
- Support Arrow Up/Down plus Enter for an explicit highlighted result, as well as click/touch selection.
- Keep the custom exercise fast-save and form options for searches without matches.

## Task 3: Row tools, selection, supersets, and order

- Put compact select, drag, and delete controls beside the exercise name so they remain visible without horizontal scrolling.
- Support click selection and long-press selection on touch.
- Show a contextual selection bar; two or more selected rows can become one superset, and grouped rows can be ungrouped.
- Label grouped rows and the athlete preview as A1/A2/A3, B1/B2, and so on according to group order.
- Support drag-and-drop reordering on desktop and pointer-drag reordering on touch, with accessible move-up/down fallbacks.

## Task 4: Native output and verification

- Preserve the existing `group` field through the server boundary and compile it to openGym's native `sg` exercise field.
- Add schema/compiler coverage for supersets.
- Run the program-builder tests, trainer flow tests, API program tests, and production frontend build.
- Verify the complete interaction in the local browser at desktop width.
