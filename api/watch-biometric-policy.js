// Shared watch event protocol: Zepp and the native bridges carry set and rest
// heart rate in these fields, including the mixed execution event setDone.
export function withoutWatchBiometrics(event) {
  if (!event || typeof event !== 'object' || !('hr' in event || 'restHr' in event)) return event;
  const { hr, restHr, ...execution } = event;
  return execution;
}
