import { describe, expect, it, jest } from '@jest/globals'
import { generateSchema, getSchemaPath } from '@nestjs/swagger'
import { Composite, Model, Property } from '~/modules/core/decorators'
import { ResponseBodyType } from './response-body-type'


// @mikro-orm/core 为 ESM 包，jest 的 CJS 运行时无法直接加载；
// 本测试不涉及 MikroORM 实体，仅 mock 序列化模块引用的入口。
jest.mock('@mikro-orm/core', () => ({
  helper: () => undefined,
  Reference: { isReference: () => false },
  Utils: { primaryKeyToObject: () => ({}), isPlainObject: () => false },
}))

jest.mock('~/modules/core/pipes', () => ({}))


@Model()
class DemoDataDto {
  @Property({ schema: { type: 'string' } })
  name!: string
}

@Model()
class DemoMetaNestedDto {
  @Property({ schema: { type: 'string' } })
  label!: string
}

class DemoMetaDto {
  @Property({
    schema: {
      type: 'number',
      description: '示例 meta',
    },
  })
  total!: number

  @Composite({
    type: () => DemoMetaNestedDto,
    optional: true,
  })
  nested?: DemoMetaNestedDto
}

class DemoResponseDto extends ResponseBodyType(DemoDataDto) {}

class DemoResponseWithMetaDto extends ResponseBodyType(DemoDataDto, DemoMetaDto) {}


describe('ResponseBodyType', () => {
  it('未声明 meta 时保持原有响应结构与 schema', () => {
    const response = DemoResponseDto.from({ name: 'demo' })

    expect(JSON.parse(JSON.stringify(response))).toEqual({ data: { name: 'demo' } })

    const { schema } = generateSchema(DemoResponseDto)
    expect(schema.properties?.data).toBeDefined()
    expect(schema.properties?.meta).toBeUndefined()
  })

  it('声明 meta 后构造并序列化响应', () => {
    const response = DemoResponseWithMetaDto.from(
      { name: 'demo' },
      { total: 2 },
    )

    expect(JSON.parse(JSON.stringify(response))).toEqual({
      data: { name: 'demo' },
      meta: { total: 2 },
    })
  })

  it('声明 meta 后按 meta 模型类递归序列化', () => {
    const response = DemoResponseWithMetaDto.from(
      { name: 'demo' },
      { total: 2, nested: { label: 'nested' } },
    )

    expect(JSON.parse(JSON.stringify(response))).toEqual({
      data: { name: 'demo' },
      meta: { total: 2, nested: { label: 'nested' } },
    })
  })

  it('声明 meta 后生成对应的 Swagger schema', () => {
    const { schema } = generateSchema(DemoResponseWithMetaDto)

    expect(schema.properties?.meta).toMatchObject({
      $ref: getSchemaPath(DemoMetaDto),
    })
  })

  it('声明 meta 后 from 的 meta 参数为必填且运行时校验', () => {
    // @ts-expect-error 缺少必填的 meta
    expect(() => DemoResponseWithMetaDto.from({ name: 'demo' })).toThrow(TypeError)
  })
})
