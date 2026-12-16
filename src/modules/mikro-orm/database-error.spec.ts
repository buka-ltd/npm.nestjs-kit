import { describe, expect, it } from '@jest/globals'

import {
  classifyDatabaseUnavailableError,
  DatabaseUnavailableReason,
  isDatabaseUnavailableError,
} from './database-error.js'

function ormError(name: string, code?: string, message = '数据库查询失败'): Error {
  const error = new Error(message)
  error.name = name
  if (code !== undefined) Object.assign(error, { code })
  return error
}

describe('isDatabaseUnavailableError', () => {
  it.each([
    '53000',
    '53100',
    '53200',
    '53300',
    '53400',
    '57P01',
    '57P02',
    '57P03',
    '08000',
    '08006',
    '08P01',
    'ECONNREFUSED',
    'ETIMEDOUT',
  ])('识别 MikroORM 包装的暂时性数据库错误 %s', (code) => {
    expect(isDatabaseUnavailableError(ormError('DriverException', code))).toBe(true)
  })

  it('连接异常类本身即表示数据库不可用', () => {
    expect(isDatabaseUnavailableError(ormError('ConnectionException'))).toBe(true)
  })

  it('识别被 ORM 包装后的 pg-pool 获取连接超时', () => {
    expect(isDatabaseUnavailableError(
      ormError('DriverException', undefined, 'timeout exceeded when trying to connect'),
    )).toBe(true)
  })

  it('沿 cause 识别被其它错误包装的数据库不可用异常', () => {
    const wrapper = new Error('外层包装')
    Object.assign(wrapper, {
      cause: ormError('DriverException', '53300'),
    })

    expect(isDatabaseUnavailableError(wrapper)).toBe(true)
  })

  it.each([
    ['UniqueConstraintViolationException', '23505'],
    ['ForeignKeyConstraintViolationException', '23503'],
    ['NotNullConstraintViolationException', '23502'],
    ['SyntaxErrorException', '42601'],
    ['TableNotFoundException', '42P01'],
    ['DeadlockException', '40001'],
    ['DeadlockException', '40P01'],
  ])('不把约束、SQL 或事务冲突 %s/%s 误判为数据库不可用', (name, code) => {
    expect(isDatabaseUnavailableError(ormError(name, code))).toBe(false)
  })

  it('不把 ORM 包装层中的死锁、序列化失败或业务锁冲突归为数据库不可用', () => {
    expect(isDatabaseUnavailableError(ormError('DriverException', '40001'))).toBe(false)
    expect(isDatabaseUnavailableError(ormError('DriverException', '40P01'))).toBe(false)
    expect(isDatabaseUnavailableError(ormError('DriverException', '55P03'))).toBe(false)
  })

  it('不把非数据库来源的网络错误误判为数据库不可用', () => {
    expect(isDatabaseUnavailableError(ormError('Error', 'ECONNREFUSED'))).toBe(false)
    expect(isDatabaseUnavailableError(
      ormError('Error', undefined, 'timeout exceeded when trying to connect'),
    )).toBe(false)
  })

  it('不把普通异常、空值或循环 cause 当成数据库错误', () => {
    const cyclic = new Error('循环')
    Object.assign(cyclic, { cause: cyclic })

    expect(isDatabaseUnavailableError(new Error('普通错误'))).toBe(false)
    expect(isDatabaseUnavailableError(null)).toBe(false)
    expect(isDatabaseUnavailableError('error')).toBe(false)
    expect(isDatabaseUnavailableError(cyclic)).toBe(false)
  })
})

describe('classifyDatabaseUnavailableError', () => {
  it('把连接槽耗尽与其他资源不足区分开', () => {
    expect(classifyDatabaseUnavailableError(ormError('DriverException', '53300')))
      .toBe(DatabaseUnavailableReason.CONNECTION_EXHAUSTED)
    expect(classifyDatabaseUnavailableError(ormError('DriverException', '53100')))
      .toBe(DatabaseUnavailableReason.RESOURCE_EXHAUSTED)
  })

  it('区分数据库服务不可用与连接建立失败', () => {
    expect(classifyDatabaseUnavailableError(ormError('DriverException', '57P03')))
      .toBe(DatabaseUnavailableReason.SERVER_UNAVAILABLE)
    expect(classifyDatabaseUnavailableError(ormError('DriverException', '08006')))
      .toBe(DatabaseUnavailableReason.CONNECTION_FAILED)
    expect(classifyDatabaseUnavailableError(ormError('ConnectionException')))
      .toBe(DatabaseUnavailableReason.CONNECTION_FAILED)
  })

  it('识别连接池获取超时', () => {
    expect(classifyDatabaseUnavailableError(
      ormError('DriverException', undefined, 'timeout exceeded when trying to connect'),
    )).toBe(DatabaseUnavailableReason.ACQUIRE_TIMEOUT)
  })

  it('不把约束、事务冲突、未知异常归入任何细分原因', () => {
    expect(classifyDatabaseUnavailableError(ormError('UniqueConstraintViolationException', '23505'))).toBeUndefined()
    expect(classifyDatabaseUnavailableError(ormError('DeadlockException', '40001'))).toBeUndefined()
    expect(classifyDatabaseUnavailableError(new Error('未知代码缺陷'))).toBeUndefined()
  })
})
