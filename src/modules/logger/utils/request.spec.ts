import { describe, expect, it } from '@jest/globals'
import {
  readHeader,
  readUserAgent,
  resolveRequestId,
  serializeRequestUrl,
  stripUrlQuery,
} from './request'

describe('logger request utils', () => {
  it('stripUrlQuery 去掉 query 与 fragment', () => {
    expect(stripUrlQuery('/api/v1/authn/token?code=secret#hash')).toBe('/api/v1/authn/token')
    expect(stripUrlQuery('/api/v1/authn/token')).toBe('/api/v1/authn/token')
    expect(stripUrlQuery(undefined)).toBeUndefined()
  })

  it('serializeRequestUrl 通过 IncomingMessage 的 url 生成无 query 地址', () => {
    expect(serializeRequestUrl({ url: '/oauth2/authorize?code_challenge=abc' } as never))
      .toBe('/oauth2/authorize')
  })

  it('readHeader 取数组首项', () => {
    expect(readHeader({ 'x-request-id': ['a', 'b'] }, 'x-request-id')).toBe('a')
    expect(readHeader({}, 'x-request-id')).toBeUndefined()
  })

  it('resolveRequestId 优先已有 id，其次请求头，最后生成 UUID', () => {
    expect(resolveRequestId({ id: 'existing', headers: { 'x-request-id': 'header' } })).toBe('existing')
    expect(resolveRequestId({ id: 42, headers: {} })).toBe('42')
    expect(resolveRequestId({ id: '', headers: { 'x-request-id': 'header' } })).toBe('header')
    expect(resolveRequestId({ headers: { 'x-request-id': 'header' } })).toBe('header')
    expect(resolveRequestId({ headers: {} })).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('readUserAgent 截断到 512 字符', () => {
    expect(readUserAgent({ 'user-agent': 'x'.repeat(600) })).toHaveLength(512)
    expect(readUserAgent({})).toBeNull()
  })
})
