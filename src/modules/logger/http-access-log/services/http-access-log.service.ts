import { InjectLogger } from '../../decorators/inject-logger.decorator'
import type { PinoLogger } from 'nestjs-pino'
import { Inject, Injectable, OnModuleInit, Optional } from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { AccessLogContributorRegistry } from './access-log-contributor.registry'
import { HttpRequestContextService } from './http-request-context.service'
import {
  ensureRequestIdOnRequest,
  extractRequestFields,
  extractRequestMeta,
  extractResponseTime,
  extractStatusCode,
  type HttpAdapterKind,
} from '../utils/request-extraction'
import { HTTP_ACCESS_LOG_OPTIONS } from '../http-access-log.options'
import {
  NETWORK_ACCESS_EVENT,
  type AccessLogContext,
  type HttpAccessLogModuleOptions,
  type HttpAccessLogRequestInfo,
  type HttpRequestFields,
  type NetworkAccessLog,
} from '../types/access-log.types'

interface AdapterLike {
  getType?: () => string
  getInstance?: () => unknown
}

interface FastifyInstanceLike {
  addHook: (name: string, hook: (...args: unknown[]) => void) => void
}

interface RequestState {
  startedAt: number
  fields?: HttpRequestFields
}

/**
 * HTTP 访问日志服务
 *
 * 负责在请求结束时输出 network.access 事件；Fastify 通过 onRequest/preValidation/onResponse
 * 钩子接入，Express 通过 HttpAccessLogMiddleware 接入。业务领域不直接调用本服务。
 */
@Injectable()
export class HttpAccessLogService implements OnModuleInit {
  private readonly requestStates = new WeakMap<object, RequestState>()
  private installed = false

  constructor(
    @InjectLogger()
    private readonly logger: PinoLogger,
    private readonly requestContextService: HttpRequestContextService,
    private readonly contributorRegistry: AccessLogContributorRegistry,
    private readonly httpAdapterHost: HttpAdapterHost,
    @Optional() @Inject(HTTP_ACCESS_LOG_OPTIONS) private readonly options?: HttpAccessLogModuleOptions,
  ) {}

  onModuleInit(): void {
    this.installFastifyHooks()
  }

  /**
   * 记录请求开始时间
   */
  startRequest(rawRequest: unknown, fields?: HttpRequestFields): void {
    if (rawRequest && typeof rawRequest === 'object') {
      this.requestStates.set(rawRequest, { startedAt: Date.now(), fields })
    }
  }

  /**
   * 为 Fastify 安装请求生命周期钩子
   */
  private installFastifyHooks(): void {
    if (this.installed) return
    const adapter = this.httpAdapterHost?.httpAdapter as AdapterLike | undefined
    if (!adapter || typeof adapter.getType !== 'function' || adapter.getType() !== 'fastify') return
    if (typeof adapter.getInstance !== 'function') return

    const instance = adapter.getInstance() as FastifyInstanceLike | undefined
    if (!instance || typeof instance.addHook !== 'function') return

    instance.addHook('onRequest', (request: unknown, _reply: unknown, done: unknown) => {
      const finish = typeof done === 'function' ? done as (error?: Error) => void : () => undefined
      let fields: HttpRequestFields
      try {
        fields = extractRequestFields(request, 'fastify')
        ensureRequestIdOnRequest(request, fields.reqId)
        this.startRequest(request, fields)
      } catch {
        finish()
        return
      }
      this.requestContextService.run(fields, () => finish())
    })

    instance.addHook('preValidation', (request: unknown, _reply: unknown, done: unknown) => {
      const finish = typeof done === 'function' ? done as (error?: Error) => void : () => undefined
      let fields: HttpRequestFields
      try {
        fields = this.getStoredFields(request) ?? extractRequestFields(request, 'fastify')
      } catch {
        finish()
        return
      }
      this.requestContextService.run(fields, () => finish())
    })

    instance.addHook('onResponse', (request: unknown, reply: unknown, done: unknown) => {
      const finish = typeof done === 'function' ? done as (error?: Error) => void : () => undefined
      try {
        this.recordAccess('fastify', request, reply)
      } catch {
        // 日志失败不得影响响应
      } finally {
        finish()
      }
    })

    this.installed = true
  }

  /**
   * 构造并输出 network.access 事件
   */
  recordAccess(kind: HttpAdapterKind, rawRequest: unknown, rawResponse: unknown): void {
    try {
      const state = rawRequest && typeof rawRequest === 'object'
        ? this.requestStates.get(rawRequest)
        : undefined
      const fields = state?.fields ?? extractRequestFields(rawRequest, kind)
      const { method, path } = extractRequestMeta(rawRequest, kind)
      const requestInfo: HttpAccessLogRequestInfo = {
        request: rawRequest,
        method,
        path,
        ...fields,
      }

      let ignored = false
      try {
        ignored = this.options?.ignore?.(requestInfo) === true
      } catch {
        ignored = false
      }
      if (ignored) return

      const statusCode = extractStatusCode(rawResponse)
      const responseTime = extractResponseTime(rawResponse, state?.startedAt)
      const result: 'succeeded' | 'failed' = statusCode >= 100 && statusCode < 400 ? 'succeeded' : 'failed'
      const base = { method, path, statusCode, responseTime, result }

      const context: AccessLogContext = {
        request: rawRequest,
        ...base,
        ...fields,
      }
      const contribution = this.contributorRegistry.contribute(context)

      const event: NetworkAccessLog = {
        subjectUrn: null,
        ...contribution,
        event: NETWORK_ACCESS_EVENT,
        ...base,
        ...fields,
      }

      this.logger.info(event, '访问请求完成')
    } catch {
      // 访问日志属于旁路，任何异常都不能影响正常响应
    } finally {
      this.deleteStartTime(rawRequest)
    }
  }

  private deleteStartTime(rawRequest: unknown): void {
    if (rawRequest && typeof rawRequest === 'object') {
      this.requestStates.delete(rawRequest)
    }
  }

  private getStoredFields(rawRequest: unknown): HttpRequestFields | undefined {
    if (!rawRequest || typeof rawRequest !== 'object') return undefined
    return this.requestStates.get(rawRequest)?.fields
  }
}
