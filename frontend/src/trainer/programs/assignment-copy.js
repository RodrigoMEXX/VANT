import { t } from '../../lib/i18n-core.js'

export const assignmentSkippedReason = reason => ({
  'not-synced': t("The athlete profile has not finished syncing"),
  'not-shared': t("The athlete no longer shares plans with you"),
  level: t("The athlete did not allow plan assignment"),
  'rate-limited': t("The temporary assignment limit has been reached"),
}[reason] || reason || '')
