import { describe, expect, it, jest } from '@jest/globals'
import { HttpAdapterHost } from '@nestjs/core'
import { HttpAccessLogMiddleware } from './http-access-log.middleware'
import { HttpRequestContextService } from './http-request-context.service'

describe('HttpAccessLogMiddleware', () => {
  it('Express 适配器下建立请求上下文并在 finish 时记录访问日志', () => {
    const service = {
      startRequest: jest.fn(),
      recordAccess: jest.fn(),
    }
    const context = new HttpRequestContextService()
    const adapterHost = {
      httpAdapter: { getType: () => 'express' },
    } as unknown as HttpAdapterHost
    const middleware = new HttpAccessLogMiddleware(adapterHost, service as never, context)

    let finishListener: (() => void) | undefined
    const request: {
      id?: string
      headers: { 'user-agent': string }
      ip: string
      method: string
      originalUrl: string
    } = {
      headers: { 'user-agent': 'Agent/1.0' },
      ip: '203.0.113.20',
      method: 'GET',
      originalUrl: '/api/x?token=secret',
    }
    const response = {
      statusCode: 200,
      once: (_event: string, listener: () => void) => {
        finishListener = listener
      },
    }
    let contextInNext: unknown
    let nextCalled = false
    middleware.use(request, response, () => {
      nextCalled = true
      contextInNext = context.get()
    })

    expect(nextCalled).toBe(true)
    expect(contextInNext).toEqual(expect.objectContaining({ clientIp: '203.0.113.20', userAgent: 'Agent/1.0' }))
    expect(request.id).toBeTruthy()
    finishListener?.()
    expect(service.startRequest).toHaveBeenCalledWith(request, expect.objectContaining({
      reqId: request.id,
      clientIp: '203.0.113.20',
      userAgent: 'Agent/1.0',
    }))
    expect(service.recordAccess).toHaveBeenCalledWith('express', request, response)
  })

  it('Fastify 适配器下直接放行，不重复记录', () => {
    const service = { startRequest: jest.fn(), recordAccess: jest.fn() }
    const context = new HttpRequestContextService()
    const adapterHost = {
      httpAdapter: { getType: () => 'fastify' },
    } as unknown as HttpAdapterHost
    const middleware = new HttpAccessLogMiddleware(adapterHost, service as never, context)
    const next = jest.fn()

    middleware.use({}, { once: jest.fn() }, next)

    expect(next).toHaveBeenCalledTimes(1)
    expect(service.startRequest).not.toHaveBeenCalled()
    expect(service.recordAccess).not.toHaveBeenCalled()
  })

  it('下游 next 同步抛错时只调用一次 next 并向上抛出', () => {
    const service = { startRequest: jest.fn(), recordAccess: jest.fn() }
    const context = new HttpRequestContextService()
    const adapterHost = {
      httpAdapter: { getType: () => 'express' },
    } as unknown as HttpAdapterHost
    const middleware = new HttpAccessLogMiddleware(adapterHost, service as never, context)
    const request = { headers: {}, ip: '203.0.113.20', method: 'GET', originalUrl: '/api/x' }
    const response = { statusCode: 200, once: jest.fn() }
    const downstreamError = new Error('downstream failed')
    let nextCalls = 0

    expect(() => middleware.use(request, response, () => {
      nextCalls += 1
      throw downstreamError
    })).toThrow(downstreamError)
    expect(nextCalls).toBe(1)
  })

  it('请求初始化抛错时仍只调用一次 next，且不建立上下文', () => {
    const service = {
      startRequest: jest.fn(() => {
        throw new Error('setup failed')
      }),
      recordAccess: jest.fn(),
    }
    const context = new HttpRequestContextService()
    const adapterHost = {
      httpAdapter: { getType: () => 'express' },
    } as unknown as HttpAdapterHost
    const middleware = new HttpAccessLogMiddleware(adapterHost, service as never, context)
    const request = { headers: {}, ip: '203.0.113.20', method: 'GET', originalUrl: '/api/x' }
    const response = { statusCode: 200, once: jest.fn() }
    let nextCalls = 0
    let contextInsideNext: unknown

    middleware.use(request, response, () => {
      nextCalls += 1
      contextInsideNext = context.get()
    })

    expect(nextCalls).toBe(1)
    expect(contextInsideNext).toBeUndefined()
    expect(response.once).not.toHaveBeenCalled()
  })

  it('finish 监听注册抛错时仍放行请求', () => {
    const service = { startRequest: jest.fn(), recordAccess: jest.fn() }
    const context = new HttpRequestContextService()
    const adapterHost = {
      httpAdapter: { getType: () => 'express' },
    } as unknown as HttpAdapterHost
    const middleware = new HttpAccessLogMiddleware(adapterHost, service as never, context)
    const request = { headers: {}, ip: '203.0.113.20', method: 'GET', originalUrl: '/api/x' }
    const response = {
      statusCode: 200,
      once: () => {
        throw new Error('listener failed')
      },
    }
    let nextCalls = 0

    middleware.use(request, response, () => {
      nextCalls += 1
    })

    expect(nextCalls).toBe(1)
  })
})
