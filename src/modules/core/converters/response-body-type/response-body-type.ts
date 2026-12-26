import { Class } from 'type-fest'
import { IResponseBody } from './types/index.js'
import { Composite, serializeModel } from '~/modules/core/decorators/index.js'


type IResponseBodyClass<T extends object> = Class<IResponseBody<T>> & {
  from(data: T): IResponseBody<T>
}

type IResponseBodyWithMeta<T extends object, META extends object> = IResponseBody<T, META> & {
  meta: META
}

type IResponseBodyClassWithMeta<T extends object, META extends object> = Class<IResponseBodyWithMeta<T, META>> & {
  from(data: T, meta: META): IResponseBodyWithMeta<T, META>
}


/**
 * 生成标准响应体类型，将数据包裹在 `{ data: T }` 结构中。
 *
 * 返回的类包含 `from()` 静态方法和 `toJSON()` 序列化支持。
 *
 * @param classRef - 响应数据的模型类引用
 * @param metaClassRef - 可选的响应 meta 模型类引用；传入后 `from(data, meta)` 的 meta 为必填
 * @returns 包含 `data` 属性（以及自定义 meta）的响应体类
 *
 * @example
 * ```typescript
 * const UserResponse = ResponseBodyType(UserDTO)
 *
 * class UserResponseWithMeta extends ResponseBodyType(UserDTO, UserMetaDTO) {}
 *
 * @Controller('users')
 * class UserController {
 *   @Get(':id')
 *   async findOne(@Param('id') id: string): Promise<UserResponse> {
 *     const user = await this.userService.findOne(id)
 *     return UserResponse.from(user)
 *   }
 *
 *   @Get(':id/with-meta')
 *   async findOneWithMeta(@Param('id') id: string): Promise<UserResponseWithMeta> {
 *     const user = await this.userService.findOne(id)
 *     return UserResponseWithMeta.from(user, { total: 1 })
 *   }
 * }
 * ```
 */
export function ResponseBodyType<T extends object>(classRef: Class<T>): IResponseBodyClass<T>
export function ResponseBodyType<T extends object, META extends object>(
  classRef: Class<T>,
  metaClassRef: Class<META>,
): IResponseBodyClassWithMeta<T, META>
export function ResponseBodyType<T extends object, META extends object>(
  classRef: Class<T>,
  metaClassRef?: Class<META>,
): IResponseBodyClass<T> | IResponseBodyClassWithMeta<T, META> {
  class ResponseBodyClass {
    meta?: META

    constructor(public data: T, meta?: META) {
      if (metaClassRef && meta === undefined) {
        throw new TypeError('meta is required when metaClassRef is provided')
      }

      this.meta = meta
    }

    static from(data: T, meta?: META): ResponseBodyClass {
      return new ResponseBodyClass(data, meta)
    }

    toJSON(): any {
      const result: Record<string, any> = { data: serializeModel(this.data, classRef) }

      // 只有声明了 meta 模型类时才输出 meta，未声明时保持原有 `{ data }` 响应结构
      if (metaClassRef) {
        result.meta = serializeModel(this.meta, metaClassRef)
      }

      return result
    }
  }

  Composite({
    type: () => classRef,
    schema: {
      type: () => classRef,
    },
  })(ResponseBodyClass.prototype, 'data')

  if (metaClassRef) {
    Composite({
      type: () => metaClassRef,
    })(ResponseBodyClass.prototype, 'meta')
  }

  return ResponseBodyClass
}
