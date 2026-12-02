import { describe, expect, it } from '@jest/globals'
import { Urn } from './urn'


describe('Urn', () => {
  describe('resource 段', () => {
    it('允许第一段字母开头、后续段数字开头', () => {
      expect(Urn.of('galaxy', 'principal:550e8400').toString())
        .toBe('urn:buka:galaxy:principal:550e8400')
      expect(Urn.of('galaxy', ['principal', '550e8400']).toString())
        .toBe('urn:buka:galaxy:principal:550e8400')
      const derived = Urn.of('galaxy').withResource('principal', '550e8400')
      expect(derived.toString()).toBe('urn:buka:galaxy:principal:550e8400')
      expect(Urn.parse('urn:buka:galaxy:principal:550e8400').toString())
        .toBe('urn:buka:galaxy:principal:550e8400')
    })

    it('拒绝第一段数字开头', () => {
      expect(() => Urn.of('galaxy', '550e8400')).toThrow('Invalid resource segment')
      expect(() => Urn.of('galaxy', ['550e8400', 'principal'])).toThrow('Invalid resource segment')
      expect(() => Urn.of('galaxy').withResource('550e8400')).toThrow('Invalid resource segment')
      expect(() => Urn.parse('urn:buka:galaxy:550e8400')).toThrow('Invalid resource segment')
    })

    it('允许通配符出现在 resource 段', () => {
      expect(Urn.parse('urn:buka:galaxy:*').toString()).toBe('urn:buka:galaxy:*')
      expect(Urn.parse('urn:buka:galaxy:*:550e8400').toString()).toBe('urn:buka:galaxy:*:550e8400')
      expect(Urn.parse('urn:buka:galaxy:**').toString()).toBe('urn:buka:galaxy:**')
    })
  })

  describe('domain', () => {
    it('仍要求字母开头', () => {
      expect(() => Urn.of('550e8400')).toThrow('Invalid domain')
      expect(() => Urn.parse('urn:buka:550e8400')).toThrow('Invalid domain')
    })
  })
})
