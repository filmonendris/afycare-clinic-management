import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '../src/shared/utils/password.js'

describe('password hashing (crypto.scrypt)', () => {
  it('hashes a valid password in versioned self-describing format', async () => {
    const hash = await hashPassword('Clinic-Safe-Pass!2026')
    const parts = hash.split('$')

    expect(parts).toHaveLength(7)
    expect(parts[0]).toBe('scrypt')
    expect(parts[1]).toBe('v1')
    expect(parts[2]).toBe('16384')
    expect(parts[3]).toBe('8')
    expect(parts[4]).toBe('1')
    expect(hash).not.toContain('Clinic-Safe-Pass!2026')
  })

  it('verifies a correct password and rejects an incorrect password', async () => {
    const hash = await hashPassword('CorrectHorseBatteryStaple')

    await expect(verifyPassword('CorrectHorseBatteryStaple', hash)).resolves.toBe(
      true,
    )
    await expect(verifyPassword('WrongPassword123', hash)).resolves.toBe(false)
    await expect(verifyPassword('', hash)).resolves.toBe(false)
  })

  it('generates different salts and hashes for identical passwords', async () => {
    const first = await hashPassword('RepeatedClinicPass!')
    const second = await hashPassword('RepeatedClinicPass!')

    expect(first).not.toBe(second)
    await expect(verifyPassword('RepeatedClinicPass!', first)).resolves.toBe(true)
    await expect(verifyPassword('RepeatedClinicPass!', second)).resolves.toBe(true)
  })

  it('rejects empty passwords during hashing', async () => {
    await expect(hashPassword('')).rejects.toThrow(/non-empty/)
  })

  it('fails safely on malformed hashes without throwing', async () => {
    await expect(verifyPassword('anything', '')).resolves.toBe(false)
    await expect(verifyPassword('anything', 'not-a-hash')).resolves.toBe(false)
    await expect(
      verifyPassword('anything', 'scrypt$v1$16384$8$1$short$short'),
    ).resolves.toBe(false)
    await expect(
      verifyPassword('anything', 'scrypt$v1$999$8$1$abc$def'),
    ).resolves.toBe(false)
  })

  it('fails safely on unsupported algorithm or version', async () => {
    const valid = await hashPassword('ValidPassword123!')
    const wrongAlgo = valid.replace(/^scrypt\$/, 'argon2id$')
    const wrongVersion = valid.replace(/\$v1\$/, '$v99$')

    await expect(verifyPassword('ValidPassword123!', wrongAlgo)).resolves.toBe(
      false,
    )
    await expect(
      verifyPassword('ValidPassword123!', wrongVersion),
    ).resolves.toBe(false)
  })
})
