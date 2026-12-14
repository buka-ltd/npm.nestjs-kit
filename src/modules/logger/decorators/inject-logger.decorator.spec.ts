import { describe, expect, it } from '@jest/globals'
import { SELF_DECLARED_DEPS_METADATA } from '@nestjs/common/constants'
import { getLoggerToken } from 'nestjs-pino'
import { InjectLogger } from './inject-logger.decorator'

class DemoService {
  constructor(@InjectLogger() public logger: unknown) {}
}

class CustomContextService {
  constructor(@InjectLogger('CustomContext') public logger: unknown) {}
}

function injectedToken(target: object, index: number): unknown {
  const metadata = Reflect.getMetadata(SELF_DECLARED_DEPS_METADATA, target) as Array<{ index: number; param: unknown }>
  return metadata.find((item) => item.index === index)?.param
}

describe('InjectLogger', () => {
  it('构造函数参数上默认使用类名作为日志上下文', () => {
    expect(injectedToken(DemoService, 0)).toBe(getLoggerToken('DemoService'))
  })

  it('显式传入的上下文优先', () => {
    expect(injectedToken(CustomContextService, 0)).toBe(getLoggerToken('CustomContext'))
  })
})
