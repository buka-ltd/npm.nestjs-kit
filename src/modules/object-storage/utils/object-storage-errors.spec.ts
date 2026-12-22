import { describe, expect, it } from '@jest/globals'

import { isObjectNotFoundError } from './object-storage-errors.js'


function namedError(name: string): Error {
  const error = new Error(name)
  error.name = name
  return error
}

describe('isObjectNotFoundError', () => {
  it('识别 NotFound 与 NoSuchKey', () => {
    expect(isObjectNotFoundError(namedError('NotFound'))).toBe(true)
    expect(isObjectNotFoundError(namedError('NoSuchKey'))).toBe(true)
  })

  it('识别普通错误对象上的 name', () => {
    expect(isObjectNotFoundError({ name: 'NotFound' })).toBe(true)
    expect(isObjectNotFoundError({ name: 'NoSuchKey' })).toBe(true)
  })

  it('识别 $metadata.httpStatusCode 为 404 的错误', () => {
    expect(isObjectNotFoundError({ $metadata: { httpStatusCode: 404 } })).toBe(true)
  })

  it('其它错误不算对象不存在', () => {
    expect(isObjectNotFoundError(new Error('OSS 挂了'))).toBe(false)
    expect(isObjectNotFoundError({ name: 'AccessDenied' })).toBe(false)
    expect(isObjectNotFoundError({ name: 404 })).toBe(false)
    expect(isObjectNotFoundError({ $metadata: { httpStatusCode: 500 } })).toBe(false)
    expect(isObjectNotFoundError(null)).toBe(false)
    expect(isObjectNotFoundError(undefined)).toBe(false)
  })
})
