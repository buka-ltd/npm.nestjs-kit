import { describe, expect, it, jest } from '@jest/globals'
import { generateSchema, getSchemaPath } from '@nestjs/swagger'
import { Composite, Model, Property } from '~/modules/core/decorators'
import { CursorPagination, OffsetPagination, Slice } from '~/modules/core/models'
import { ListResponseBodyType } from './list-response-body-type'


// @mikro-orm/core 为 ESM 包，jest 的 CJS 运行时无法直接加载；
// 本测试不涉及 MikroORM 实体，仅 mock 序列化模块引用的入口。
jest.mock('@mikro-orm/core', () => ({
  helper: () => undefined,
  Reference: { isReference: () => false },
  Utils: { primaryKeyToObject: () => ({}), isPlainObject: () => false },
}))

jest.mock('~/modules/core/pipes', () => ({}))


@Model()
class DemoItemDto {
  @Property({ schema: { type: 'string' } })
  name!: string
}

@Model()
class DemoListMetaNestedDto {
  @Property({ schema: { type: 'string' } })
  label!: string
}

class DemoListMetaDto {
  @Property({
    schema: {
      type: 'number',
      description: '未读消息总数',
    },
  })
  unreadMessageCount!: number

  @Composite({
    type: () => DemoListMetaNestedDto,
    optional: true,
  })
  nested?: DemoListMetaNestedDto
}

class DefaultListResponseDto extends ListResponseBodyType(DemoItemDto, 'offset') {}

class OffsetListResponseDto extends ListResponseBodyType(DemoItemDto, 'offset', DemoListMetaDto) {}

class CursorListResponseDto extends ListResponseBodyType(DemoItemDto, 'cursor', DemoListMetaDto) {}

class AnyModeListResponseDto extends ListResponseBodyType(DemoItemDto, undefined, DemoListMetaDto) {}

const slice = Slice.fromOffset(
  [{ name: 'demo' }],
  1,
  { limit: 10, offset: 0 },
)


describe('ListResponseBodyType', () => {
  it('未声明额外 meta 时保持原有响应结构与 schema', () => {
    const response = DefaultListResponseDto.fromSlice(slice)

    expect(response.meta).toEqual({ pagination: slice.pagination })
    expect(JSON.parse(JSON.stringify(response))).toEqual({
      data: [{ name: 'demo' }],
      meta: { pagination: slice.pagination },
    })

    const { schema } = generateSchema(DefaultListResponseDto)
    expect(schema.properties?.meta).toMatchObject({
      type: 'object',
      properties: {
        pagination: { $ref: getSchemaPath(OffsetPagination) },
      },
      additionalProperties: true,
      required: ['pagination'],
    })
  })

  it('声明额外 meta 后合并分页与额外字段并序列化响应', () => {
    const response = OffsetListResponseDto.fromSlice(slice, { unreadMessageCount: 3 })

    expect(response.meta).toEqual({
      unreadMessageCount: 3,
      pagination: slice.pagination,
    })
    expect(JSON.parse(JSON.stringify(response))).toEqual({
      data: [{ name: 'demo' }],
      meta: {
        unreadMessageCount: 3,
        pagination: slice.pagination,
      },
    })
  })

  it('额外 meta 按模型类递归序列化', () => {
    const response = OffsetListResponseDto.fromSlice(slice, {
      unreadMessageCount: 3,
      nested: { label: 'nested' },
    })

    expect(JSON.parse(JSON.stringify(response))).toEqual({
      data: [{ name: 'demo' }],
      meta: {
        unreadMessageCount: 3,
        nested: { label: 'nested' },
        pagination: slice.pagination,
      },
    })
  })

  it('额外 meta 不能覆盖 slice 的分页信息', () => {
    const response = OffsetListResponseDto.fromSlice(slice, {
      unreadMessageCount: 3,
      pagination: { total: 0, limit: 0, offset: 0 },
    } as never)

    expect(response.meta.pagination).toBe(slice.pagination)
  })

  it('声明额外 meta 后 fromSlice 的 meta 参数为必填且运行时校验', () => {
    // @ts-expect-error 缺少必填的 meta
    expect(() => OffsetListResponseDto.fromSlice(slice)).toThrow(TypeError)
  })

  it('声明额外 meta 后按分页模式生成 Swagger schema', () => {
    const offsetSchema = generateSchema(OffsetListResponseDto).schema
    const cursorSchema = generateSchema(CursorListResponseDto).schema
    const anyModeSchema = generateSchema(AnyModeListResponseDto).schema
    const metaClassRef = { $ref: getSchemaPath(DemoListMetaDto) }

    expect(offsetSchema.properties?.meta).toMatchObject({
      allOf: [
        {
          type: 'object',
          properties: {
            pagination: { $ref: getSchemaPath(OffsetPagination) },
          },
          additionalProperties: true,
          required: ['pagination'],
        },
        metaClassRef,
      ],
    })
    expect(cursorSchema.properties?.meta).toMatchObject({
      allOf: [
        {
          type: 'object',
          properties: {
            pagination: { $ref: getSchemaPath(CursorPagination) },
          },
        },
        metaClassRef,
      ],
    })
    expect(anyModeSchema.properties?.meta).toMatchObject({
      allOf: [
        {
          type: 'object',
          properties: {
            pagination: {
              oneOf: [
                { $ref: getSchemaPath(OffsetPagination) },
                { $ref: getSchemaPath(CursorPagination) },
              ],
            },
          },
        },
        metaClassRef,
      ],
    })
  })
})
