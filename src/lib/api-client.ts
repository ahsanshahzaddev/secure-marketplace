export interface ApiErrorPayload {
  error?: {
    code?: string
    message?: string
    fieldErrors?: Record<string, string[]>
  }
}

export interface ApiResult<T> {
  ok: boolean
  status: number
  data?: T
  message?: string
  fieldErrors?: Record<string, string[]>
}

export async function requestJson<T>(
  method: 'POST' | 'PATCH' | 'DELETE',
  url: string,
  body?: unknown,
): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: body !== undefined ? { 'content-type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const payload = (await res.json().catch(() => ({}))) as T & ApiErrorPayload
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        message: payload.error?.message ?? 'Request failed. Please try again.',
        fieldErrors: payload.error?.fieldErrors,
      }
    }
    return {
      ok: true,
      status: res.status,
      data: payload,
    }
  } catch {
    return {
      ok: false,
      status: 0,
      message: 'Network error. Please check your connection and try again.',
    }
  }
}

export async function postJson<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  return requestJson<T>('POST', url, body)
}

export async function patchJson<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  return requestJson<T>('PATCH', url, body)
}

export async function deleteJson<T>(url: string): Promise<ApiResult<T>> {
  return requestJson<T>('DELETE', url)
}
