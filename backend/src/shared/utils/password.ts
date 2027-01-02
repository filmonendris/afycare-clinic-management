import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'

const HASH_ALGORITHM = 'scrypt'
const HASH_VERSION = 'v1'
const DEFAULT_N = 16_384
const DEFAULT_R = 8
const DEFAULT_P = 1
const KEY_LENGTH_BYTES = 64
const SALT_LENGTH_BYTES = 16
const MAX_MEM_BYTES = 64 * 1024 * 1024

// Guardrails against malformed or malicious parameter values during verification.
const MIN_N = 1024
const MAX_N = 131_072
const MIN_R = 1
const MAX_R = 32
const MIN_P = 1
const MAX_P = 8
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/

function isPowerOfTwo(value: number): boolean {
  return value > 0 && (value & (value - 1)) === 0
}

function deriveKey(
  password: string,
  salt: Buffer,
  keyLength: number,
  options: { N: number; r: number; p: number; maxmem: number },
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, derivedKey) => {
      if (error) {
        reject(error)
        return
      }
      resolve(derivedKey)
    })
  })
}

/**
 * Hashes a plaintext password using asynchronous Node.js crypto.scrypt with a
 * random 16-byte salt and a versioned, self-describing format:
 *   scrypt$v1$<N>$<r>$<p>$<saltBase64url>$<derivedKeyBase64url>
 *
 * Never logs or exposes passwords, salts, hashes, or derived keys.
 */
export async function hashPassword(password: string): Promise<string> {
  if (typeof password !== 'string' || password.length === 0) {
    throw new Error('Password must be a non-empty string.')
  }

  const salt = randomBytes(SALT_LENGTH_BYTES)
  const derivedKey = await deriveKey(password, salt, KEY_LENGTH_BYTES, {
    N: DEFAULT_N,
    r: DEFAULT_R,
    p: DEFAULT_P,
    maxmem: MAX_MEM_BYTES,
  })

  return [
    HASH_ALGORITHM,
    HASH_VERSION,
    String(DEFAULT_N),
    String(DEFAULT_R),
    String(DEFAULT_P),
    salt.toString('base64url'),
    derivedKey.toString('base64url'),
  ].join('$')
}

interface ParsedScryptHash {
  N: number
  r: number
  p: number
  salt: Buffer
  expectedKey: Buffer
}

function parseStoredHash(storedHash: string): ParsedScryptHash | null {
  if (typeof storedHash !== 'string' || storedHash.length === 0) {
    return null
  }

  const parts = storedHash.split('$')
  if (parts.length !== 7) {
    return null
  }

  const [algorithm, version, rawN, rawR, rawP, rawSalt, rawKey] = parts
  if (algorithm !== HASH_ALGORITHM || version !== HASH_VERSION) {
    return null
  }

  if (
    !rawN ||
    !rawR ||
    !rawP ||
    !rawSalt ||
    !rawKey ||
    !/^\d+$/.test(rawN) ||
    !/^\d+$/.test(rawR) ||
    !/^\d+$/.test(rawP) ||
    !BASE64URL_PATTERN.test(rawSalt) ||
    !BASE64URL_PATTERN.test(rawKey)
  ) {
    return null
  }

  const N = Number(rawN)
  const r = Number(rawR)
  const p = Number(rawP)

  if (
    !Number.isSafeInteger(N) ||
    !Number.isSafeInteger(r) ||
    !Number.isSafeInteger(p) ||
    !isPowerOfTwo(N) ||
    N < MIN_N ||
    N > MAX_N ||
    r < MIN_R ||
    r > MAX_R ||
    p < MIN_P ||
    p > MAX_P
  ) {
    return null
  }

  const salt = Buffer.from(rawSalt, 'base64url')
  const expectedKey = Buffer.from(rawKey, 'base64url')

  if (
    salt.length < SALT_LENGTH_BYTES ||
    expectedKey.length !== KEY_LENGTH_BYTES
  ) {
    return null
  }

  return { N, r, p, salt, expectedKey }
}

/**
 * Verifies a plaintext password against a versioned scrypt hash using
 * constant-time comparison. Returns false safely on invalid passwords,
 * malformed hashes, or unsupported algorithm/version values.
 */
export async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<boolean> {
  if (typeof password !== 'string' || password.length === 0) {
    return false
  }

  const parsed = parseStoredHash(storedHash)
  if (!parsed) {
    return false
  }

  try {
    const derivedKey = await deriveKey(
      password,
      parsed.salt,
      parsed.expectedKey.length,
      {
        N: parsed.N,
        r: parsed.r,
        p: parsed.p,
        maxmem: MAX_MEM_BYTES,
      },
    )

    if (derivedKey.length !== parsed.expectedKey.length) {
      return false
    }

    return timingSafeEqual(derivedKey, parsed.expectedKey)
  } catch {
    return false
  }
}
