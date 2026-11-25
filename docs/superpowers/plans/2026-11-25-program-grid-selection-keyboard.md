# Program Grid Selection and Keyboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver compact exercise rows with sweep/long-press multi-selection, batch copy/delete, drag reordering, and arrow-key grid navigation.

**Architecture:** Keep selection and pointer gesture state inside `ExerciseGrid`. Extract pure row copy/reorder helpers for deterministic testing, then render a single-line name cell and contextual toolbar. Reuse the existing programme model and native `group` to `sg` compiler path.

**Tech Stack:** React, Vitest, CSS, Pointer Events, native HTML drag-and-drop.

**Spec:** `docs/superpowers/specs/2026-11-25-program-grid-selection-keyboard-design.md`

## Global Constraints

- No new drag-and-drop dependency.
- Preserve the existing OpenGym athlete routine format and `sg` compilation.
- The smart row never persists when empty and Enter never guesses a match.
- Preserve dark/light themes and the responsive card layout.

## Review Focus

- Copying only one member of a superserie must not leave an orphan group on the copy.
- Deleting part of a superserie must clear the remaining one-member group.
- A selection sweep must not also reorder rows on release.
- Dragging a selected row must move the full selected block without changing its internal order.
- Arrow navigation at grid boundaries must remain in place and must not mutate numeric values.

---

### Task 1: Pure batch row operations

**Files:**
- Modify: `frontend/src/trainer/programs/ExerciseGrid.jsx`
- Test: `frontend/src/trainer/programs/ProgramEditor.test.jsx`

**Interfaces:**
- Produces: `copyExerciseRows(rows, selectedIds, makeId)` and `reorderExerciseBlock(rows, selectedIds, targetId)`.

- [ ] Write failing tests for independent copied ids/groups and stable block reordering.
- [ ] Run the focused test and confirm the new expectations fail.
- [ ] Implement the pure helpers and orphan-group cleanup.
- [ ] Run the focused test and confirm it passes.

### Task 2: Contextual selection and compact row

**Files:**
- Modify: `frontend/src/trainer/programs/ExerciseGrid.jsx`
- Modify: `frontend/src/trainer/trainer.css`
- Test: `frontend/src/trainer/programs/ProgramEditor.test.jsx`

**Interfaces:**
- Consumes: Task 1 batch helpers.
- Produces: contextual Copy/Delete/Group/Ungroup actions and one-line exercise cells.

- [ ] Write failing component tests showing the arrows and inline delete are absent, batch actions work, and sweep/long-press selection toggles rows.
- [ ] Run the focused test and confirm failures match the missing behavior.
- [ ] Implement pointer selection mode, batch actions, and compact markup/styles.
- [ ] Run the focused test and confirm it passes.

### Task 3: Spreadsheet keyboard navigation

**Files:**
- Modify: `frontend/src/trainer/programs/ExerciseGrid.jsx`
- Test: `frontend/src/trainer/programs/ProgramEditor.test.jsx`

**Interfaces:**
- Produces: arrow-key focus movement across visible grid inputs while retaining Tab and smart-row behavior.

- [ ] Write failing tests for horizontal, vertical, smart-row, and boundary navigation.
- [ ] Run the focused test and confirm the tests fail because arrow navigation is absent.
- [ ] Implement row/column focus navigation without value mutation.
- [ ] Run focused and trainer suites, then build the frontend.
- [ ] Commit the verified implementation without staging unrelated workspace changes.
