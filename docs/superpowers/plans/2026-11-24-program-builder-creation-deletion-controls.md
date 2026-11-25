# Programme Builder Creation and Deletion Controls Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the spreadsheet visible immediately and add clear controls for creating blank weeks and deleting exercises, sessions and weeks.

**Architecture:** Keep programme mutations in `ProgramEditor`, pass focused callbacks into week, session and grid components, and persist through the existing `saveTrainerProgram` path. A blank week contains one empty AM session so the grid and smart row are visible without an extra setup step.

**Tech Stack:** React, Zustand, Vitest, happy-dom, existing openGym theme CSS.

**Spec:** `docs/superpowers/specs/2026-11-23-trainer-workspace-program-builder-design.md`

## Global Constraints

- Preserve the existing athlete experience and native programme compilation.
- Keep one to sixteen programme weeks and never allow deleting the final week.
- Require confirmation before removing a week or session; exercise rows may be removed directly because each row is a small, local edit.
- Use existing React and browser primitives; add no runtime dependency.

## Review Focus

- Adding a blank week at the 16-week limit must not create a seventeenth week.
- Deleting the selected week must select a surviving neighbor and keep the editor usable.
- Deleting the expanded session must expand another surviving session when available.
- Deleting an exercise must remove only that row and keep the smart trailing row.
- A new programme and a newly added blank week must show an expanded empty grid immediately.

---

### Task 1: Blank week and immediate spreadsheet

**Files:**
- Modify: `frontend/src/trainer/programs/model.js`
- Modify: `frontend/src/trainer/programs/ProgramList.jsx`
- Modify: `frontend/src/trainer/programs/ProgramEditor.jsx`
- Modify: `frontend/src/trainer/programs/WeekTabs.jsx`
- Test: `frontend/src/trainer/programs/model.test.js`
- Test: `frontend/src/trainer/programs/ProgramEditor.test.jsx`

**Interfaces:**
- Produces: `createBlankTrainerWeek({ weekId, sessionId })` returning one week with one empty AM session.
- Produces: `onAdd` callback on `WeekTabs` and selection of the created week.

- [ ] **Step 1: Write failing model and component tests** proving a blank week contains one empty session, the add button creates/selects it, and the grid is visible.
- [ ] **Step 2: Run the focused tests and verify they fail for missing behavior.**
- [ ] **Step 3: Implement the helper and connect new-program and add-week flows.**
- [ ] **Step 4: Run focused tests and verify they pass.**

### Task 2: Visible deletion controls

**Files:**
- Modify: `frontend/src/trainer/programs/ProgramEditor.jsx`
- Modify: `frontend/src/trainer/programs/WeekTabs.jsx`
- Modify: `frontend/src/trainer/programs/SessionCard.jsx`
- Modify: `frontend/src/trainer/programs/ExerciseGrid.jsx`
- Modify: `frontend/src/trainer/trainer.css`
- Test: `frontend/src/trainer/programs/ProgramEditor.test.jsx`

**Interfaces:**
- Produces: `onDelete` callbacks for week, session and exercise rows.
- Consumes: browser confirmation for week/session deletion and the existing persistence path.

- [ ] **Step 1: Write failing component tests** for deleting one exercise, a confirmed session and a confirmed non-final week, plus protecting the final week.
- [ ] **Step 2: Run the focused component test and verify the expected failures.**
- [ ] **Step 3: Implement the visible controls, confirmations and safe selection fallback.**
- [ ] **Step 4: Run the focused programme tests and verify they pass.**
- [ ] **Step 5: Run the trainer flow tests and production build, then commit the completed module.**
