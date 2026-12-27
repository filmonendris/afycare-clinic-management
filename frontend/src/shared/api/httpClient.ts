import { z } from 'zod'

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL as string | undefined
)?.replace(/\/+$/, '') ?? '/api/v1'

const DEFAULT_TIMEOUT_MS = 15_000

const apiErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
    requestId: z.string().optional(),
  }),
})

export type ApiErrorCode =
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'INVALID_RESPONSE'
  | 'ABORTED'
  | (string & {})

export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly details: unknown
  readonly requestId: string | undefined

  constructor(params: {
    status: number
    code: ApiErrorCode
    message: string
    details?: unknown
    requestId?: string
  }) {
    super(params.message)
    this.name = 'ApiError'
    this.status = params.status
    this.code = params.code
    this.details = params.details
    this.requestId = params.requestId
  }

  get isUnauthorized(): boolean {
    return this.status === 401
  }

  get isForbidden(): boolean {
    return this.status === 403
  }
}

export type UnauthorizedHandler = (error: ApiError) => void

let onUnauthorizedHandler: UnauthorizedHandler | null = null

export function setUnauthorizedHandler(
  handler: UnauthorizedHandler | null,
): void {
  onUnauthorizedHandler = handler
}

export interface RequestOptions<TResponse> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: Record<string, string | number | boolean | undefined | null>
  headers?: HeadersInit
  schema?: z.ZodType<TResponse>
  signal?: AbortSignal
  timeoutMs?: number
  /** Skip the global 401 handler (e.g., on the login form or initial session probe). */
  skipUnauthorizedHandler?: boolean
}

function buildUrl(
  path: string,
  query?: RequestOptions<unknown>['query'],
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  const base = `${API_BASE_URL}${normalizedPath}`

  if (!query) {
    return base
  }

  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value))
    }
  }

  const qs = params.toString()
  return qs ? `${base}?${qs}` : base
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  let raw: unknown = null
  const contentType = response.headers.get('content-type') ?? ''

  if (contentType.includes('application/json')) {
    try {
      raw = await response.json()
    } catch {
      raw = null
    }
  }

  const parsed = apiErrorBodySchema.safeParse(raw)
  if (parsed.success) {
    return new ApiError({
      status: response.status,
      code: parsed.data.error.code,
      message: parsed.data.error.message,
      details: parsed.data.error.details,
      requestId: parsed.data.error.requestId,
    })
  }

  const fallbackMessage =
    response.status >= 500
      ? 'A server error occurred. Please try again.'
      : response.status === 404
        ? 'The requested resource was not found.'
        : response.status === 403
          ? 'You do not have permission to perform this action.'
          : response.status === 401
            ? 'Your session has expired. Please sign in again.'
            : `Request failed with status ${response.status}.`

  return new ApiError({
    status: response.status,
    code: `HTTP_${response.status}`,
    message: fallbackMessage,
  })
}

export async function apiRequest<TResponse = unknown>(
  path: string,
  options: RequestOptions<TResponse> = {},
): Promise<TResponse> {
  const {
    method = 'GET',
    body,
    query,
    headers,
    schema,
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipUnauthorizedHandler = false,
  } = options

  const controller = new AbortController()
  let timedOut = false

  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  const handleExternalAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) {
      globalThis.clearTimeout(timeoutId)
      throw new ApiError({
        status: 0,
        code: 'ABORTED',
        message: 'The request was cancelled.',
      })
    }
    signal.addEventListener('abort', handleExternalAbort, { once: true })
  }

  const requestHeaders = new Headers(headers)
  requestHeaders.set('Accept', 'application/json')

  let serializedBody: BodyInit | undefined
  if (body !== undefined) {
    requestHeaders.set('Content-Type', 'application/json')
    serializedBody = JSON.stringify(body)
  }

  try {
    const response = await fetch(buildUrl(path, query), {
      method,
      headers: requestHeaders,
      body: serializedBody,
      credentials: 'include',
      signal: controller.signal,
    })

    if (!response.ok) {
      const apiError = await parseErrorResponse(response)
      if (
        apiError.isUnauthorized &&
        !skipUnauthorizedHandler &&
        onUnauthorizedHandler
      ) {
        onUnauthorizedHandler(apiError)
      }
      throw apiError
    }

    if (response.status === 204) {
      if (schema) {
        const result = schema.safeParse(undefined)
        if (!result.success) {
          throw new ApiError({
            status: response.status,
            code: 'INVALID_RESPONSE',
            message: 'The server returned an unexpected response format.',
            details: result.error.issues,
          })
        }
        return result.data
      }
      return undefined as TResponse
    }

    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.includes('application/json')) {
      throw new ApiError({
        status: response.status,
        code: 'INVALID_RESPONSE',
        message: 'Expected a JSON response from the server.',
      })
    }

    let data: unknown
    try {
      data = await response.json()
    } catch {
      throw new ApiError({
        status: response.status,
        code: 'INVALID_RESPONSE',
        message: 'Failed to parse JSON response from the server.',
      })
    }

    if (schema) {
      const result = schema.safeParse(data)
      if (!result.success) {
        throw new ApiError({
          status: response.status,
          code: 'INVALID_RESPONSE',
          message: 'The server returned data that failed validation.',
          details: result.error.issues,
        })
      }
      return result.data
    }

    return data as TResponse
  } catch (error) {
    if (error instanceof ApiError) {
      throw error
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError({
        status: 0,
        code: timedOut ? 'TIMEOUT' : 'ABORTED',
        message: timedOut
          ? 'The request timed out. Please check your connection and try again.'
          : 'The request was cancelled.',
      })
    }
    throw new ApiError({
      status: 0,
      code: 'NETWORK_ERROR',
      message:
        'Unable to reach the AfyaCare server. Please check that the service is running.',
    })
  } finally {
    globalThis.clearTimeout(timeoutId)
    signal?.removeEventListener('abort', handleExternalAbort)
  }
}

export const httpClient = {
  get: <T>(path: string, options?: Omit<RequestOptions<T>, 'method' | 'body'>) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions<T>, 'method' | 'body'>,
  ) => apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions<T>, 'method' | 'body'>,
  ) => apiRequest<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(
    path: string,
    body?: unknown,
    options?: Omit<RequestOptions<T>, 'method' | 'body'>,
  ) => apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T>(
    path: string,
    options?: Omit<RequestOptions<T>, 'method' | 'body'>,
  ) => apiRequest<T>(path, { ...options, method: 'DELETE' }),
}
