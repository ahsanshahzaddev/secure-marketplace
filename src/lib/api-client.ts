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

export async function postJson<T>(url: string, body: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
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
