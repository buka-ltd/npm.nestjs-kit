import { describe, expect, it } from '@jest/globals'
import { Global, Module } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { getLoggerToken } from 'nestjs-pino'
import { HttpAccessLogModule } from './http-access-log.module'
import { HTTP_ACCESS_LOG_OPTIONS } from './http-access-log.options'
import { HttpRequestContextService } from './services/http-request-context.service'

const LOGGER_TOKEN = getLoggerToken('HttpAccessLogService')

@Global()
@Module({
  providers: [{ provide: LOGGER_TOKEN, useValue: { info: () => undefined } }],
  exports: [LOGGER_TOKEN],
})
class FakeLoggerModule {}

describe('HttpAccessLogModule', () => {
  it('register 注册 options 与核心 provider', async () => {
    const ignore = (): boolean => true
    const moduleRef = await Test.createTestingModule({
      imports: [FakeLoggerModule, HttpAccessLogModule.register({ ignore })],
    }).compile()

    await moduleRef.init()
    try {
      expect(moduleRef.get(HTTP_ACCESS_LOG_OPTIONS)).toEqual({ ignore })
      expect(moduleRef.get(HttpRequestContextService)).toBeInstanceOf(HttpRequestContextService)
    } finally {
      await moduleRef.close()
    }
  })
})
