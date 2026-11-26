# Trainer Workspace and Flexible Programme Builder Design

**Date:** 2026-11-23  
**Status:** Approved in conversation  
**Base:** openGym 1.4.5, extended in place with a separately bounded trainer module

## Objective

Build a web-first trainer workspace on top of openGym. A trainer must be able to manage athletes, create multi-week programmes in a spreadsheet-style editor, assign them under the member's existing consent, and publish safe future updates. Athletes continue to view and log sessions through openGym's current native workout interface. The first release is an installable PWA; iOS and Android packages follow after the web product is stable.

## Product Boundary

This is one application and one account system, not a second product bolted to openGym. The trainer area has its own routes, layout, components and programme state, while reusing openGym authentication, themes, exercise catalogue, trainer permissions, member projections, routine format and workout logging.

The athlete experience is a compatibility boundary. Trainer programmes may extend internal programme scheduling, but the athlete still receives ordinary native routines and uses the current Home, Plan, Workout, History, PR and metrics screens.

## 1. Roles, Workspaces and Navigation

### Workspace behaviour

- An account with a trainer role lands in the trainer workspace by default.
- Trainer navigation contains: Home, Athletes, Programmes, Calendar, Library and Settings.
- Athlete routines, athlete statistics and athlete tabs are not mixed into the trainer workspace.
- A person who is both trainer and athlete can explicitly switch workspaces from their profile. Switching replaces the complete navigation and home screen.
- Members without a trainer role continue to land on the current athlete Home.
- Existing trainer URLs remain as compatibility redirects during migration.

### Route namespace

```text
/trainer/home
/trainer/athletes
/trainer/athletes/:id
/trainer/programs
/trainer/programs/:id
/trainer/calendar
/trainer/library
/trainer/settings
```

### Code boundary

New trainer UI code belongs under `frontend/src/trainer/`. Existing server-side role, permission and projection code remains under `api/trainers/`. Shared openGym primitives may be reused; athlete screens must not import trainer screens.

## 2. Trainer Programme Model

### Programme hierarchy

A trainer programme contains one to sixteen independent weeks. Each week contains an ordered list of sessions. Sessions are grouped by weekday and may have multiple slots, including `AM`, `PM` and a custom label.

Each week is fully independent: its sessions, exercises and prescriptions can differ from every other week. Duplicating a week deep-copies its content with new identifiers, after which either copy may change independently.

The editor also allows creating a new blank week without copying the selected week. A programme always retains at least one week; additional weeks may be removed after confirmation. A newly created programme and every blank week begin with one empty expanded session so the spreadsheet is visible immediately.

### Session content

A session stores:

- Stable session identifier, name, weekday, slot and ordering.
- Exercise rows referencing either the openGym catalogue or the trainer's personal exercise library.
- Prescription fields: group, sets, reps, load, `%1RM`, RPE, RIR, tempo, rest and notes.
- Optional discipline fields: distance, duration, pace, speed, watts and height.
- Only meaningful fields are persisted; editor-only blank rows are never saved.

### Personal exercises

- Typing searches the openGym catalogue first.
- An unmatched name can be stored immediately or completed through a form.
- A name-only exercise carries trainer-only state `Ficha pendiente`.
- Muscle group, equipment and video can be filled later.
- A play affordance renders only when a real video exists.
- Personal exercise metadata required by a routine travels with an assignment, using the existing custom-exercise mechanism.

### Versions

- Trainer programmes autosave as drafts.
- Publishing increments an immutable integer version.
- Assigning creates an athlete-specific assignment record referencing the published version.
- Editing the current draft never silently changes assigned athletes.
- Publishing an update requires an explicit action and defaults to future, uncompleted programme content only.
- Completed workouts and historical records are never rewritten.

## 3. Native openGym Adaptation

Each trainer session compiles to an ordinary openGym routine. The assigned native programme is extended so each programme week may carry its own weekday-to-routine schedule. The existing programme schedule remains the fallback for older and personal programmes.

At runtime, the programme's current week supplies the effective native schedule. Starting or advancing a programme materialises that week's schedule through openGym's existing plan state, so Home, Plan, reminders, Watch integration and Workout continue to consume native routine identifiers.

Assignment metadata records the trainer, source programme, programme version, source week and source session. Stable origin identifiers allow an update to replace the correct future routine without duplicating it.

## 4. Builder Interaction

### Layout

- Weeks are the only top-level tabs.
- Sessions appear as a vertical stack; multiple sessions may share a day (`Day 1 AM`, `Day 1 PM`).
- One session is expanded for editing; the rest may be collapsed.
- Desktop uses a spreadsheet grid. Narrow screens render the same fields as editable exercise cards.
- Spreadsheet boundaries remain visibly delineated in light and dark themes; the narrow card layout preserves bordered fields instead of reducing the editor to an unstructured input.
- All surfaces use openGym theme variables and work in light and dark themes.

### Smart trailing row

- Every expanded session ends with exactly one empty exercise row.
- The empty field receives focus after a selection but keeps suggestions closed.
- Suggestions open only after at least one character is entered.
- `Enter` accepts the first catalogue match, materialises the current row and appends another empty row.
- When no match exists, the trainer chooses between `Guardar solo el nombre` and `Completar ficha`.
- A blank row is never serialised, published or shown to an athlete.

### Efficient editing

