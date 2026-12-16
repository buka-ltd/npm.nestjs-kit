/** 数据库连接耗尽的细分原因 */
export const DatabaseUnavailableReason = {
  CONNECTION_EXHAUSTED: 'connection_exhausted',
  CONNECTION_FAILED: 'connection_failed',
  SERVER_UNAVAILABLE: 'server_unavailable',
  RESOURCE_EXHAUSTED: 'resource_exhausted',
  ACQUIRE_TIMEOUT: 'acquire_timeout',
} as const

export type DatabaseUnavailableReason
  = typeof DatabaseUnavailableReason[keyof typeof DatabaseUnavailableReason]

/**
 * PostgreSQL 中表示数据库资源不足的 SQLSTATE。
 *
 * 不包含死锁、序列化失败、锁冲突和约束错误：它们需要由事务或业务域决定如何处理，
 * 不能由公共错误出口擅自归类为可重试的数据库不可用。
 */
const DATABASE_RESOURCE_EXHAUSTED_SQLSTATES = new Set([
  '53000',
  '53100',
  '53200',
  '53400',
])

/** 数据库服务关闭或暂时不能接受连接的 SQLSTATE */
const DATABASE_SERVER_UNAVAILABLE_SQLSTATES = new Set([
  '57P01',
  '57P02',
  '57P03',
])

/** 连接建立或传输阶段的可重试系统错误码 */
const DATABASE_UNAVAILABLE_SYSTEM_CODES = new Set([
  'ECONNABORTED',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'ETIMEDOUT',
])

/**
 * MikroORM 将未识别的驱动异常包装为 DriverException，连接类异常为 ConnectionException。
 * 只有来自 ORM 错误包装层的异常才检查驱动错误码，避免把普通 HTTP 网络错误误判为数据库故障。
 */
const ORM_DRIVER_ERROR_NAMES = new Set([
  'DriverException',
  'ConnectionException',
  'ServerException',
])

/**
 * pg-pool 获取连接超时时抛出的原生 Error 没有 code，也没有保留到 MikroORM
 * DriverException 的 cause，只留下固定错误文案。仅对 ORM 包装后的该文案做补充识别。
 */
const PG_POOL_ACQUIRE_TIMEOUT_MESSAGE = 'timeout exceeded when trying to connect'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function normalizedCode(value: unknown): string | undefined {
  return typeof value === 'string' ? value.toUpperCase() : undefined
}

function reasonForCode(code: string | undefined): DatabaseUnavailableReason | undefined {
  if (!code) return undefined
  if (code === '53300') return DatabaseUnavailableReason.CONNECTION_EXHAUSTED
  if (DATABASE_RESOURCE_EXHAUSTED_SQLSTATES.has(code)) return DatabaseUnavailableReason.RESOURCE_EXHAUSTED
  if (DATABASE_SERVER_UNAVAILABLE_SQLSTATES.has(code)) return DatabaseUnavailableReason.SERVER_UNAVAILABLE
  if (DATABASE_UNAVAILABLE_SYSTEM_CODES.has(code)) return DatabaseUnavailableReason.CONNECTION_FAILED
  if (/^08[0-9A-Z]{3}$/.test(code)) return DatabaseUnavailableReason.CONNECTION_FAILED
  return undefined
}

function isOrmDatabaseError(value: Record<string, unknown>): boolean {
  return typeof value.name === 'string' && ORM_DRIVER_ERROR_NAMES.has(value.name)
}

/**
 * 将数据库异常归类为可对外收敛的细分原因。
 *
 * 只接受 MikroORM 数据库错误包装层中的封闭白名单：PostgreSQL 连接类/资源耗尽类
 * SQLSTATE、可重试的连接系统错误、连接异常类，以及 pg-pool 的连接获取超时。
 * 业务域已翻译的异常、约束错误、事务冲突和其他未知异常返回 undefined。
 * 原始异常只读，不修改对象。
 */
export function classifyDatabaseUnavailableError(
  error: unknown,
): DatabaseUnavailableReason | undefined {
  const seen = new Set<object>()

  function inspect(candidate: unknown): DatabaseUnavailableReason | undefined {
    if (!isRecord(candidate) || seen.has(candidate)) return undefined
    seen.add(candidate)

    if (isOrmDatabaseError(candidate)) {
      const code = normalizedCode(candidate.code)
      const reason = reasonForCode(code)
      if (reason) return reason
      if (!code && candidate.name === 'ConnectionException') {
        return DatabaseUnavailableReason.CONNECTION_FAILED
      }
      if (
        !code
        && candidate.name === 'DriverException'
        && typeof candidate.message === 'string'
        && candidate.message.trim().toLowerCase() === PG_POOL_ACQUIRE_TIMEOUT_MESSAGE
      ) {
        return DatabaseUnavailableReason.ACQUIRE_TIMEOUT
      }
    }

    return inspect(candidate.cause)
  }

  return inspect(error)
}

/**
 * 判断异常是否表示数据库暂时无法提供服务。
 *
 * 该纯布尔判断供只需要分类结论的调用方使用；需要具体错误码时使用
 * classifyDatabaseUnavailableError。
 */
export function isDatabaseUnavailableError(error: unknown): boolean {
  return classifyDatabaseUnavailableError(error) !== undefined
}
