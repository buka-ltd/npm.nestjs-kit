import { AsyncLocalStorage } from 'node:async_hooks'
import { Injectable } from '@nestjs/common'
import type { HttpRequestFields } from '../types/access-log.types'

const EMPTY_REQUEST_FIELDS: HttpRequestFields = {
  reqId: null,
  clientIp: null,
  userAgent: null,
}

/**
 * HTTP 请求上下文服务
 *
 * 在请求进入时建立 AsyncLocalStorage，供领域事件日志读取 reqId / clientIp / userAgent。
 * 非 HTTP 入口（CLI、后台任务）读取时返回全 null 的默认字段。
 */
@Injectable()
export class HttpRequestContextService {
  private readonly storage = new AsyncLocalStorage<HttpRequestFields>()

  /**
   * 在指定请求上下文中执行回调
   */
  run<T>(fields: HttpRequestFields, callback: () => T): T {
    return this.storage.run(fields, callback)
  }

  /**
   * 读取当前请求字段；不在 HTTP 请求内时返回 undefined
   */
  get(): HttpRequestFields | undefined {
    return this.storage.getStore()
  }

  /**
   * 读取当前请求公共字段；无请求上下文时返回全 null 字段
   */
  getRequestFields(): HttpRequestFields {
    const current = this.storage.getStore()
    return current ? { ...current } : { ...EMPTY_REQUEST_FIELDS }
  }
}
