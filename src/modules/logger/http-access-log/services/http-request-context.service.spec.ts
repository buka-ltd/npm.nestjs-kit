import { describe, expect, it } from '@jest/globals'
import { HttpRequestContextService } from './http-request-context.service'

describe('HttpRequestContextService', () => {
  it('run 内可读取上下文，外部返回 undefined 与全 null 字段', () => {
    const service = new HttpRequestContextService()
    expect(service.get()).toBeUndefined()
    expect(service.getRequestFields()).toEqual({ reqId: null, clientIp: null, userAgent: null })

    const result = service.run(
      { reqId: 'req-1', clientIp: '1.2.3.4', userAgent: 'Agent/1.0' },
      () => service.getRequestFields(),
    )
    expect(result).toEqual({ reqId: 'req-1', clientIp: '1.2.3.4', userAgent: 'Agent/1.0' })
    expect(service.get()).toBeUndefined()
  })
})
