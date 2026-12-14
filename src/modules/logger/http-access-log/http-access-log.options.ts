import type { HttpAccessLogModuleOptions } from './types/access-log.types'

/** HttpAccessLogModule.register 传入选项的注入令牌 */
export const HTTP_ACCESS_LOG_OPTIONS = Symbol('HTTP_ACCESS_LOG_OPTIONS')

export type { HttpAccessLogModuleOptions }
