---
name: nestjs-kit-logger
description: >
  在 NestJS 代码里注入 logger、写日志、配置日志模块时加载本 skill。覆盖 @InjectLogger(以类名为上下文)、LoggerModule 注册(serviceName/level/pretty)、LoggerConfig 读取 LOG_* 环境变量、pino JSON 结构化日志(HTTP 请求日志、reqId 链路、Loki 检索字段)、脱敏约定。
---

# 统一日志(LoggerModule)

覆盖统一日志,基于 nestjs-pino + pino;LoggerModule 为 `@Global()` 模块,注册一次全局注入。

## 速查表

| 要做什么 | 用什么 |
|---|---|
| 注册统一日志 | `LoggerModule.register({ serviceName })` / `registerAsync` |
| 注入 logger | `@InjectLogger()`(自动以类名为上下文) |
| logger 类型 | `Logger`(nestjs-pino 的 PinoLogger re-export) |
| 环境变量配置 | `LoggerConfig`(`@buka/nestjs-config` 的 `LOG_*` 前缀) |
| 异常自动记日志 | `LoggerErrorInterceptor`(模块自动注册) |

## 注册

```typescript
import { LoggerModule } from '@buka/nestjs-kit'

@Module({
  imports: [
    LoggerModule.register({
      serviceName: 'user-service',
      level: 'info',
      pretty: false,               // 生产 false(原生 JSON),本地开发 true(彩色)
    }),
  ],
})
export class AppModule {}
```

| 选项 | 默认值 | 说明 |
|---|---|---|
| `serviceName` | `'unknown'` | 服务名,Loki 中按 `service` 字段过滤 |
| `environment` | `NODE_ENV` 或 `'development'` | 运行环境 |
| `version` | `npm_package_version` 或 `'0.0.0'` | 版本号 |
| `level` | `'info'` | `fatal/error/warn/info/debug/trace` |
| `pretty` | `false` | 开发模式 pino-pretty 彩色输出 |

`LoggerModule` 是 `@Global()`,**只在 AppModule 注册一次**(重复注册会引发 nestjs-pino 初始化冲突)。

## @InjectLogger 用法

```typescript
import { Injectable } from '@nestjs/common'
import { InjectLogger, Logger } from '@buka/nestjs-kit'

@Injectable()
export class OrderService {
  constructor(
    @InjectLogger()          // 上下文自动为 "OrderService"
    private readonly logger: Logger,
  ) {}

  async createOrder(dto: CreateOrderDto) {
    this.logger.info('开始创建订单', { userId: dto.userId })   // msg + 结构化字段

    try {
      const order = await this.save(dto)
      this.logger.info('订单创建成功', { orderId: order.id })
      return order
    } catch (error) {
      this.logger.error('订单创建失败', { error, userId: dto.userId })
      throw error            // 必须 rethrow!错误日志由 LoggerErrorInterceptor 统一补录
    }
  }
}
```

- `@InjectLogger('CustomContext')` 可自定义上下文名;等价于 nestjs-pino 的 `@InjectPinoLogger(ClassName)`
- 日志内容习惯:`msg`(中文短语)+ 结构化字段对象(`{ userId, orderId, error }` 而不是拼字符串),Loki 按字段检索

## HTTP 自动日志

模块自动为每个请求输出完成日志:方法、路径(URL 只记录路径,不含 query string 与 fragment)、状态码、`responseTime`、`reqId`(优先复用请求已有 ID,其次上游 `X-Request-Id`,否则生成 UUID)。默认不过滤任何路径;需要忽略健康检查等端点时由应用配置 `autoLogging.ignore`。生产日志形如:

```json
{ "level": "info", "time": "...", "reqId": "...", "service": "user-service", "environment": "production", "msg": "request completed", "req": { "method": "GET", "url": "/api/users" }, "res": { "statusCode": 200 }, "responseTime": 42 }
```

## LoggerConfig(环境变量配置)

