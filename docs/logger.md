# LoggerModule — 日志模块

## 概述

`LoggerModule` 提供统一的日志方案，基于 [nestjs-pino](https://github.com/iamolegga/nestjs-pino) 和 [pino](https://github.com/pinojs/pino) 构建。预配置 Grafana/Loki 友好的 JSON 日志格式，自动注入服务元数据（服务名、环境、版本号）。

模块核心能力：

- 开箱即用的 JSON 日志，无缝对接 Grafana/Loki
- 自动注入 `service`、`environment`、`version` 元数据
- 开发模式 `pino-pretty` 彩色输出
- `@InjectLogger()` 装饰器，自动以类名为日志上下文
- 支持同步和异步两种注册方式
- 可配合 `@buka/nestjs-config` 使用

```typescript
import { LoggerModule, Logger, InjectLogger } from '@buka/nestjs-kit'
```

## 模块配置

### register（同步注册）

直接传入配置对象：

```typescript
import { Module } from '@nestjs/common'
import { LoggerModule } from '@buka/nestjs-kit'

@Module({
  imports: [
    LoggerModule.register({
      serviceName: 'my-service',
      environment: 'production',
      version: '1.0.0',
      level: 'info',
    }),
  ],
})
export class AppModule {}
```

### registerAsync（异步注册）

从其他配置源（如 `@buka/nestjs-config`）获取配置：

```typescript
import { Module } from '@nestjs/common'
import { LoggerModule } from '@buka/nestjs-kit'
import { ConfigModule, PinoConfig } from '@buka/nestjs-config'

@Module({
  imports: [
    ConfigModule.inject(PinoConfig, LoggerModule, (config) => ({
      serviceName: config.serviceName,
      level: config.level,
      pretty: config.pretty,
    })),
  ],
})
export class AppModule {}
```

也可以使用标准的 `useFactory` 模式：

```typescript
@Module({
  imports: [
    LoggerModule.registerAsync({
      inject: [MyConfigService],
      useFactory: (config: MyConfigService) => ({
        serviceName: config.name,
        level: config.logLevel,
      }),
    }),
  ],
})
export class AppModule {}
```

> `LoggerModule` 是 `@Global()` 全局模块，只需在 AppModule 中注册一次，所有模块均可使用。

## 配置选项

| 选项 | 类型 | 必填 | 默认值 | 说明 |
|------|------|------|--------|------|
| `serviceName` | `string` | 否 | `'unknown'` | 服务名称，Grafana/Loki 中按服务过滤日志 |
| `environment` | `string` | 否 | `NODE_ENV` 或 `'development'` | 运行环境 |
| `version` | `string` | 否 | `npm_package_version` 或 `'0.0.0'` | 服务版本号，生产环境由 CI/CD 注入 |
| `level` | `string` | 否 | `'info'` | 日志级别：`'fatal'`、`'error'`、`'warn'`、`'info'`、`'debug'`、`'trace'` |
| `pretty` | `boolean` | 否 | `false` | 开发模式——启用 `pino-pretty` 彩色输出，生产环境设为 `false` 输出原生 JSON |

## 日志输出格式

### 生产环境（`pretty: false`，默认）

原生 JSON 格式，每行一条 JSON 日志，Grafana/Loki 可直接索引：

```json
{
  "level": "info",
  "time": "2025-05-10T08:30:00.000Z",
  "reqId": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
  "service": "my-service",
  "environment": "production",
  "version": "1.0.0",
  "msg": "request completed",
  "req": { "method": "GET", "url": "/api/users" },
  "res": { "statusCode": 200 },
  "responseTime": 42
}
```

### 开发环境（`pretty: true`）

启用 `pino-pretty` 传输，彩色人性化输出。

## HTTP 自动日志

模块自动记录每个 HTTP 请求的完成日志，包含：

- 请求方法、路径（URL 只记录路径，不包含 query string 与 fragment）
- 响应状态码
- 响应耗时（`responseTime`，毫秒）
- 请求 ID（优先复用请求已有 ID，其次上游 `X-Request-Id` 头，否则自动生成 UUID）

默认记录所有请求，不内置任何路径过滤。如需忽略健康检查等端点，由应用自行配置 `autoLogging.ignore`。

## @InjectLogger 装饰器

在构造函数中注入 `Logger`，自动以当前类名为日志上下文：

```typescript
import { Injectable } from '@nestjs/common'
import { InjectLogger } from '@buka/nestjs-kit'
import { Logger } from '@buka/nestjs-kit'

@Injectable()
export class UserService {
  constructor(
    @InjectLogger()
    private readonly logger: Logger,
  ) {}

  async findOne(id: string) {
    this.logger.info('查询用户', { userId: id })
    // 日志上下文自动为 "UserService"
  }
}
```

如需自定义上下文名称：

```typescript
@InjectLogger('CustomContext')
private readonly logger: Logger
```

> `@InjectLogger()` 等价于 `@InjectPinoLogger(UserService.name)`，省去手动填写类名。

## LoggerConfig 配置基类

`LoggerConfig` 是配合 `@buka/nestjs-config` 使用的配置基类，字段与 `LoggerModuleOptions` 一一对应：

```typescript
import { Configuration } from '@buka/nestjs-config'
import { LoggerConfig } from '@buka/nestjs-kit'

@Configuration('LOG')
export class AppLoggerConfig extends LoggerConfig {
  // 继承以下字段，可通过环境变量覆盖：
  // LOG_SERVICE_NAME
  // LOG_ENVIRONMENT
  // LOG_VERSION
  // LOG_LEVEL
  // LOG_PRETTY
}
```

然后通过 `ConfigModule.inject` 注入：

```typescript
ConfigModule.inject(AppLoggerConfig, LoggerModule, (config) => ({
  serviceName: config.serviceName,
  level: config.level,
  pretty: config.pretty,
}))
```

### 配置字段

| 字段 | 类型 | 默认值 | 环境变量示例 |
|------|------|--------|-------------|
| `serviceName` | `string` | `'unknown'` | `LOG_SERVICE_NAME=my-service` |
| `environment` | `string` | `NODE_ENV` 或 `'development'` | `LOG_ENVIRONMENT=production` |
| `version` | `string` | `npm_package_version` 或 `'0.0.0'` | `LOG_VERSION=1.0.0` |
| `level` | `'fatal' \| 'error' \| 'warn' \| 'info' \| 'debug' \| 'trace'` | `'info'` | `LOG_LEVEL=debug` |
| `pretty` | `boolean` | `false` | `LOG_PRETTY=true` |

## LoggerErrorInterceptor

模块自动注册 `LoggerErrorInterceptor`，在异常抛出时自动记录错误日志，包含请求上下文和错误堆栈。

## 模块依赖关系

```
LoggerModule  ──依赖──▶ nestjs-pino (pino)
```

> `LoggerModule` 仅依赖 `nestjs-pino`（peer dependency），不依赖 `@buka/nestjs-kit` 中的其他模块。

## 完整使用示例

### 1. 注册模块

```typescript
import { Module } from '@nestjs/common'
import { LoggerModule } from '@buka/nestjs-kit'

@Module({
  imports: [
    LoggerModule.register({
      serviceName: 'user-service',
      level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
      pretty: process.env.NODE_ENV !== 'production',
    }),
  ],
})
export class AppModule {}
```

### 2. 在 Service 中使用

```typescript
import { Injectable } from '@nestjs/common'
import { InjectLogger } from '@buka/nestjs-kit'
import { Logger } from '@buka/nestjs-kit'

@Injectable()
export class OrderService {
  constructor(
    @InjectLogger()
    private readonly logger: Logger,
  ) {}

  async createOrder(data: CreateOrderDto) {
    this.logger.info('开始创建订单', { userId: data.userId })

    try {
      const order = await this.save(data)
      this.logger.info('订单创建成功', { orderId: order.id })
      return order
    } catch (error) {
      this.logger.error('订单创建失败', { error, userId: data.userId })
      throw error
    }
  }
}
```

### 3. 在 Controller 中使用

```typescript
import { Controller, Get, Param } from '@nestjs/common'
import { InjectLogger } from '@buka/nestjs-kit'
import { Logger } from '@buka/nestjs-kit'

@Controller('users')
export class UserController {
  constructor(
    @InjectLogger()
    private readonly logger: Logger,
  ) {}

  @Get(':id')
  async findOne(@Param('id') id: string) {
    this.logger.debug('收到查询用户请求', { userId: id })
    return this.userService.findOne(id)
  }
}
```


## HTTP 访问日志事件（HttpAccessLogModule）

`HttpAccessLogModule` 在 `LoggerModule` 的基础上输出固定事件 `network.access`，并提供请求上下文与扩展字段机制。使用前需先注册 `LoggerModule`。

### `network.access` 是什么

`network.access` 是 kit 定义的 HTTP 访问请求完成事件契约：**每次 HTTP 请求结束输出一条**（默认不采样；是否跳过由应用配置的 `ignore` 决定），记录这次请求在传输层的结果。

- `network.access` 不是业务操作日志，也不是网络流量日志；`result` 只表示 HTTP 响应结果（`statusCode` 在 100–399 为 `succeeded`，否则 `failed`；无法读取状态码时按 0 记为 `failed`），不代表业务操作成败。
- 事件名固定为 `network.access`，由 `HttpAccessLogModule` 直接输出；它与 `LoggerModule` 默认的 nestjs-pino `request completed` 日志是两条独立日志，互不替代，可同时存在。
- 事件不记录请求体、query string、cookie、Authorization 等敏感内容。

事件字段：

| 字段 | 含义 |
| --- | --- |
| `event` | 固定为 `network.access` |
| `method` | HTTP 请求方法 |
| `path` | 请求路径，去掉 query 与 fragment；Fastify 有路由模板时优先使用路由模板 |
| `statusCode` | 响应状态码；无法读取时为 `0` |
| `responseTime` | 响应耗时（毫秒） |
| `result` | HTTP 结果：`succeeded` / `failed`（未知状态码记为 `failed`） |
| `reqId` | 请求 ID，优先复用请求已有 ID；否则取 `X-Request-Id`，最后生成 UUID。已有 ID 会被写入请求，以便与 pino 请求日志关联 |
| `clientIp` | 框架解析的客户端地址；经过反向代理时由应用配置信任代理 |
| `userAgent` | User-Agent，超过 512 字符会截断 |
| `subjectUrn` | 默认 `null`；由 `@AccessLogContributor()` 扩展提供，kit 不解析身份 |

### 配置

直接导入 `HttpAccessLogModule` 时不过滤任何请求。需要跳过健康检查等路径时，使用 `HttpAccessLogModule.register` 传入 `ignore`：

```typescript
import { HttpAccessLogModule, LoggerModule } from '@buka/nestjs-kit'

@Module({
  imports: [
    LoggerModule.register({ serviceName: 'my-service' }),
    HttpAccessLogModule.register({
      ignore: ({ path }) => path.startsWith('/health'),
    }),
  ],
})
export class AppModule {}
```

`ignore` 接收 `{ request, method, path, reqId, clientIp, userAgent }`，返回 `true` 表示本次不输出 `network.access`。健康检查等路径策略属于应用选择，kit 不内置默认排除规则。`ignore` 回调抛错时不会跳过该请求，仍会输出访问日志。

### 请求上下文

`HttpRequestContextService` 用 `AsyncLocalStorage` 保存当前请求的 `reqId` / `clientIp` / `userAgent`：

- 在 HTTP 请求内注入该服务并调用 `getRequestFields()`，读到当前请求的三个字段；
- Fastify 与 Express 的请求处理链（含异步 handler）内均可读取；Fastify 会在 body 解析后的 `preValidation` 阶段重新进入上下文；
- 在 CLI、队列任务等非 HTTP 入口调用时，返回 `{ reqId: null, clientIp: null, userAgent: null }`；
- 该服务只提供读取，不会自动把字段写进业务日志。**业务事件日志**（例如登录、注销、配置变更事件）需要自己合并这些字段；`network.access` 的扩展字段则使用下面的 contributor 机制。

### 自定义扩展字段（@AccessLogContributor）

`network.access` 的基础字段只有请求方法、路径、状态码、耗时和请求公共字段。业务需要补充操作者、租户、资源类型等字段时，不要在每个 controller 里手工拼日志，而是声明一个 **访问日志 contributor**，由 kit 在请求结束时统一调用并合并字段。

#### 1. 编写 contributor

contributor 就是一个普通 Nest provider，额外标注 `@AccessLogContributor()` 并实现 `AccessLogContributorInterface`：

```typescript
import { Injectable } from '@nestjs/common'
import {
  AccessLogContributor,
  type AccessLogContext,
  type AccessLogContributorInterface,
} from '@buka/nestjs-kit'

interface RequestWithAccessInfo {
  tenantId?: string
  actorId?: string
}

@Injectable()
@AccessLogContributor()
export class RequestAccessLogContributor implements AccessLogContributorInterface {
  contribute(context: AccessLogContext): Record<string, unknown> {
    const request = context.request as RequestWithAccessInfo

    // 只读请求内存状态；异步签名不适用，不能访问数据库或网络
    return {
      tenantId: request.tenantId ?? null,
      actorId: request.actorId ?? null,
    }
  }
}
```

`@AccessLogContributor()` 只负责打上 Discovery 标记，**不会代替 `@Injectable()`**；即使 contributor 通过构造函数注入其他 provider，也必须声明 `@Injectable()`。

#### 2. 放进 Nest 模块的 providers

```typescript
@Module({
  providers: [RequestAccessLogContributor],
})
export class RequestLogModule {}
```

把该模块加入应用的 `imports` 即可。`AccessLogContributorRegistry` 会在应用启动时用 `DiscoveryService` 自动发现所有 providers 中带标记的类，不需要手动注册到 `AccessLogContributorRegistry`，也不需要在请求里调用它。

#### 3. 输出结果

上面的 contributor 会让每条 `network.access` 多出 `tenantId` 与 `actorId`：

```json
{
  "event": "network.access",
  "method": "POST",
  "path": "/orders",
  "statusCode": 201,
  "responseTime": 12,
  "result": "succeeded",
  "reqId": "req-1",
  "clientIp": "203.0.113.10",
  "userAgent": "Mozilla/5.0 ...",
  "subjectUrn": null,
  "tenantId": "tenant-demo",
  "actorId": "user-42"
}
```

#### 行为约定

- **调用时机**：请求结束、响应完成后调用；`ignore` 返回 `true` 的请求不会调用 contributor。
- **同步且只读**：`contribute` 必须是同步方法，只能读取请求内存中的状态；不得访问数据库、缓存或网络，也不要把请求体原样放回日志。
- **多个 contributor**：可以同时存在多个 contributor，都会被执行；按类名字典序（稳定、与 locale 无关）依次合并。非保留字段同名时，按该顺序靠后的 contributor 覆盖前面的，建议使用稳定且不冲突的字段名。
- **保留字段**：`event`、`method`、`path`、`statusCode`、`responseTime`、`result`、`reqId`、`clientIp`、`userAgent` 为 kit 保留字段，contributor 返回这些键会被忽略；`__proto__`、`constructor`、`prototype` 也会被忽略；`subjectUrn` 是预留的扩展字段（默认 `null`），可由 contributor 填写。
- **失败隔离**：单个 contributor 抛错（含返回对象读取字段时抛错）只跳过该 contributor，不影响其他 contributor、`network.access` 输出，更不影响原 HTTP 响应。
- **可观察的上下文**：`AccessLogContext` 提供 `request`（FastifyRequest / Express Request）、`method`、`path`、`statusCode`、`responseTime`、`result` 以及 `reqId` / `clientIp` / `userAgent`。请求对象可用于读取中间件或 guard 事先挂在请求上的字段，但不要在 contributor 中发起新的异步查询。

## 注意事项

> `LoggerModule` 是全局模块，应在 AppModule 中只注册一次。重复注册会导致 nestjs-pino 初始化冲突。

> 生产环境建议将 `pretty` 设为 `false`（默认值），输出原生 JSON 以获得最优的 Loki 写入性能和索引效率。

> `LoggerErrorInterceptor` 由模块自动注册。如需自定义错误拦截器，可以在 providers 中覆盖。
