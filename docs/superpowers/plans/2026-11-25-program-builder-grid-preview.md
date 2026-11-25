# Programme Builder Grid and Athlete Preview Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the spreadsheet structure visually explicit and restore the live athlete preview beside the programme editor.

**Architecture:** Keep programme editing and persistence unchanged. Add a presentational `AthletePreview` component driven by the selected week and expanded session, then place editor and preview in a responsive two-column workspace; CSS theme variables provide stronger grid boundaries in both themes.

**Tech Stack:** React, Zustand, Vitest/happy-dom, existing openGym CSS variables.

**Spec:** `docs/superpowers/specs/2026-11-23-trainer-workspace-program-builder-design.md`

## Global Constraints

- The preview is read-only and never mutates athlete or trainer state.
- Trainer-only `pending` state is not rendered in the athlete preview.
- Play appears only for exercises with real video metadata.
- The preview follows the expanded session and stacks below the editor under the responsive breakpoint.
- No new runtime dependency.

## Review Focus

- A session with no exercises shows a useful client-view empty state.
- A custom exercise without video shows no false play affordance.
- Switching expanded sessions updates the preview without changing persisted programme data.
- Grid borders remain visible in light and dark themes and around narrow-layout fields.
- Long exercise names and notes wrap without widening the preview.

---

### Task 1: Live athlete preview

**Files:**
- Create: `frontend/src/trainer/programs/AthletePreview.jsx`
- Modify: `frontend/src/trainer/programs/ProgramEditor.jsx`
- Modify: `frontend/src/trainer/programs/ProgramEditor.test.jsx`
- Modify: `frontend/src/trainer/trainer.css`

- [ ] Write failing component tests for the selected session, exercise prescriptions, video-aware play, trainer-only state exclusion, empty state and session switching.
- [ ] Run the focused test and verify the expected failures.
- [ ] Implement the read-only preview and responsive editor/preview layout.
- [ ] Run the focused tests and verify they pass.

### Task 2: Explicit spreadsheet boundaries

**Files:**
- Modify: `frontend/src/trainer/trainer.css`
- Modify: `frontend/src/trainer/programs/ProgramEditor.test.jsx`

- [ ] Write a failing theme/responsive CSS contract test for the shared grid-line variable, table boundaries and bordered narrow fields.
- [ ] Run the focused test and verify it fails for missing visible boundaries.
- [ ] Implement stronger theme-aware table and narrow-card borders.
- [ ] Run programme tests, trainer flow and the production build.
- [ ] Commit the completed preview and grid treatment.
