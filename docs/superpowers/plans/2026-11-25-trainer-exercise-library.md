# Trainer Exercise Library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the trainer Library placeholder with a reusable catalogue and make detailed custom exercises immediately reusable from every programme.

**Architecture:** Keep the native openGym catalogue and synced `S.customEx` as the only exercise sources. A small trainer-library selector/adapter owns filtering and conversion into programme rows; a dedicated trainer view reuses the existing native custom-exercise sheet for creation, editing and deletion. The programme grid delegates detailed creation to that native sheet while quick name-only rows remain local and pending.

**Tech Stack:** React 19, Zustand store, React Router, Vitest/happy-dom, existing openGym exercise catalogue and sheet system.

**Spec:** `docs/superpowers/specs/2026-11-25-trainer-exercise-library-design.md`

## Global Constraints

- Reuse `S.customEx`; do not add a second trainer exercise database.
- Catalogue entries remain read-only.
- Detailed creation is reusable; “Guardar solo el nombre” remains programme-local with `pending: true`.
- Existing programme rows and published snapshots are never rewritten when a library exercise is edited or deleted.
- Video links remain subject to the existing native custom-exercise URL validation.
- No mobile-specific trainer layout and no public/gym-wide exercise sharing in this plan.

## Review Focus

- Empty or whitespace search must not hide the trainer's own exercises or render thousands of catalogue rows at once — Task 1 selector tests.
- A deleted custom exercise still referenced by a programme must compile from its embedded metadata — Task 3 integration test.
- A name-only pending row must never be added to `S.customEx` — Task 3 integration test.
- Catalogue entries must never expose Edit/Delete actions — Task 2 component test.
- Missing or malformed custom-exercise collections must render an empty personal section without crashing — Task 1 selector and Task 2 component tests.

---

### Task 1: Trainer library selector and programme-row adapter

**Files:**
- Create: `frontend/src/trainer/library/model.js`
- Create: `frontend/src/trainer/library/model.test.js`

**Interfaces:**
- Consumes: `allExercises(S)`, `searchExercises(list, query)`, `isCustomEx(exercise)` from `frontend/src/lib/exercises.js`.
- Produces: `trainerLibraryResults(state, filters, limit) -> { own, catalogue, total }` and `trainerProgrammeRow(exercise, id) -> row`.

- [ ] **Step 1: Write failing selector and adapter tests**

Cover these literal outcomes:

- an empty query returns all valid custom exercises first and at most 40 catalogue entries;
- `source: 'own'|'catalogue'|'all'`, body-part and equipment filters narrow the correct source;
- malformed `customEx` is treated as empty;
- a custom exercise becomes `{ id, exerciseId, name, personal: true, muscle, equipment, video }`;
- a catalogue exercise omits `personal`, `muscle` and `equipment` programme-only fields when unnecessary.

- [ ] **Step 2: Run tests and verify RED**

Run: `cd frontend && npx vitest run src/trainer/library/model.test.js`

Expected: FAIL because `model.js` and its exports do not exist.

- [ ] **Step 3: Implement the selector and adapter**

Implement the two exported functions in `model.js`. Filter before applying the limit, preserve custom-first ordering, and use the exercise's native `url`, `gif` or `video` only when present.

- [ ] **Step 4: Run tests and verify GREEN**

Run: `cd frontend && npx vitest run src/trainer/library/model.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/trainer/library/model.js frontend/src/trainer/library/model.test.js
git commit -m "feat: add trainer exercise library model"
```

### Task 2: Trainer library screen and route

**Files:**
- Create: `frontend/src/trainer/library/TrainerLibrary.jsx`
- Create: `frontend/src/trainer/library/TrainerLibrary.test.jsx`
- Modify: `frontend/src/trainer/TrainerShell.jsx`
- Modify: `frontend/src/trainer/trainer.css`

**Interfaces:**
- Consumes: `trainerLibraryResults()` from Task 1; `customExSheet(existing, onDone, prefill)` and `deleteCustomEx(exercise)` from `frontend/src/sheets.jsx`; synced state from `useStore`.
- Produces: the real `#/trainer/library` route and its create/edit/delete/search/filter interactions.

- [ ] **Step 1: Write failing component tests**

Render with real selector data and only mock the global sheet presentation boundary. Assert:

- own exercises appear before catalogue entries;
- search plus source/body-part/equipment filters narrow visible results;
- “Nuevo ejercicio” opens native creation with no existing exercise;
- a custom row exposes Edit and Delete actions;
- a catalogue row exposes neither Edit nor Delete;
- malformed/empty custom state renders a stable empty-personal message.

- [ ] **Step 2: Run tests and verify RED**

Run: `cd frontend && npx vitest run src/trainer/library/TrainerLibrary.test.jsx`

Expected: FAIL because `TrainerLibrary.jsx` does not exist and the route is still a placeholder.

- [ ] **Step 3: Implement `TrainerLibrary` and route it**

