/**
 * 判断错误是否为「对象不存在」类型
 *
 * 不同 S3 兼容服务与 AWS SDK 操作对对象不存在的错误形态并不一致：
 * 可能是 `NotFound` / `NoSuchKey`，也可能只体现在 `$metadata.httpStatusCode` 上。
 * 对象本来就不存在不算操作失败，例如重复删除、对象已被别的路径清掉。
 */
export function isObjectNotFoundError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false
  }

  if ('name' in error && (error.name === 'NotFound' || error.name === 'NoSuchKey')) {
    return true
  }

  if ('$metadata' in error) {
    const metadata = error.$metadata
    if (
      typeof metadata === 'object'
      && metadata !== null
      && 'httpStatusCode' in metadata
      && metadata.httpStatusCode === 404
    ) {
      return true
    }
  }

  return false
}
