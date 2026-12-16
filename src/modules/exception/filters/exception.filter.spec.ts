import { afterEach, describe, expect, it, jest } from '@jest/globals'
import { Logger, UnauthorizedException, type ArgumentsHost } from '@nestjs/common'

import { ErrorCodeRegistry } from '../error-code.registry.js'
import { ErrorCodeExceptionFilter } from './exception.filter.js'

interface FakeResponse {
  statusCode?: number
  body?: unknown
  status(code: number): FakeResponse
  send(body: unknown): void
}

function createHost(): { host: ArgumentsHost; response: FakeResponse } {
  const response: FakeResponse = {
    status(code: number) {
      this.statusCode = code
      return this
    },
    send(body: unknown) {
      this.body = body
    },
  }
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as unknown as ArgumentsHost
  return { host, response }
}

describe('ErrorCodeExceptionFilter 数据库错误收敛', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('默认把 ORM 包装的数据库连接耗尽收敛为通用 0000-503，并保留原始异常日志', () => {
    ErrorCodeRegistry.getInstance().setSystemId(2)
    const logger = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    const raw = new Error('remaining connection slots are reserved for roles with the SUPERUSER attribute')
    raw.name = 'DriverException'
    Object.assign(raw, { code: '53300' })
    const { host, response } = createHost()

    new ErrorCodeExceptionFilter().catch(raw, host)

    expect(response.statusCode).toBe(503)
    expect(response.body).toEqual({
      error: {
        code: 'D0-0002-0000-503',
        message: '服务暂时不可用，请稍后重试',
        details: [],
      },
    })
    expect(logger).toHaveBeenCalledTimes(1)
    expect(String(logger.mock.calls[0]?.[0])).toContain('53300')
    expect(JSON.stringify(response.body)).not.toContain('53300')
    expect(JSON.stringify(response.body)).not.toContain('connection slots')
    expect(JSON.stringify(response.body)).not.toContain('数据库')
    expect(JSON.stringify(response.body)).not.toContain('基础设施')
  })

  it('内部服务关闭收敛时返回 0002 数据库错误码，仍不回显驱动原文', () => {
    ErrorCodeRegistry.getInstance().setSystemId(2)
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    const raw = new Error('remaining connection slots are reserved for roles with the SUPERUSER attribute')
    raw.name = 'DriverException'
    Object.assign(raw, { code: '53300' })
    const { host, response } = createHost()

    new ErrorCodeExceptionFilter({ databaseErrorResponse: 'specific' }).catch(raw, host)

    expect(response.statusCode).toBe(503)
    expect(response.body).toEqual({
      error: {
        code: 'S0-0002-0002-001',
        message: '数据库连接已耗尽',
        details: [],
      },
    })
    expect(JSON.stringify(response.body)).not.toContain('connection slots')
  })

  it('已由业务域处理的 HTTP 异常不经过数据库分类', () => {
    const { host, response } = createHost()

    new ErrorCodeExceptionFilter().catch(new UnauthorizedException(), host)

    expect(response.statusCode).toBe(401)
    expect((response.body as { error: { code: string } }).error.code).toBe('A0-0002-0000-401')
  })

  it('未知异常仍保留通用 500，不被误判为数据库不可用', () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const { host, response } = createHost()

    new ErrorCodeExceptionFilter().catch(new Error('代码缺陷'), host)

    expect(response.statusCode).toBe(500)
    expect((response.body as { error: { code: string } }).error.code).toBe('S0-0002-0000-0FM')
  })
})