Build the desktop/web trainer view with a search input, source chips, body-part and equipment selects, a capped result list and “Mostrar más”. Reuse `customExSheet` for create/edit and `deleteCustomEx` for deletion. Replace only the `/trainer/library` placeholder route in `TrainerShell.jsx`.

- [ ] **Step 4: Add responsive theme-native styles**

Add `.tr-library-*` rules using existing theme variables and the established `color-mix()` fallback convention. Do not add mobile-specific interaction behavior.

- [ ] **Step 5: Run component and compatibility tests**

Run: `cd frontend && npx vitest run src/trainer/library/TrainerLibrary.test.jsx src/App.trainer-workspace.test.jsx src/color-mix-fallback.test.js`

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add frontend/src/trainer/library/TrainerLibrary.jsx frontend/src/trainer/library/TrainerLibrary.test.jsx frontend/src/trainer/TrainerShell.jsx frontend/src/trainer/trainer.css
git commit -m "feat: add trainer exercise library"
```

### Task 3: Reusable detailed creation from the programme grid

**Files:**
- Modify: `frontend/src/trainer/programs/ExerciseGrid.jsx`
- Modify: `frontend/src/trainer/programs/SessionCard.jsx`
- Modify: `frontend/src/trainer/programs/ProgramEditor.jsx`
- Modify: `frontend/src/trainer/programs/ProgramEditor.test.jsx`
- Create: `frontend/src/trainer/programs/ExerciseGrid.test.jsx`

**Interfaces:**
- Consumes: `trainerProgrammeRow(exercise, id)` from Task 1 and `customExSheet(existing, onDone, prefill)`.
- Produces: `ExerciseGrid` prop `onCreateReusable(name, onCreated)` and detailed creation that persists natively before inserting a row.

- [ ] **Step 1: Write failing grid integration tests**

Assert these user-visible state changes:

- choosing “Completar ficha” calls `onCreateReusable` with the typed name;
- completing it with a native custom exercise inserts a row carrying its stable id and embedded name/muscle/equipment/video metadata, and leaves a new blank row;
- “Guardar solo el nombre” inserts `pending: true`, has no reusable exercise id, and does not change `S.customEx`;
- after the reusable source entry is removed, the programme row retains its embedded metadata and the compiler still emits a custom exercise for the athlete.

- [ ] **Step 2: Run tests and verify RED**

Run: `cd frontend && npx vitest run src/trainer/programs/ProgramEditor.test.jsx src/trainer/programs/ExerciseGrid.test.jsx`

Expected: FAIL because the grid still opens its local detailed dialog and does not persist reusable exercises.

- [ ] **Step 3: Wire native detailed creation**

Remove the local detailed-dialog path from `ExerciseGrid`. Pass `onCreateReusable` through `ProgramEditor` → `SessionCard` → `ExerciseGrid`; in `ProgramEditor`, implement it with `customExSheet(null, onCreated, name)`. Convert the returned native exercise with `trainerProgrammeRow()` before adding it to the grid.

- [ ] **Step 4: Run grid and compiler tests**

Run: `cd frontend && npx vitest run src/trainer/programs/ProgramEditor.test.jsx src/trainer/programs/ExerciseGrid.test.jsx src/trainer/trainer-flow.test.jsx && cd ../api && node --test test/trainer-program-schema.test.js test/trainer-program-assign.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/trainer/programs/ExerciseGrid.jsx frontend/src/trainer/programs/SessionCard.jsx frontend/src/trainer/programs/ProgramEditor.jsx frontend/src/trainer/programs/ProgramEditor.test.jsx frontend/src/trainer/programs/ExerciseGrid.test.jsx
git commit -m "feat: reuse trainer library exercises in programmes"
```

### Task 4: Documentation and final web verification

**Files:**
- Modify: `docs/TRAINERS.md`
- Modify: `README.md` only if the existing trainer documentation link needs new wording.

**Interfaces:**
- Consumes every prior task; produces no new runtime interface.

- [ ] **Step 1: Document library behavior**

Document reusable detailed exercises, programme-local pending rows, safe deletion semantics and the deferred public/gym-shared library.

- [ ] **Step 2: Run focused trainer verification**

Run: `cd frontend && npx vitest run src/trainer src/App.trainer-workspace.test.jsx src/color-mix-fallback.test.js src/lib/empty-placeholder.test.js scripts/check-locales.test.mjs`

Expected: PASS.

- [ ] **Step 3: Run production build**

Run: `cd frontend && npm run build`

Expected: exit 0 with no unresolved imports or CSS compatibility failures.

- [ ] **Step 4: Run API trainer verification**

Run: `cd api && node --test test/server-trainer-dashboard.test.js test/trainer-ops.test.js test/trainer-program-assign.test.js test/trainer-program-schema.test.js test/trainer-program-update.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add docs/TRAINERS.md README.md
git commit -m "docs: explain trainer exercise library"
```

