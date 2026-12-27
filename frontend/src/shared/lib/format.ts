export const CLINIC_TIMEZONE = 'Africa/Addis_Ababa'
export const CLINIC_CURRENCY = 'ETB'

const etbFormatter = new Intl.NumberFormat('en-ET', {
  style: 'currency',
  currency: CLINIC_CURRENCY,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

const dateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: CLINIC_TIMEZONE,
  year: 'numeric',
  month: 'short',
  day: '2-digit',
})

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: CLINIC_TIMEZONE,
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

/**
 * Formats an ETB amount supplied as a number or decimal string (e.g. from DECIMAL(12,2)).
 */
export function formatETB(amount: number | string): string {
  const numeric = typeof amount === 'string' ? Number(amount) : amount
  if (!Number.isFinite(numeric)) {
    throw new RangeError(`Invalid monetary amount: ${String(amount)}`)
  }
  return etbFormatter.format(numeric)
}

/**
 * Formats a UTC ISO timestamp or Date in the clinic's local timezone (Africa/Addis_Ababa).
 */
export function formatClinicDate(input: string | Date): string {
  const date = typeof input === 'string' ? new Date(input) : input
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return dateFormatter.format(date)
}

/**
 * Formats a UTC ISO timestamp or Date with 24-hour time in Africa/Addis_Ababa.
 */
export function formatClinicDateTime(input: string | Date): string {
  const date = typeof input === 'string' ? new Date(input) : input
  if (Number.isNaN(date.getTime())) {
    return '—'
  }
  return dateTimeFormatter.format(date)
}