- Keyboard navigation supports Enter, Tab, Shift+Tab and Escape.
- The editor can paste rectangular rows copied from a spreadsheet.
- Sessions and weeks can be duplicated and reordered.
- The trainer can add a blank week, remove any non-final week, remove sessions and remove exercise rows. Destructive controls are visible beside the item they affect and ask for confirmation before removing a week or session.
- Column visibility adapts to strength, conditioning, running, power and isometric prescriptions.
- Cardio uses duration only, displayed in seconds or minutes; it does not expose a speed prescription.
- Quantity cells accept a value with a unit. In time contexts `s` means seconds and `m`/`min` means minutes; running accepts `m` or `km`; sprint is always stored and displayed in metres.
- Variable prescriptions are edited as blocks. Every block has a repeat count, its typed dose, rest between its repeated series and, except for the final block, rest before the next block. The saved programme keeps the explicit blocks and also compiles them into ordinary native prescribed sets for the athlete.
- The variable-prescription editor is hidden by default and expands directly below its exercise row when that row or its highlighted variable badge is activated.
- Mixed exercise types use compact adaptive columns (dose, sprint objective, effort and rest) so a session does not grow one independent column per possible metric.
- A native athlete preview shows the exact exercise-card result before assignment.
- The preview follows the currently expanded session and opens on demand as a right-side drawer, leaving the spreadsheet at full width while closed. Trainer-only state such as `Ficha pendiente` never appears in the athlete preview.
- Exercise search presents explicit catalogue matches; plain Enter never guesses a result. Keyboard users highlight a result before accepting it, while pointer users select it directly.
- Compact controls beside the exercise name keep selection, ordering and row deletion visible without horizontal scrolling.
- Trainers may select rows by click or long press, drag them to reorder, and combine two or more adjacent rows into a native superserie. The editor and athlete preview label the members `A1`, `A2`, `A3`, then `B1`, `B2`, and so on.

## 5. Assignment, Consent and Updates

The trainer selects one to fifty connected athletes, a start date, an initial week and an optional message. The server evaluates the existing `plans` scope independently for every athlete:

| Member permission | Result |
|---|---|
| `apply` | Programme is applied directly |
| `suggest` | Programme is delivered as a suggestion |
| `view` or `off` | Athlete is skipped with a reason |

A bulk operation returns one result per athlete; one failure never rolls back successful athletes. No endpoint accepts or overwrites a complete member profile. Server-side validation compiles only whitelisted programme, routine and custom-exercise fields.

Publishing an update shows a summary, affected athletes and effective date. By default, updates replace only programme weeks on or after the effective week. Past programme weeks and logged workouts remain unchanged. Direct updates and suggestions continue to follow each athlete's current consent at update time.

## 6. States, Offline Work and Conflicts

The UI exposes `Borrador`, `Publicado`, `Cambios sin publicar`, `Guardando`, `Guardado`, `Sin conexión` and `Ficha pendiente`.

Trainer programme drafts live in the trainer's own synced profile so openGym's existing offline-first persistence can retain work. Programme entries are merged per programme identifier. If two devices produce incompatible edits from the same base version, the app preserves a conflict copy instead of silently choosing one.

Other members' projected data remains screen-memory-only, matching the current trainer dashboard privacy boundary.

## 7. Dashboard and Calendar

Trainer Home summarises active athletes, weekly adherence, sessions today and athletes requiring attention. The first version derives these cards from the existing trainer member projection and flags.

Athlete attention includes missed planned sessions, inactivity, pending suggestions, recent PRs and notable body-weight movement only when the corresponding category is shared. Calendar and agenda use assignment metadata and never expose information outside the member's grant.

## 8. MVP Scope

### Included

1. Role-aware trainer workspace and navigation.
2. Athlete list and detail using existing trainer projections.
3. Independent programme weeks and AM/PM sessions.
4. Spreadsheet builder, smart row, paste and personal exercises.
5. Native athlete preview.
6. Individual and bulk assignment.
7. Explicit future programme updates.
8. Trainer dashboard, basic calendar, autosave and draft recovery.
9. Installable PWA deployment and responsive behaviour.

### Deferred

- Billing, subscriptions and athlete limits.
- Multi-employee commercial organisations beyond openGym's existing gym roles.
- Public programme marketplace.
- Advanced analytics and white labelling.
- Store submission and native-only capabilities beyond the existing Capacitor base.

## 9. Quality and Compatibility

- Feature work follows test-driven development.
- Unit tests cover normalisation, duplication, conversion, schedule rollover, blank rows and version updates.
- Component tests cover keyboard entry, autocomplete, personal-exercise choices, paste, themes and responsive rendering.
- API tests cover permissions, partial bulk success, validation, versioning and update boundaries.
- An end-to-end flow covers trainer creation and assignment, athlete viewing and logging, and trainer visibility of the completed result.
- Existing athlete and trainer test suites must remain green.
- No new runtime dependency is required for the MVP unless a later task documents why native browser and React primitives are insufficient.
- `upstream` remains the original openGym repository so future upstream changes can be incorporated deliberately.

## Delivery Order

1. Trainer workspace shell and role-aware landing.
2. Versioned trainer programme domain and offline persistence.
3. Flexible-week native programme runtime.
4. Spreadsheet programme editor.
5. Programme assignment and consent-aware conversion.
6. Explicit update publication.
7. Dashboard and calendar integration.
8. PWA hardening, end-to-end verification and mobile readiness.
