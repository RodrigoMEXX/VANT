import { t } from './i18n.js'

const messages = {
  'target-past': 'Requested date has passed',
  'schedule-changed': 'The assigned session has changed',
  'connection-changed': 'The coach connection has changed',
  'outside-week': 'Outside the scheduled week. Adjust the programme in the builder.',
  'active-session': 'The athlete is training. Wait until the workout finishes.',
  'no-request': 'Request is no longer available',
  'request-closed': 'This request has already been answered.',
  'level': 'The athlete has not granted plan changes.',
  'rate-limited': 'Too many requests. Please wait and try again.',
  'already-pending': 'A request for this session is already pending.',
}
export const scheduleRequestReason = code => messages[code] ? t(messages[code]) : ''
