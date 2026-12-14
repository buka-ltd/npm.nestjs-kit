import { describe, expect, it, jest } from '@jest/globals'
import { HttpAdapterHost } from '@nestjs/core'
import { HttpAccessLogService } from './http-access-log.service'
import { HttpRequestContextService } from './http-request-context.service'

function createLogger(): { info: jest.Mock } {
  return { info: jest.fn() }
}

function createRegistry(fields: Record<string, unknown> | (() => Record<string, unknown>) = {}): {
  contribute: jest.Mock
} {
  return {
    contribute: jest.fn(() => (typeof fields === 'function' ? fields() : fields)),
  }
}

describe('HttpAccessLogService', () => {
  it('输出 network.access 字段与 contributor 扩展，path 去 query', () => {
    const logger = createLogger()
    const context = new HttpRequestContextService()
    const registry = createRegistry({ subjectUrn: 'urn:example:principal:p1' })
    const service = new HttpAccessLogService(
      logger as never,
      context,
      registry as never,
      { httpAdapter: undefined } as unknown as HttpAdapterHost,
    )
    const request = {
      id: 'req-fastify',
      raw: {
        id: 'req-fastify',
        headers: {
          'user-agent': 'Agent/1.0',
        },
        ip: '203.0.113.10',
        method: 'GET',
        url: '/api/v1/me?token=secret',
      },
      headers: {
        'user-agent': 'Agent/1.0',
      },
      ip: '203.0.113.10',
      method: 'GET',
      url: '/api/v1/me?token=secret',
      routeOptions: { url: '/api/v1/me' },
    }
    const reply = { statusCode: 200 }

    service.startRequest(request)
    service.recordAccess('fastify', request, reply)

    expect(logger.info).toHaveBeenCalledTimes(1)
    expect(logger.info.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      event: 'network.access',
      method: 'GET',
      path: '/api/v1/me',
      statusCode: 200,
      result: 'succeeded',
      subjectUrn: 'urn:example:principal:p1',
      reqId: 'req-fastify',
      clientIp: '203.0.113.10',
      userAgent: 'Agent/1.0',
    }))
  })

  it('失败状态记为 failed，默认不排除任何路径', () => {
    const logger = createLogger()
    const context = new HttpRequestContextService()
    const service = new HttpAccessLogService(
      logger as never,
      context,
      createRegistry() as never,
      { httpAdapter: undefined } as unknown as HttpAdapterHost,
    )
    const request = {
      raw: { id: 'req-1', method: 'POST', url: '/api/v1/authn/token' },
      method: 'POST',
      url: '/api/v1/authn/token',
      routeOptions: { url: '/api/v1/authn/token' },
    }
    service.recordAccess('fastify', request, { statusCode: 401 })
    expect(logger.info.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ result: 'failed', statusCode: 401 }))

    const healthRequest = {
      raw: { id: 'req-2', method: 'GET', url: '/health' },
      method: 'GET',
      url: '/health',
      routeOptions: { url: '/health' },
    }
    service.recordAccess('fastify', healthRequest, { statusCode: 200 })
    expect(logger.info).toHaveBeenCalledTimes(2)
    expect(logger.info.mock.calls[1]?.[0]).toEqual(expect.objectContaining({
      event: 'network.access',
      path: '/health',
    }))
  })

  it('通过 ignore 选项跳过指定请求', () => {
    const logger = createLogger()
    const context = new HttpRequestContextService()
    const service = new HttpAccessLogService(
      logger as never,
      context,
      createRegistry() as never,
      { httpAdapter: undefined } as unknown as HttpAdapterHost,
      { ignore: ({ path }) => path.startsWith('/health') },
    )
    const request = {
      raw: { id: 'req-health', method: 'GET', url: '/health' },
      method: 'GET',
      url: '/health',
      routeOptions: { url: '/health' },
    }
    service.recordAccess('fastify', request, { statusCode: 200 })
    expect(logger.info).not.toHaveBeenCalled()
  })

  it('日志或 contributor 异常不影响调用', () => {
    const logger = {
      info: jest.fn(() => {
        throw new Error('logger down')
      }),
    }
    const registry = {
      contribute: jest.fn(() => {
        throw new Error('contributor down')
      }),
    }
    const service = new HttpAccessLogService(
      logger as never,
      new HttpRequestContextService(),
      registry as never,
      { httpAdapter: undefined } as unknown as HttpAdapterHost,
    )
    const request = {
      raw: { id: 'req-1', method: 'GET', url: '/api/x' },
      method: 'GET',
      url: '/api/x',
      routeOptions: { url: '/api/x' },
    }
    expect(() => service.recordAccess('fastify', request, { statusCode: 200 })).not.toThrow()
  })

  it('Fastify 适配器在 onModuleInit 注册 onRequest/onResponse 钩子', () => {
    const hooks = new Map<string, (...args: unknown[]) => void>()
    const instance = {
      addHook: jest.fn((name: string, hook: (...args: unknown[]) => void) => {
        hooks.set(name, hook)
      }),
    }
    const adapterHost = {
      httpAdapter: {
        getType: () => 'fastify',
        getInstance: () => instance,
      },
    } as unknown as HttpAdapterHost
    const logger = createLogger()
    const context = new HttpRequestContextService()
    const service = new HttpAccessLogService(
      logger as never,
      context,
      createRegistry() as never,
      adapterHost,
    )

    service.onModuleInit()
    expect(hooks.has('onRequest')).toBe(true)
    expect(hooks.has('preValidation')).toBe(true)
    expect(hooks.has('onResponse')).toBe(true)

    const request = {
      raw: { id: 'req-hook', method: 'GET', url: '/api/x' },
      method: 'GET',
      url: '/api/x',
      routeOptions: { url: '/api/x' },
    }
    let contextInsideNext: unknown
    hooks.get('onRequest')?.(request, {}, () => {
      contextInsideNext = context.get()
    })
    expect(contextInsideNext).toEqual(expect.objectContaining({ reqId: 'req-hook' }))

    let contextInPreValidation: unknown
    hooks.get('preValidation')?.(request, {}, () => {
      contextInPreValidation = context.get()
    })
    expect(contextInPreValidation).toEqual(expect.objectContaining({ reqId: 'req-hook' }))

    let doneCalled = false
    hooks.get('onResponse')?.(request, { statusCode: 204 }, () => {
      doneCalled = true
    })
    expect(doneCalled).toBe(true)
    expect(logger.info).toHaveBeenCalledTimes(1)
  })

  it('startRequest 保存的字段在 recordAccess 时复用，不重新生成 reqId', () => {
    const logger = createLogger()
    const registry = createRegistry()
    const service = new HttpAccessLogService(
      logger as never,
      new HttpRequestContextService(),
      registry as never,
      { httpAdapter: undefined } as unknown as HttpAdapterHost,
    )
    const request = {
      raw: { method: 'GET', url: '/api/x' },
      method: 'GET',
      url: '/api/x',
      headers: { 'x-request-id': 'changed-later' },
    }
    service.startRequest(request, { reqId: 'req-stable', clientIp: '1.2.3.4', userAgent: 'Agent/1.0' })
    service.recordAccess('fastify', request, { statusCode: 200 })

    expect(logger.info.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      reqId: 'req-stable',
      clientIp: '1.2.3.4',
      userAgent: 'Agent/1.0',
    }))
  })

  it('Fastify onRequest 生成的 reqId 在 onResponse 复用', () => {
    const hooks = new Map<string, (...args: unknown[]) => void>()
    const instance = {
      addHook: jest.fn((name: string, hook: (...args: unknown[]) => void) => {
        hooks.set(name, hook)
      }),
    }
    const adapterHost = {
      httpAdapter: {
        getType: () => 'fastify',
        getInstance: () => instance,
      },
    } as unknown as HttpAdapterHost
    const logger = createLogger()
    const context = new HttpRequestContextService()
    const service = new HttpAccessLogService(
      logger as never,
      context,
      createRegistry() as never,
      adapterHost,
    )
    service.onModuleInit()

    const request = {
      raw: { headers: {} },
      headers: {},
      method: 'GET',
      url: '/api/x',
      routeOptions: { url: '/api/x' },
    }
    let reqIdInContext: string | null | undefined
    hooks.get('onRequest')?.(request, {}, () => {
      reqIdInContext = context.get()?.reqId
    })
    hooks.get('onResponse')?.(request, { statusCode: 200 }, () => {})

    expect(reqIdInContext).toMatch(/^[0-9a-f-]{36}$/)
    expect(logger.info.mock.calls[0]?.[0]).toEqual(expect.objectContaining({ reqId: reqIdInContext }))
  })

  it('未知状态码记为 failed', () => {
    const logger = createLogger()
    const service = new HttpAccessLogService(
      logger as never,
      new HttpRequestContextService(),
      createRegistry() as never,
      { httpAdapter: undefined } as unknown as HttpAdapterHost,
    )
    const request = {
      raw: { id: 'req-unknown', method: 'GET', url: '/api/x' },
      method: 'GET',
      url: '/api/x',
      routeOptions: { url: '/api/x' },
    }
    service.recordAccess('fastify', request, {})

    expect(logger.info.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      statusCode: 0,
      result: 'failed',
    }))
  })

  it('ignore 跳过时不调用 contributor 并清理状态', () => {
    const logger = createLogger()
    const registry = createRegistry()
    let firstCall = true
    const service = new HttpAccessLogService(
      logger as never,
      new HttpRequestContextService(),
      registry as never,
      { httpAdapter: undefined } as unknown as HttpAdapterHost,
      {
        ignore: () => {
          const ignored = firstCall
          firstCall = false
          return ignored
        },
      },
    )
    const request = {
      raw: { id: 'req-health', method: 'GET', url: '/health' },
      method: 'GET',
      url: '/health',
      routeOptions: { url: '/health' },
    }
    service.startRequest(request, { reqId: 'req-health', clientIp: null, userAgent: null })
    service.recordAccess('fastify', request, { statusCode: 200 })

    expect(logger.info).not.toHaveBeenCalled()
    expect(registry.contribute).not.toHaveBeenCalled()

    service.recordAccess('fastify', request, { statusCode: 200 })
    expect(logger.info).toHaveBeenCalledTimes(1)
  })

  it('ignore 抛错时继续输出访问日志', () => {
    const logger = createLogger()
    const service = new HttpAccessLogService(
      logger as never,
      new HttpRequestContextService(),
      createRegistry() as never,
      { httpAdapter: undefined } as unknown as HttpAdapterHost,
      {
        ignore: () => {
          throw new Error('ignore failed')
        },
      },
    )
    const request = {
      raw: { id: 'req-1', method: 'GET', url: '/api/x' },
      method: 'GET',
      url: '/api/x',
      routeOptions: { url: '/api/x' },
    }
    service.recordAccess('fastify', request, { statusCode: 200 })

    expect(logger.info).toHaveBeenCalledTimes(1)
  })

  it('contributor 不能覆盖保留字段，可以覆盖 subjectUrn', () => {
    const logger = createLogger()
    const registry = createRegistry({
      reqId: 'hacked',
      result: 'failed',
      statusCode: 500,
      subjectUrn: 'urn:test:principal:1',
    })
    const service = new HttpAccessLogService(
      logger as never,
      new HttpRequestContextService(),
      registry as never,
      { httpAdapter: undefined } as unknown as HttpAdapterHost,
    )
    const request = {
      raw: { id: 'req-1', method: 'GET', url: '/api/x' },
      method: 'GET',
      url: '/api/x',
      routeOptions: { url: '/api/x' },
    }
    service.recordAccess('fastify', request, { statusCode: 200 })

    expect(logger.info.mock.calls[0]?.[0]).toEqual(expect.objectContaining({
      reqId: 'req-1',
      result: 'succeeded',
      statusCode: 200,
      subjectUrn: 'urn:test:principal:1',
    }))
  })
})
