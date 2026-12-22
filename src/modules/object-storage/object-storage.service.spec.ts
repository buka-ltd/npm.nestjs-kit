import { describe, expect, it, jest } from '@jest/globals'

import { ObjectStorageService } from './object-storage.service.js'


function createService(): {
  service: ObjectStorageService
  send: jest.Mock<(command: unknown) => Promise<unknown>>
} {
  const service = new ObjectStorageService({
    endpoint: 'https://s3.example.com',
    bucket: 'test-bucket',
    region: 'us-east-1',
    accessKeyId: 'ak',
    secretAccessKey: 'sk',
    prefix: 'uploads',
  })
  const send = jest.fn<(command: unknown) => Promise<unknown>>().mockResolvedValue(undefined)
  Reflect.set(service, 'client', { send })
  return { service, send }
}

describe('ObjectStorageService.removeIfExists', () => {
  it('删除成功返回 true', async () => {
    const { service, send } = createService()

    await expect(service.removeIfExists('a/b.webp')).resolves.toBe(true)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('对象本来就不存在时按成功处理，返回 false', async () => {
    const { service, send } = createService()
    send.mockRejectedValue({ name: 'NoSuchKey' })

    await expect(service.removeIfExists('a/b.webp')).resolves.toBe(false)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('识别 $metadata 为 404 的错误为对象不存在', async () => {
    const { service, send } = createService()
    send.mockRejectedValue({ $metadata: { httpStatusCode: 404 } })

    await expect(service.removeIfExists('a/b.webp')).resolves.toBe(false)
  })

  it('其它错误继续抛出', async () => {
    const { service, send } = createService()
    send.mockRejectedValue(new Error('OSS 挂了'))

    await expect(service.removeIfExists('a/b.webp')).rejects.toThrow('OSS 挂了')
  })

  it('传入 prefix 选项时删除的 Key 带配置前缀', async () => {
    const { service, send } = createService()

    await service.removeIfExists('a/b.webp', { prefix: true })

    const command = send.mock.calls[0][0] as { input: { Key: string } }
    expect(command.input.Key).toBe('uploads/a/b.webp')
  })
})

describe('ObjectStorageService.remove', () => {
  it('删除成功时 resolve', async () => {
    const { service, send } = createService()

    await expect(service.remove('a/b.webp')).resolves.toBeUndefined()
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('对象不存在时仍按原语义抛出错误', async () => {
    const { service, send } = createService()
    const error = { name: 'NoSuchKey' }
    send.mockRejectedValue(error)

    await expect(service.remove('a/b.webp')).rejects.toEqual(error)
  })
})

describe('ObjectStorageService.exists', () => {
  it('NotFound 与 $metadata 404 都视为不存在', async () => {
    const { service, send } = createService()
    send.mockRejectedValueOnce({ name: 'NotFound' })
    send.mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 } })

    await expect(service.exists('a/b.webp')).resolves.toBe(false)
    await expect(service.exists('a/b.webp')).resolves.toBe(false)
  })

  it('其它错误继续抛出', async () => {
    const { service, send } = createService()
    send.mockRejectedValue(new Error('OSS 挂了'))

    await expect(service.exists('a/b.webp')).rejects.toThrow('OSS 挂了')
  })
})
