import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import {
  ApiError,
  httpClient,
  setUnauthorizedHandler,
} from './httpClient.ts'

describe('httpClient', () => {
  const fetchMock = vi.fn<typeof fetch>()

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    setUnauthorizedHandler(null)
    vi.unstubAllGlobals()
  })

  it('sends credentials: include and serializes query params cleanly', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'ok' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    const result = await httpClient.get('/health', {
      query: { detail: true, empty: '', missing: undefined },
      schema: z.object({ status: z.literal('ok') }),
    })

    expect(result).toEqual({ status: 'ok' })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe('/api/v1/health?detail=true')
    expect(init?.method).toBe('GET')
    expect(init?.credentials).toBe('include')
  })

  it('serializes JSON body on POST requests', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 'u1' }), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    )

    await httpClient.post('/staff', { username: 'nurse.test' })

    const [, init] = fetchMock.mock.calls[0] ?? []
    const headers = new Headers(init?.headers)
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe(JSON.stringify({ username: 'nurse.test' }))
    expect(headers.get('content-type')).toBe('application/json')
  })

  it('handles 204 No Content responses', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))

    const result = await httpClient.delete('/staff/u1')
    expect(result).toBeUndefined()
  })

  it('parses structured backend error envelopes into ApiError', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: 'FORBIDDEN',
            message: 'Missing required role.',
            requestId: 'req-123',
          },
        }),
        { status: 403, headers: { 'content-type': 'application/json' } },
      ),
    )

    await expect(httpClient.get('/audit')).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      code: 'FORBIDDEN',
      message: 'Missing required role.',
      requestId: 'req-123',
      isForbidden: true,
    })
  })

  it('invokes unauthorized handler on 401 unless skipped', async () => {
    const onUnauthorized = vi.fn()
    setUnauthorizedHandler(onUnauthorized)

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: 'UNAUTHORIZED', message: 'Session expired.' },
        }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      ),
    )

    await expect(httpClient.get('/auth/me')).rejects.toBeInstanceOf(ApiError)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: 'INVALID_CREDENTIALS', message: 'Invalid login.' },
        }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      ),
    )

    await expect(
      httpClient.post(
        '/auth/login',
        { username: 'a', password: 'b' },
        { skipUnauthorizedHandler: true },
      ),
    ).rejects.toBeInstanceOf(ApiError)
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
  })

  it('throws INVALID_RESPONSE when response fails Zod validation', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ status: 'unexpected' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )

    await expect(
      httpClient.get('/health', {
        schema: z.object({ status: z.literal('ok') }),
      }),
    ).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      status: 200,
    })
  })

  it('maps network failures to NETWORK_ERROR', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))

    await expect(httpClient.get('/health')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    })
  })
})