```typescript
import { Configuration } from '@buka/nestjs-config'
import { LoggerConfig } from '@buka/nestjs-kit'

@Configuration('LOG')
export class AppLoggerConfig extends LoggerConfig {}
// 自动从环境变量读取: LOG_SERVICE_NAME / LOG_ENVIRONMENT / LOG_VERSION / LOG_LEVEL / LOG_PRETTY
```

字段默认值与上表一致(`pretty` 用 `ToBoolean` 转换,`level` 用 `@IsIn` 校验)。该配置类配合 `@buka/nestjs-config` 的模块注入使用(`ConfigModule.inject(AppLoggerConfig, LoggerModule, ...)`)。


## HTTP 访问日志(HttpAccessLogModule)

- `network.access` 是 kit 定义的 HTTP 请求完成事件:每次请求结束输出一条(默认不采样),`result` 只表示 HTTP 状态结果(`statusCode` 在 100–399 为 `succeeded`,否则 `failed`,未知状态码记为 `failed`),不表示业务操作成败;与 nestjs-pino 的 `request completed` 是两条独立日志
- 与 `LoggerModule` 一起使用 `HttpAccessLogModule`(自动适配 Fastify / Express);默认不过滤任何路径,需要排除健康检查等端点时用 `HttpAccessLogModule.register({ ignore: ({ path }) => ... })`
- 请求上下文可通过注入 `HttpRequestContextService` 读取当前请求的 `reqId` / `clientIp` / `userAgent`(`getRequestFields()`,无请求上下文时全为 `null`;Fastify/Express 的异步 handler 内均可读取);它不会自动写入业务事件日志,业务事件需自行合并
- 自定义扩展字段用 `@AccessLogContributor()`,不要在每个 controller 手工拼日志:
  ```typescript
  @Injectable()
  @AccessLogContributor()
  export class RequestAccessLogContributor implements AccessLogContributorInterface {
    contribute(context: AccessLogContext): Record<string, unknown> {
      const request = context.request as { tenantId?: string; actorId?: string }
      return { tenantId: request.tenantId ?? null, actorId: request.actorId ?? null }
    }
  }
  ```
  把它放进任意业务模块的 `providers` 即可,启动时由 `AccessLogContributorRegistry` 自动发现,不需要手动注册;`@AccessLogContributor()` 不等于 `@Injectable()`,注入依赖时两者都要写
- contributor 在请求响应完成后同步调用,只读请求内存状态,不访问数据库/网络;可读 `context.request` 上中间件/guard 挂好的字段;抛错(含返回对象读取异常)会被跳过,不影响响应;多个 contributor 按类名字典序(与 locale 无关)合并,非保留字段同名时后者覆盖前者
- 自定义字段不能覆盖 `event` / `method` / `path` / `statusCode` / `responseTime` / `result` / `reqId` / `clientIp` / `userAgent`;`__proto__` / `constructor` / `prototype` 也会被忽略;`subjectUrn` 可由 contributor 填写
- 完整示例、输出结果与字段说明见 `docs/logger.md`

## 注意事项

- 日志统一经 `@InjectLogger()` 注入:手写 `new Logger()` 或 `console.log/error` 的输出不进 JSON 管道、Loki 不可索引
- 生产 `pretty: false`;本地开发可 `pretty: true`
- catch 里记日志后**必须 rethrow**:错误日志归 `LoggerErrorInterceptor`(模块自动注册)统一输出(含请求上下文与堆栈),业务层重复记完整错误会导致噪音;业务层只记录语义信息(如 `{ userId }`)
- `Logger`/`LoggerErrorInterceptor` 是 nestjs-pino 直接 re-export,方法与选项即 pino 语义
- 日志字段避免 `password`/`token` 等敏感信息,必要时在记日志前脱敏

## 相关 skills

- [nestjs-kit-exception](../nestjs-kit-exception/SKILL.md) — 错误码异常与统一错误响应
