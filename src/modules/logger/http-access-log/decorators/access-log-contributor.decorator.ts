import { DiscoveryService } from '@nestjs/core'

const accessLogContributorDiscovery = DiscoveryService.createDecorator<true>()

/**
 * 标记一个 Nest provider 为访问日志 contributor
 *
 * 用法：在普通 Nest provider 上同时声明 @Injectable() 与 @AccessLogContributor()，
 * 并实现 AccessLogContributorInterface，再放入任意模块的 providers。
 * Registry 会在应用启动时通过 DiscoveryService 自动发现，并在请求完成后调用其同步
 * contribute(context) 合并字段到 network.access；无需手动注册。
 */
export function AccessLogContributor(): ClassDecorator {
  return accessLogContributorDiscovery(true)
}

/**
 * DiscoveryService 使用的 metadata key
 */
export const ACCESS_LOG_CONTRIBUTOR_METADATA_KEY = accessLogContributorDiscovery.KEY
