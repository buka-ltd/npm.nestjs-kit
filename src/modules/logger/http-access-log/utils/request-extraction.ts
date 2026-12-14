import { readUserAgent, resolveRequestId, stripUrlQuery } from '../../utils/request'
import type { HttpRequestFields } from '../types/access-log.types'

export type HttpAdapterKind = 'fastify' | 'express'

interface RawRequestLike {
  id?: unknown
  headers?: Record<string, string | string[] | undefined>
  ip?: string
  url?: string
  method?: string
}

interface RequestLike {
  id?: unknown
  headers?: Record<string, string | string[] | undefined>
  ip?: string
  url?: string
  originalUrl?: string
  method?: string
  routeOptions?: { url?: string }
  raw?: RawRequestLike
  socket?: { remoteAddress?: string }
}

interface ResponseLike {
  statusCode?: number
  elapsedTime?: number
}

function readRawRequest(request: RequestLike, kind: HttpAdapterKind): RawRequestLike | undefined {
  return kind === 'fastify' ? request.raw : undefined
}

function normalizeRequestId(value: unknown): string | null {
  if (typeof value === 'string' && value.length > 0) return value
  if (typeof value === 'number' && Number.isFinite(value)) return value.toString()
  return null
}

/**
 * 提取请求公共字段
 */
export function extractRequestFields(
  rawRequest: unknown,
  kind: HttpAdapterKind,
): HttpRequestFields {
  const request = rawRequest as RequestLike
  const raw = readRawRequest(request, kind)
  const headers = request.headers ?? raw?.headers

  let reqId: string | null
  if (kind === 'fastify') {
    const id = normalizeRequestId(raw?.id) ?? normalizeRequestId(request.id)
    reqId = id ?? resolveRequestId({ headers: headers ?? {} })
  } else {
    reqId = resolveRequestId({ id: request.id, headers: headers ?? {} })
  }

  const ip = request.ip ?? raw?.ip ?? request.socket?.remoteAddress
  const clientIp = typeof ip === 'string' && ip.length > 0 ? ip : null
  const userAgent = readUserAgent(headers)

  return { reqId, clientIp, userAgent }
}

/**
 * 提取请求方法、路径与原始 URL（路径不含 query）
 */
export function extractRequestMeta(
  rawRequest: unknown,
  kind: HttpAdapterKind,
): { method: string; path: string } {
  const request = rawRequest as RequestLike
  const raw = readRawRequest(request, kind)
  const method = request.method ?? raw?.method ?? ''

  const routePath = kind === 'fastify' ? request.routeOptions?.url : undefined
  const url = routePath ?? request.originalUrl ?? request.url ?? raw?.url
  const path = stripUrlQuery(url) ?? ''
  return { method, path }
}

/**
 * 读取响应状态码
 */
export function extractStatusCode(rawResponse: unknown): number {
  const response = rawResponse as ResponseLike
  return typeof response.statusCode === 'number' ? response.statusCode : 0
}

/**
 * 读取响应耗时；业务路径优先使用自己的计时器，缺失时回退框架提供的 elapsedTime
 */
export function extractResponseTime(
  rawResponse: unknown,
  startedAt: number | undefined,
): number {
  if (startedAt !== undefined) return Math.max(0, Date.now() - startedAt)
  const response = rawResponse as ResponseLike
  return typeof response.elapsedTime === 'number' ? Math.max(0, response.elapsedTime) : 0
}

/**
 * 将 Express 风格的请求写入解析后的请求 ID，保证后续 pino 日志复用同一个 ID
 */
export function ensureRequestIdOnRequest(rawRequest: unknown, reqId: string | null): void {
  if (reqId === null) return
  const request = rawRequest as RequestLike
  if (request?.id === undefined || request.id === null || request.id === '') {
    request.id = reqId
  }
}
