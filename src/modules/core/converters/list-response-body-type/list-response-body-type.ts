/* eslint-disable @typescript-eslint/no-unsafe-return */
import { Type } from '@nestjs/common'
import { Class } from 'type-fest'
import { IListResponseBody, IListResponseBodyMeta } from './types/list-response-body'
import { Composite, List, serializeModel } from '~/modules/core/decorators'
import { CursorPagination, OffsetPagination, Slice } from '~/modules/core/models'
import { ApiExtraModels, getSchemaPath } from '@nestjs/swagger'


type IListResponseBodyClass<T extends object, MODE extends 'offset' | 'cursor'> = Class<IListResponseBody<T, MODE>> & {
  fromSlice(slice: Slice<T>): IListResponseBody<T, MODE>
}

type IListResponseBodyClassWithMeta<T extends object, MODE extends 'offset' | 'cursor', META extends object>
  = Class<IListResponseBody<T, MODE, META>> & {
    fromSlice(slice: Slice<T>, meta: Omit<META, 'pagination'>): IListResponseBody<T, MODE, META>
  }

/**
 * 生成列表响应体类型，将数据包裹在 `{ data: T[], meta: { pagination } }` 结构中。
 *
 * 支持 offset 和 cursor 两种分页模式，通过 `fromSlice()` 静态方法从分页切片创建响应。
 *
 * @param classRef - 列表项的模型类引用
 * @param mode - 分页模式：`'offset'` 或 `'cursor'`，不传则同时支持两种
 * @param metaClassRef - 可选的额外 meta 模型类引用；传入后 `fromSlice(slice, meta)` 的 meta 为必填
 * @returns 包含 `data` 和 `meta.pagination` 的列表响应体类
 *
 * @example
 * ```typescript
 * const UserListResponse = ListResponseBodyType(UserDTO, 'offset')
 *
 * class UserListResponseWithMeta extends ListResponseBodyType(UserDTO, 'offset', UserListMetaDTO) {}
 *
 * @Controller('users')
 * class UserController {
 *   @Get()
 *   async findAll(@PageQuery('offset') page): Promise<UserListResponse> {
 *     const slice = await this.userService.findAll(page)
 *     return UserListResponse.fromSlice(slice)
 *   }
 *
 *   @Get('with-meta')
 *   async findAllWithMeta(@PageQuery('offset') page): Promise<UserListResponseWithMeta> {
 *     const slice = await this.userService.findAll(page)
 *     return UserListResponseWithMeta.fromSlice(slice, { total: 1 })
 *   }
 * }
 * ```
 */
export function ListResponseBodyType<T extends object, MODE extends 'offset' | 'cursor' = 'offset' | 'cursor'>(
  classRef: Type<T>,
  mode?: MODE,
): IListResponseBodyClass<T, MODE>
export function ListResponseBodyType<
  T extends object,
  MODE extends 'offset' | 'cursor' = 'offset' | 'cursor',
  META extends object = {},
>(
  classRef: Type<T>,
  mode: MODE | undefined,
  metaClassRef: Type<META>,
): IListResponseBodyClassWithMeta<T, MODE, META>
export function ListResponseBodyType<
  T extends object,
  MODE extends 'offset' | 'cursor' = 'offset' | 'cursor',
  META extends object = {},
>(
  classRef: Type<T>,
  mode?: MODE,
  metaClassRef?: Type<META>,
): IListResponseBodyClass<T, MODE> | IListResponseBodyClassWithMeta<T, MODE, META> {
  class ResponseBodyMeta {
    pagination: unknown
  }

  class ListResponseBody {
    @List({ type: () => classRef })
    data!: T[]

    meta!: IListResponseBodyMeta<MODE, META>

    constructor(data: T[], meta: IListResponseBodyMeta<MODE, META>) {
      this.data = data
      this.meta = meta
    }

    static fromSlice(slice: Slice<T>, meta?: Omit<META, 'pagination'>): ListResponseBody {
      if (metaClassRef && meta === undefined) {
        throw new TypeError('meta is required when metaClassRef is provided')
      }

      const data = slice.data
      // 分页信息始终由 slice 提供；额外 meta 即使声明了 pagination 也会被覆盖
      const mergedMeta = {
        ...(meta ?? {}),
        pagination: slice.pagination,
      } as IListResponseBodyMeta<MODE, META>

      const res = new ListResponseBody(data, mergedMeta)
      return res
    }

    toJSON(): any {
      const data = this.data.map((item) => serializeModel(item, classRef))

      if (!metaClassRef) {
        return {
          data,
          meta: serializeModel(this.meta, ResponseBodyMeta),
        }
      }

      const { pagination, ...extraMeta } = this.meta

      return {
        data,
        meta: {
          ...serializeModel(extraMeta, metaClassRef),
          pagination,
        },
      }
    }
  }

  ApiExtraModels(CursorPagination, OffsetPagination)(ListResponseBody)
  if (metaClassRef) {
    ApiExtraModels(metaClassRef)(ListResponseBody)
  }

  const paginationSchema = mode === 'cursor'
    ? { $ref: getSchemaPath(CursorPagination) }
    : mode === 'offset'
      ? { $ref: getSchemaPath(OffsetPagination) }
      : { oneOf: [{ $ref: getSchemaPath(OffsetPagination) }, { $ref: getSchemaPath(CursorPagination) }] }

  const paginationMetaSchema = {
    type: 'object' as const,
    properties: { pagination: paginationSchema },
    additionalProperties: true,
    required: ['pagination'],
  }

  Composite({
    type: () => Object,
    schema: metaClassRef
      ? {
        allOf: [
          paginationMetaSchema,
          { $ref: getSchemaPath(metaClassRef) },
        ],
      }
      : paginationMetaSchema,
  })(ListResponseBody.prototype, 'meta')

  return ListResponseBody as unknown as IListResponseBodyClass<T, MODE> | IListResponseBodyClassWithMeta<T, MODE, META>
}
