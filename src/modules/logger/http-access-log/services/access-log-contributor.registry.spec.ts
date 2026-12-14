import { describe, expect, it } from '@jest/globals'
import { Injectable } from '@nestjs/common'
import { DiscoveryModule } from '@nestjs/core'
import { Test } from '@nestjs/testing'
import { AccessLogContributor } from '../decorators/access-log-contributor.decorator'
import type { AccessLogContext, AccessLogContributorInterface } from '../types/access-log.types'
import { AccessLogContributorRegistry } from './access-log-contributor.registry'

const baseContext: AccessLogContext = {
  request: {},
  reqId: 'req-1',
  clientIp: '1.2.3.4',
  userAgent: 'Agent/1.0',
  method: 'GET',
  path: '/api/v1/principals',
  statusCode: 200,
  responseTime: 3,
  result: 'succeeded',
}

@Injectable()
@AccessLogContributor()
class BetaContributor implements AccessLogContributorInterface {
  contribute(): Record<string, unknown> {
    return { subjectUrn: 'urn:test:principal:1', beta: true, shared: 'beta', result: 'overwrite-attempt' }
  }
}

@Injectable()
@AccessLogContributor()
class AlphaContributor implements AccessLogContributorInterface {
  contribute(): Record<string, unknown> {
    return { alpha: true, shared: 'alpha' }
  }
}

describe('AccessLogContributorRegistry', () => {
  it('通过 DiscoveryService 自动发现 contributor，按类名稳定合并并保护保留字段', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [DiscoveryModule],
      providers: [AccessLogContributorRegistry, BetaContributor, AlphaContributor],
    }).compile()
    await moduleRef.init()

    const registry = moduleRef.get(AccessLogContributorRegistry)
    const fields = registry.contribute(baseContext)

    expect(fields).toEqual({
      alpha: true,
      beta: true,
      shared: 'beta',
      subjectUrn: 'urn:test:principal:1',
    })
  })

  it('contributor 抛错时跳过它，不影响其他 contributor', async () => {
    @Injectable()
    class BrokenContributor implements AccessLogContributorInterface {
      contribute(): Record<string, unknown> {
        throw new Error('boom')
      }
    }
    AccessLogContributor()(BrokenContributor)

    const moduleRef = await Test.createTestingModule({
      imports: [DiscoveryModule],
      providers: [AccessLogContributorRegistry, BrokenContributor],
    }).compile()
    await moduleRef.init()

    const registry = moduleRef.get(AccessLogContributorRegistry)
    expect(registry.contribute(baseContext)).toEqual({})
  })

  it('contributor 返回抛错 getter 时跳过整个 contributor，不影响其他 contributor', async () => {
    @Injectable()
    @AccessLogContributor()
    class GetterContributor implements AccessLogContributorInterface {
      contribute(): Record<string, unknown> {
        return {
          get broken(): unknown {
            throw new Error('getter boom')
          },
          partialBeforeError: true,
        }
      }
    }

    @Injectable()
    @AccessLogContributor()
    class HealthyContributor implements AccessLogContributorInterface {
      contribute(): Record<string, unknown> {
        return { healthy: true }
      }
    }

    const moduleRef = await Test.createTestingModule({
      imports: [DiscoveryModule],
      providers: [AccessLogContributorRegistry, GetterContributor, HealthyContributor],
    }).compile()
    await moduleRef.init()

    const registry = moduleRef.get(AccessLogContributorRegistry)
    expect(registry.contribute(baseContext)).toEqual({ healthy: true })
  })

  it('忽略原型污染相关键', async () => {
    @Injectable()
    @AccessLogContributor()
    class ProtoContributor implements AccessLogContributorInterface {
      contribute(): Record<string, unknown> {
        const contribution: Record<string, unknown> = { ok: true }
        Object.defineProperty(contribution, '__proto__', {
          value: { polluted: true },
          enumerable: true,
          configurable: true,
          writable: true,
        })
        contribution['constructor'] = 'x'
        contribution['prototype'] = 'y'
        return contribution
      }
    }

    const moduleRef = await Test.createTestingModule({
      imports: [DiscoveryModule],
      providers: [AccessLogContributorRegistry, ProtoContributor],
    }).compile()
    await moduleRef.init()

    const registry = moduleRef.get(AccessLogContributorRegistry)
    expect(registry.contribute(baseContext)).toEqual({ ok: true })
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined()
  })
})
