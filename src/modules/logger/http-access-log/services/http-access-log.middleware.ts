import { Injectable, type NestMiddleware } from '@nestjs/common'
import { HttpAdapterHost } from '@nestjs/core'
import { HttpAccessLogService } from './http-access-log.service'
import { HttpRequestContextService } from './http-request-context.service'
import {
  ensureRequestIdOnRequest,
  extractRequestFields,
} from '../utils/request-extraction'

interface ResponseLike {
  once?: (event: string, listener: () => void) => void
}

/**
 * Express 适配中间件
 *
 * Fastify 使用 HttpAccessLogService 的钩子；本中间件在 Fastify 下直接放行，
 * 在 Express 下建立请求上下文并在响应 finish 时输出访问日志。
 */
@Injectable()
export class HttpAccessLogMiddleware implements NestMiddleware {
  constructor(
    private readonly httpAdapterHost: HttpAdapterHost,
    private readonly accessLogService: HttpAccessLogService,
    private readonly requestContextService: HttpRequestContextService,
  ) {}

  use(rawRequest: unknown, rawResponse: unknown, next: () => void): void {
    const adapter = this.httpAdapterHost?.httpAdapter as { getType?: () => string } | undefined
    if (adapter && typeof adapter.getType === 'function' && adapter.getType() === 'fastify') {
      next()
      return
    }

    let fields: ReturnType<typeof extractRequestFields>
    try {
      fields = extractRequestFields(rawRequest, 'express')
      ensureRequestIdOnRequest(rawRequest, fields.reqId)
      this.accessLogService.startRequest(rawRequest, fields)
    } catch {
      next()
      return
    }

    const response = rawResponse as ResponseLike
    this.requestContextService.run(fields, () => {
      if (typeof response?.once === 'function') {
        try {
          response.once('finish', () => {
            try {
              this.accessLogService.recordAccess('express', rawRequest, rawResponse)
            } catch {
              // 日志失败不得影响响应
            }
          })
        } catch {
          // 监听注册失败不得影响响应
        }
      }
      next()
    })
  }
}
