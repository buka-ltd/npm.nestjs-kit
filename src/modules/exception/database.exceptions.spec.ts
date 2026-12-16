import { describe, expect, it } from '@jest/globals'
import { Base32, ErrorCategory, ErrorCode } from '@buka/error-codes'

import { DatabaseExceptions } from './database.exceptions.js'

function codeOf(error: { category: number; moduleId: number; sequenceId: number }): string {
  return new ErrorCode({
    category: error.category,
    systemId: '0002',
    moduleId: error.moduleId,
    sequenceId: error.sequenceId,
  }).toString()
}

describe('DatabaseExceptions', () => {
  const details = [
    new DatabaseExceptions.ConnectionExhausted(),
    new DatabaseExceptions.ConnectionFailed(),
    new DatabaseExceptions.ServerUnavailable(),
    new DatabaseExceptions.ResourceExhausted(),
    new DatabaseExceptions.AcquireTimeout(),
  ]

  it('0002 数据库错误码使用 SYSTEM、HTTP 503，seq 从 1 到 5', () => {
    expect(details.map((error) => error.moduleId)).toEqual(Array.from({ length: 5 }, () => Base32.decode('0002')))
    expect(details.map((error) => error.sequenceId)).toEqual([1, 2, 3, 4, 5])
    expect(details.every((error) => error.category === ErrorCategory.SYSTEM)).toBe(true)
    expect(details.every((error) => error.httpStatus === 503)).toBe(true)
    expect(details.map(codeOf)).toEqual([
      'S0-0002-0002-001',
      'S0-0002-0002-002',
      'S0-0002-0002-003',
      'S0-0002-0002-004',
      'S0-0002-0002-005',
    ])
  })
})
