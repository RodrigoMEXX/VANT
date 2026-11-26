# Trainer exercise library design

> **Updated 2026-11-25:** The trainer route reuses the original openGym `views/Library.jsx`
> screen directly. The separate trainer presentation described below was removed so search,
> filters, media, personal exercises and future upstream improvements have one implementation.

## Intent

Turn the trainer Library route from a placeholder into the reusable exercise source for programme
building. A trainer should create an exercise once, find it immediately in every programme, and
still be able to capture an unstructured name without interrupting fast spreadsheet entry.

## Goals

- Search and browse the existing openGym catalogue from the trainer workspace.
- Show the trainer's own exercises before catalogue results and make their incomplete state clear.
- Create a reusable exercise with name, muscle group, equipment and optional HTTPS video.
- Edit or delete the trainer's reusable exercises safely.
- Make reusable exercises available in the programme autocomplete immediately.
- When the builder's detailed form creates an exercise, save it to the reusable library and insert
  that same exercise reference into the programme row.
- Keep “Guardar solo el nombre” programme-local and marked `Ficha pendiente`; it must not pollute
  the reusable library.

## Non-goals

- No mobile-specific trainer layout in this increment.
- No public marketplace, gym-wide sharing, approvals, pricing or exercise ownership transfer.
- No changes to the athlete's Library, workout or exercise-detail experience.
- No migration of existing name-only programme rows into the library automatically.

## Constraints

- Reuse openGym's synced `S.customEx` collection and the existing catalogue rather than adding a
  second exercise database.
- Preserve catalogue exercises as read-only.
- A reusable custom exercise uses the native custom-exercise shape so existing sync, backup and
  exercise lookup keep working.
- Deletion follows openGym's native custom-exercise safety rules for the trainer's own athlete
  routines and history. Existing trainer programme rows and published snapshots keep their
  embedded name and metadata and are not rewritten.
- Video links accept only safe HTTPS URLs; no false play button appears when no video exists.

## Approaches considered

1. **Original openGym Library component (chosen).** `#/trainer/library` renders the existing
   screen directly. Catalogue plus synced native custom exercises, detailed creation and every
   upstream improvement stay in one implementation; fast name-only capture remains local to the
   programme builder.
2. **Per-programme exercises.** Simpler storage but creates duplicate fichas and makes corrections
   inconsistent across programmes.
3. **Separate trainer database.** Creates a clean future commercial boundary, but duplicates the
   current exercise system before public sharing or organizations require it.

## Experience

`#/trainer/library` opens the original openGym Exercises screen inside the trainer shell, including
its search, filters, body-part chips, list/card toggle, media, exercise details and native custom
exercise creation. No trainer-only presentation layer sits between the route and that component.

Creating or editing opens a focused form for name, muscle group, equipment and video. Saving writes
through the existing synced store. Deleting uses openGym's existing confirmation and history
safety behavior; trainer programme rows and published snapshots are not rewritten.

In the spreadsheet builder, selecting a reusable custom exercise behaves like selecting a catalogue
exercise. Completing the detailed form first saves the exercise to `S.customEx`, then inserts its id
and metadata in the row. Saving only the name continues to insert a local personal row with
`pending: true` and no reusable exercise id.

## Quality and safety

- Model tests cover normalization, safe video URLs, create/update/delete and catalogue immutability.
- Component tests cover search, filters, form validation, editing and deletion confirmation.
- Builder integration tests prove detailed creation is reusable while fast save remains local.
- Existing trainer flow, locale checks, web build and API tests remain green.

