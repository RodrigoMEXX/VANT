const asMap = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const own = (map, key) => Object.hasOwn(map, key) ? map[key] : undefined;

function isEmptyStarter(program) {
  if (program.name !== 'Nuevo programa' || program.status !== 'draft' || program.version !== 0 ||
      program.published || Object.keys(asMap(program.versions)).length || program.weeks?.length !== 1) return false;
  const week = program.weeks[0];
  if (!week || Object.keys(week).some(key => !['id', 'sessions'].includes(key)) ||
      !Array.isArray(week.sessions) || week.sessions.length > 1) return false;
  const session = week.sessions[0];
  return !week.sessions.length || !!session && session.name === 'Día 1 AM' && session.weekday === 1 &&
    session.slot === 'AM' && Array.isArray(session.exercises) && !session.exercises.length &&
    Object.keys(session).every(key => ['id', 'name', 'weekday', 'slot', 'exercises'].includes(key));
}

// Only a stored recovery record is a tombstone. Ignore any recovery records sent by clients.
// A stale client's reappearing copy goes back into recovery and never displaces the active plan.
export function archiveTrainerProgramCopies(current, next, at, { keepId, emptyIds = [] } = {}) {
  const prior = asMap(current?._trainerProgramRecovery);
  delete next._trainerProgramRecovery;
  const recovery = { ...prior };
  const incoming = asMap(next.trainerPrograms);
  const originals = { ...asMap(current?.trainerPrograms), ...incoming };
  const assigned = new Set([...Object.values(asMap(current?.trainerProgramAssignments)),
    ...Object.values(asMap(next.trainerProgramAssignments))].map(item => item?.programId));
  let removed = 0;
  for (const [id, program] of Object.entries(incoming)) {
    if (!program || program.id !== id || id === keepId || assigned.has(id)) continue;
    const root = /^(.*)-conflict-[a-z0-9]+(?:-[a-z0-9]+-[a-z0-9]+)?$/.exec(id)?.[1];
    const generated = root && (program._conflictOf || (own(originals, root) && program.name?.endsWith(' (conflict)')));
    if (!generated && !own(prior, id) && !(keepId && emptyIds.includes(id) && isEmptyStarter(program))) continue;
    const saved = own(recovery, id);
    if (!saved || (Number(program.updatedAt) || 0) > (Number(saved.updatedAt) || 0)) recovery[id] = program;
    delete incoming[id];
    next.edited = { ...asMap(next.edited), [`trainerPrograms.${id}`]: at };
    removed++;
  }
  if (Object.keys(recovery).length) next._trainerProgramRecovery = recovery;
  return removed;
}
