import { describe, expect, it } from 'vitest'
import {
  CLINIC_TIMEZONE,
  formatClinicDate,
  formatClinicDateTime,
  formatETB,
} from './format.ts'

describe('formatETB', () => {
  it('formats numeric amounts with two decimal places in ETB', () => {
    const formatted = formatETB(1250.5)
    expect(formatted).toContain('ETB')
    expect(formatted).toContain('1,250.50')
  })

  it('formats decimal string amounts from DECIMAL(12,2)', () => {
    const formatted = formatETB('450.00')
    expect(formatted).toContain('ETB')
    expect(formatted).toContain('450.00')
  })

  it('throws on invalid monetary values', () => {
    expect(() => formatETB('not-a-number')).toThrow(RangeError)
  })
})

describe('clinic date formatting', () => {
  it('uses Africa/Addis_Ababa timezone', () => {
    expect(CLINIC_TIMEZONE).toBe('Africa/Addis_Ababa')
  })

  it('converts UTC timestamps to Africa/Addis_Ababa (UTC+3)', () => {
    // 2026-05-10 22:15 UTC is 2026-05-11 01:15 in Africa/Addis_Ababa
    const utcTimestamp = '2026-05-10T22:15:00.000Z'
    expect(formatClinicDate(utcTimestamp)).toBe('11 May 2026')
    expect(formatClinicDateTime(utcTimestamp)).toContain('11 May 2026')
    expect(formatClinicDateTime(utcTimestamp)).toContain('01:15')
  })

  it('returns an em dash for invalid dates', () => {
    expect(formatClinicDate('invalid-date')).toBe('—')
    expect(formatClinicDateTime('invalid-date')).toBe('—')
  })
})
