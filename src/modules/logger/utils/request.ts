import * as crypto from 'crypto'
import type { IncomingMessage } from 'http'

/**
 * 读取请求头中的第一个字符串值
 */
export function readHeader(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | undefined {
  const value = headers?.[name]
  if (Array.isArray(value)) return value[0]
  return typeof value === 'string' ? value : undefined
}

/**
 * 解析当前请求的请求 ID
 *
 * 优先已有 ID，其次 X-Request-Id，最后生成 UUID。
 */
export function resolveRequestId(req: {
  id?: unknown
  headers?: Record<string, string | string[] | undefined>
}): string {
  if (typeof req.id === 'string' && req.id.length > 0) return req.id
  if (typeof req.id === 'number') return String(req.id)

  const header = readHeader(req.headers, 'x-request-id')
  if (header) return header

  return crypto.randomUUID()
}

/**
 * 去掉 URL 中的 query string 与 fragment
 */
export function stripUrlQuery(url: string | undefined): string | undefined {
  if (url === undefined) return undefined
  const queryIndex = url.indexOf('?')
  const hashIndex = url.indexOf('#')
  let end = url.length
  if (queryIndex >= 0) end = Math.min(end, queryIndex)
  if (hashIndex >= 0) end = Math.min(end, hashIndex)
  return url.slice(0, end)
}

/**
 * 读取 User-Agent 并截断，避免异常长头撑大日志
 */
export function readUserAgent(
  headers: Record<string, string | string[] | undefined> | undefined,
  maxLength = 512,
): string | null {
  const value = readHeader(headers, 'user-agent')
  if (!value) return null
  return value.length > maxLength ? value.slice(0, maxLength) : value
}

/**
 * LoggerModule 默认请求序列化器：记录 URL 时只保留路径与路径参数，不记录 query
 */
export function serializeRequestUrl(req: IncomingMessage): string | undefined {
  return stripUrlQuery(req.url)
}
