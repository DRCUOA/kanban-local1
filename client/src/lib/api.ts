import type { ApiErrorResponse } from '@shared/api-types';
import { ACCESS_REQUIRED } from '@shared/access';

/** Fired on window when the server says this browser needs an access code. */
export const ACCESS_REQUIRED_EVENT = 'kb-access-required';

/** Consistent error type thrown by apiRequest on non-OK responses */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly statusText: string,
    public readonly body: string,
    /** What the server sent beside its message, for a caller that can act on it. */
    public readonly details?: unknown,
  ) {
    super(`${status}: ${body || statusText}`);
    this.name = 'ApiError';
  }
}

type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface ApiRequestOptions {
  method?: HttpMethod;
  body?: unknown;
  /** Sent as-is (a file upload) instead of being JSON-encoded; `headers` then names its type. */
  rawBody?: BodyInit;
  headers?: Record<string, string>;
}

/**
 * Typed API request wrapper that centralises fetch, headers, JSON parsing,
 * and error handling for all client-side API calls.
 *
 * @example
 *   const tasks = await apiRequest<Task[]>('/api/tasks');
 *   const task  = await apiRequest<Task>('/api/tasks', { method: 'POST', body: newTask });
 */
export async function apiRequest<T = void>(
  url: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const { method = 'GET', body, rawBody, headers } = options;

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: rawBody ?? (body !== undefined ? JSON.stringify(body) : undefined),
      credentials: 'include',
    });
  } catch (error) {
    if (error instanceof TypeError && error.message.includes('fetch')) {
      throw new Error(
        'Network error: Unable to connect to server. Please check if the server is running.',
      );
    }
    throw error;
  }

  if (!res.ok) throw await failure(res);

  if (res.status === 204 || res.headers.get('content-length') === '0') {
    return undefined as T;
  }

  return (await res.json()) as T;
}

/** The error for a failed response; tells the access gate when this browser needs a code. */
async function failure(res: Response): Promise<ApiError> {
  const { message: errorBody, details } = await readErrorBody(res);
  // This browser is not (or no longer) admitted: the access gate in App
  // shows the access-code screen.
  if (res.status === 401 && errorBody === ACCESS_REQUIRED) {
    window.dispatchEvent(new Event(ACCESS_REQUIRED_EVENT));
  }
  return new ApiError(res.status, res.statusText, errorBody, details);
}

/**
 * POSTs JSON and reads a `text/event-stream` answer, passing each complete
 * chunk of text to `onText` as it arrives. A failed status is thrown as
 * `apiRequest` throws it; `signal` cancels the request.
 */
export async function apiPostStream(
  url: string,
  body: unknown,
  onText: (text: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(body),
      credentials: 'include',
      signal,
    });
  } catch (error) {
    if (error instanceof TypeError && error.message.includes('fetch')) {
      throw new Error(
        'Network error: Unable to connect to server. Please check if the server is running.',
      );
    }
    throw error;
  }
  if (!res.ok) throw await failure(res);
  if (!res.body) {
    onText(await res.text());
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    onText(decoder.decode(value, { stream: true }));
  }
  const tail = decoder.decode();
  if (tail) onText(tail);
}

/**
 * The message in a failed response, read once: the server's JSON `error`,
 * else its plain text, else the status. A body can be read only once, so it
 * is taken as text and parsed here; calling `json()` and then `text()` throws
 * "body stream already read" whenever the body is not JSON. Cloudflare, in
 * front of production, swaps an origin 502 or 504 for its own HTML page, and
 * that markup is never shown as the message.
 */
async function readErrorBody(res: Response): Promise<{ message: string; details?: unknown }> {
  const status = res.statusText ? `${res.status} ${res.statusText}` : String(res.status);
  const fallback = `The server answered ${status}`;
  let text: string;
  try {
    text = (await res.text()).trim();
  } catch {
    return { message: fallback };
  }
  if (!text) return { message: res.statusText || fallback };
  try {
    const json = JSON.parse(text) as Partial<ApiErrorResponse> | null;
    if (json && typeof json.error === 'string' && json.error) {
      return { message: json.error, details: json.details };
    }
    return { message: text };
  } catch {
    // Not JSON: plain text is the message, an HTML error page is not.
  }
  const isHtml = /html/i.test(res.headers.get('content-type') ?? '') || text.startsWith('<');
  return { message: isHtml ? fallback : text };
}

export function apiGet<T>(url: string): Promise<T> {
  return apiRequest<T>(url);
}

export function apiPost<T = void>(url: string, body?: unknown): Promise<T> {
  return apiRequest<T>(url, { method: 'POST', body });
}

export function apiPatch<T>(url: string, body: unknown): Promise<T> {
  return apiRequest<T>(url, { method: 'PATCH', body });
}

export function apiDelete(url: string): Promise<void> {
  return apiRequest(url, { method: 'DELETE' });
}

/** POST a raw body (a file) with the headers that describe it. */
export function apiUpload<T>(url: string, rawBody: BodyInit, headers: Record<string, string>) {
  return apiRequest<T>(url, { method: 'POST', rawBody, headers });
}
