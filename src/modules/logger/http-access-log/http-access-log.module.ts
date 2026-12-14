import { DynamicModule, Global, MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common'
import { DiscoveryModule } from '@nestjs/core'
import { AccessLogContributorRegistry } from './services/access-log-contributor.registry'
import { HttpAccessLogMiddleware } from './services/http-access-log.middleware'
import { HttpAccessLogService } from './services/http-access-log.service'
import { HttpRequestContextService } from './services/http-request-context.service'
import { HTTP_ACCESS_LOG_OPTIONS } from './http-access-log.options'
import type { HttpAccessLogModuleOptions } from './types/access-log.types'

const ACCESS_LOG_PROVIDERS = [
  HttpRequestContextService,
  AccessLogContributorRegistry,
  HttpAccessLogService,
  HttpAccessLogMiddleware,
]

const ACCESS_LOG_EXPORTS = [
  HttpRequestContextService,
  AccessLogContributorRegistry,
  HttpAccessLogService,
]

/**
 * HTTP 访问日志模块
 *
 * 注册请求上下文服务、contributor 注册表和访问日志服务，
 * 并自动适配 Fastify（请求钩子）或 Express（中间件）。
 * 需与 LoggerModule 一起注册，访问事件通过 @InjectLogger() 输出。
 */
@Global()
@Module({
  imports: [DiscoveryModule],
  providers: ACCESS_LOG_PROVIDERS,
  exports: ACCESS_LOG_EXPORTS,
})
export class HttpAccessLogModule implements NestModule {
  /**
   * 注册访问日志模块；不传 ignore 时默认记录所有请求
   */
  static register(options: HttpAccessLogModuleOptions = {}): DynamicModule {
    return {
      module: HttpAccessLogModule,
      global: true,
      imports: [DiscoveryModule],
      providers: [
        { provide: HTTP_ACCESS_LOG_OPTIONS, useValue: options },
        ...ACCESS_LOG_PROVIDERS,
      ],
      exports: ACCESS_LOG_EXPORTS,
    }
  }

  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(HttpAccessLogMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL })
  }
}
