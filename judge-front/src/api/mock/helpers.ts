import type { PageResult } from '../types'

export const now = (): number => Date.now()
export const iso = (ms: number): string => new Date(ms).toISOString()
export const minutes = (n: number): number => n * 60_000
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export function hash(input: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x1000193
  for (let i = 0; i < input.length; i++) {
    h1 = ((h1 ^ input.charCodeAt(i)) * 16777619) >>> 0
    h2 = (h2 + input.charCodeAt(i) * (i + 7)) >>> 0
  }
  const part = (n: number) => n.toString(16).padStart(8, '0')
  return (
    part(h1) +
    part(h2) +
    part(h1 ^ h2) +
    part((h1 + h2) >>> 0) +
    part(h1 >>> 1) +
    part(h2 >>> 1) +
    part(h1 ^ 0x5555) +
    part(h2 ^ 0xaaaa)
  ).slice(0, 64)
}

export const uuid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `id-${Math.random().toString(16).slice(2)}`

export class MockError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public retryAfterMs?: number
  ) {
    super(message)
  }
}

export function paginate<T>(rows: T[], query: URLSearchParams): PageResult<T> {
  const page = Math.max(1, Number(query.get('page') ?? 1))
  const size = Math.min(100, Math.max(1, Number(query.get('size') ?? 20)))
  const start = (page - 1) * size
  return { items: rows.slice(start, start + size), page, size, total: rows.length }
}

export function asRecord(body: unknown): Record<string, unknown> {
  if (body && typeof body === 'object' && !Array.isArray(body)) {
    return body as Record<string, unknown>
  }
  return {}
}

export interface MockRequest {
  method: string
  path: string
  query: URLSearchParams
  body: unknown
  headers: Record<string, string>
  requestId: string
}

export type RouteResult = { handled: true; value: unknown } | { handled: false }
