import { HttpStatus } from '@nestjs/common'

import { ModuleExceptions } from './decorators/exception-module.decorator.js'
import { SystemException } from './pending-exception.factory.js'

/**
 * 数据库可用性错误定义（moduleId: 0002）
 *
 * 这些是跨应用共享的数据库错误明细。面向用户的服务应通过
 * ErrorCodeExceptionFilter 的默认行为（databaseErrorResponse: generic）
 * 把它们统一返回为通用的 0000-503；需要区分数据库故障时配置 specific 保留具体错误码。
 * 无论是否收敛，原始驱动异常都只进入服务端日志，不进入 HTTP 响应。
 */
@ModuleExceptions({ moduleId: '0002' })
export class DatabaseExceptions {
  /** 数据库连接槽耗尽（PostgreSQL 53300） */
  static readonly ConnectionExhausted = SystemException({
    sequenceId: 1,
    message: '数据库连接已耗尽',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
    description: '数据库连接槽耗尽，无法建立新连接',
  })

  /** 无法连接数据库，或传输中的连接中断 */
  static readonly ConnectionFailed = SystemException({
    sequenceId: 2,
    message: '数据库连接失败',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
    description: '数据库连接失败或在传输中断开',
  })

  /** 数据库服务正在关闭或暂时无法接受连接 */
  static readonly ServerUnavailable = SystemException({
    sequenceId: 3,
    message: '数据库服务暂时不可用',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
    description: '数据库服务管理员关闭、崩溃关闭或暂时不能连接',
  })

  /** 数据库磁盘、内存等资源不足 */
  static readonly ResourceExhausted = SystemException({
    sequenceId: 4,
    message: '数据库资源不足',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
    description: '数据库资源不足，无法完成当前操作',
  })

  /** 连接池在限定时间内没有取得可用连接 */
  static readonly AcquireTimeout = SystemException({
    sequenceId: 5,
    message: '获取数据库连接超时',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
    description: '连接池在限定时间内没有取得可用连接',
  })
}
