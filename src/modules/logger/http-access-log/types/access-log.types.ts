/** HTTP 访问日志事件名，本模块输出的固定事件契约 */
export const NETWORK_ACCESS_EVENT = 'network.access' as const

/**
 * 请求级公共字段
 *
 * 无 HTTP 上下文（后台任务、CLI）时三个字段均为 null。
 */
export interface HttpRequestFields {
  reqId: string | null
  clientIp: string | null
  userAgent: string | null
}

/**
 * contributor 在请求结束时看到的只读上下文
 */
export interface AccessLogContext extends HttpRequestFields {
  /** 当前 HTTP 适配器请求对象（FastifyRequest / Express Request） */
  request: unknown
  method: string
  path: string
  statusCode: number
  responseTime: number
  result: 'succeeded' | 'failed'
}

/**
 * 访问日志扩展 contributor 接口
 *
 * 实现类必须是普通 Nest provider，并标注 @AccessLogContributor()。
 * contribute 必须是同步且只读请求内存状态的方法，不得访问数据库或网络。
 */
export interface AccessLogContributorInterface {
  contribute(context: AccessLogContext): Record<string, unknown> | undefined
}

/**
 * HTTP 访问日志事件
 *
 * 每次 HTTP 请求完成时输出一条，记录该次请求的传输层结果：请求方法、
 * 路径、响应状态码与耗时。result 只表示 HTTP 状态结果，不表示业务操作成败。
 * 身份等业务字段由 @AccessLogContributor() 扩展提供；本接口不包含请求体。
 */
export interface NetworkAccessLog extends HttpRequestFields {
  event: typeof NETWORK_ACCESS_EVENT
  method: string
  path: string
  statusCode: number
  responseTime: number
  result: 'succeeded' | 'failed'
  subjectUrn: string | null
  [key: string]: unknown
}

/**
 * kit 保留字段：contributor 返回这些字段会被忽略
 */
export const RESERVED_ACCESS_LOG_FIELDS = new Set<string>([
  'event',
  'method',
  'path',
  'statusCode',
  'responseTime',
  'result',
  'reqId',
  'clientIp',
  'userAgent',
])

/**
 * 判断是否跳过某次请求访问日志时可见的请求信息
 */
export interface HttpAccessLogRequestInfo extends HttpRequestFields {
  /** 当前 HTTP 适配器请求对象（FastifyRequest / Express Request） */
  request: unknown
  method: string
  path: string
}

/**
 * HttpAccessLogModule 配置
 */
export interface HttpAccessLogModuleOptions {
  /**
   * 跳过某些请求的访问日志：返回 true 表示本次不输出 network.access。
   * 不传时不过滤任何请求（包括健康检查），由应用决定自身路径策略。
   */
  ignore?: (request: HttpAccessLogRequestInfo) => boolean
}
