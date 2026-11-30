import { describe, expect, it, jest } from '@jest/globals'
import { EnvelopeEncryptionV1Cipher } from './envelope-encryption-v1.cipher'
import { KmsProvider } from './kms.provider'

// 实体与 KMS provider 会引入 ESM-only 的 MikroORM / OpenBao 客户端；
// 本用例只验证 cipher 的 DEK 生命周期，用最小替身避免加载这些依赖。
jest.mock('./kms.provider', () => ({ KmsProvider: class KmsProvider {} }))
jest.mock('./entities/key-envelope.embeddable', () => ({ KeyEnvelope: class KeyEnvelope {} }))
jest.mock('./entities/encrypted-payload.embeddable', () => ({ EncryptedPayload: class EncryptedPayload {} }))


/**
 * 构造返回共享 DEK 的 cipher
 *
 * `decryptDek` 故意每次都返回同一个 Buffer 实例，模拟 KMS 缓存/并发去重
 * 把同一份 DEK 交给多个调用方的场景。
 */
function createCipher(sharedDek: Buffer): EnvelopeEncryptionV1Cipher {
  const kmsProvider: KmsProvider = Object.create(KmsProvider.prototype)

  kmsProvider.generateDek = jest.fn(async () => ({
    dek: Buffer.from(sharedDek),
    encryptedDek: Buffer.from('encrypted-dek'),
    kekVersion: 1,
  }))
  kmsProvider.decryptDek = jest.fn(async () => sharedDek)

  return new EnvelopeEncryptionV1Cipher(kmsProvider)
}

describe('EnvelopeEncryptionV1Cipher', () => {
  describe('decrypt', () => {
    it('并发解密共享同一个 DEK 时互不影响', async () => {
      const sharedDek = Buffer.alloc(32, 7)
      const cipher = createCipher(sharedDek)
      const [envelope, payload] = await cipher.encrypt({
        kekId: 'app.galaxy.kek.test',
        plaintext: Buffer.from('+8613800138000'),
      })

      const [first, second] = await Promise.all([
        cipher.decrypt({ envelope, payload }),
        cipher.decrypt({ envelope, payload }),
      ])

      expect(first.toString()).toBe('+8613800138000')
      expect(second.toString()).toBe('+8613800138000')
      // 共享 DEK 不能被调用方清零
      expect(sharedDek.equals(Buffer.alloc(sharedDek.length))).toBe(false)
    })

    it('解密失败时也不清零共享的 DEK', async () => {
      const sharedDek = Buffer.alloc(32, 7)
      const cipher = createCipher(sharedDek)
      const [envelope, payload] = await cipher.encrypt({
        kekId: 'app.galaxy.kek.test',
        plaintext: Buffer.from('secret'),
      })

      payload.ciphertext[0] ^= 0xff

      await expect(cipher.decrypt({ envelope, payload })).rejects.toThrow()
      expect(sharedDek.equals(Buffer.alloc(sharedDek.length))).toBe(false)
    })
  })
})
