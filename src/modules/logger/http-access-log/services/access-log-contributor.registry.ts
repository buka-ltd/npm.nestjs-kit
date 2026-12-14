import { Injectable, OnApplicationBootstrap } from '@nestjs/common'
import { DiscoveryService } from '@nestjs/core'
import { ACCESS_LOG_CONTRIBUTOR_METADATA_KEY } from '../decorators/access-log-contributor.decorator'
import {
  RESERVED_ACCESS_LOG_FIELDS,
  type AccessLogContext,
  type AccessLogContributorInterface,
} from '../types/access-log.types'

const UNSAFE_ACCESS_LOG_FIELDS = new Set(['__proto__', 'constructor', 'prototype'])

/**
 * 访问日志 contributor 注册表
 *
 * 使用 DiscoveryService 自动发现标注 @AccessLogContributor() 的 provider，
 * 按类名稳定排序后依次收集扩展字段；kit 保留字段不可被覆盖。
 */
@Injectable()
export class AccessLogContributorRegistry implements OnApplicationBootstrap {
  private contributors: AccessLogContributorInterface[] = []

  constructor(private readonly discoveryService: DiscoveryService) {}

  onApplicationBootstrap(): void {
    const wrappers = this.discoveryService.getProviders({
      metadataKey: ACCESS_LOG_CONTRIBUTOR_METADATA_KEY,
    })

    this.contributors = wrappers
      .map((wrapper) => wrapper.instance as AccessLogContributorInterface | undefined)
      .filter((instance): instance is AccessLogContributorInterface => instance !== undefined && typeof instance.contribute === 'function')
      .sort((left, right) => {
        const leftName = left.constructor.name
        const rightName = right.constructor.name
        if (leftName < rightName) return -1
        if (leftName > rightName) return 1
        return 0
      })
  }

  /**
   * 收集所有 contributor 返回的扩展字段
   */
  contribute(context: AccessLogContext): Record<string, unknown> {
    const result: Record<string, unknown> = {}

    for (const contributor of this.contributors) {
      try {
        const contribution = contributor.contribute(context)
        if (!contribution || typeof contribution !== 'object') continue

        const entries: Array<[string, unknown]> = []
        for (const [key, value] of Object.entries(contribution)) {
          if (RESERVED_ACCESS_LOG_FIELDS.has(key) || UNSAFE_ACCESS_LOG_FIELDS.has(key)) continue
          entries.push([key, value])
        }
        for (const [key, value] of entries) {
          result[key] = value
        }
      } catch {
        // contributor 失败不得影响原始请求响应与访问日志输出
        continue
      }
    }

    return result
  }
}
