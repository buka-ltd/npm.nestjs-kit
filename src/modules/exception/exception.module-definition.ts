import { ConfigurableModuleBuilder } from '@nestjs/common'

/**
 * 已识别的数据库可用性错误对外返回哪种错误码
 *
 * - generic：返回通用 0000-503，不暴露数据库故障类型（默认）
 * - specific：返回 0002 数据库错误码，供需要区分故障类型的内部调用方使用
 */
export type DatabaseErrorResponseMode = 'generic' | 'specific'

export interface ExceptionModuleOptions {
  /**
   * 系统ID (0 - 1048575)
   * 全公司唯一，用于区分不同业务系统
   */
  systemId: number | string

  /**
   * 已识别的数据库可用性错误对外返回通用错误码还是数据库错误码
   *
   * 默认 generic：返回已经存在的通用 0000-503，不暴露数据库故障类型。
   * 需要区分数据库故障的内部调用方设为 specific：返回 0002 数据库错误码。
   * 两种模式都只把原始驱动异常写入服务端日志。
   */
  databaseErrorResponse?: DatabaseErrorResponseMode
}

export const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<ExceptionModuleOptions>()
  .build()
