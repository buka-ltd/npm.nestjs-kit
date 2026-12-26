import { CursorPagination, OffsetPagination } from '~/modules/core/models'
import { IResponseBody } from '../../response-body-type'


export type IListResponseBodyMeta<
  MODE extends 'offset' | 'cursor' = 'offset' | 'cursor',
  META extends object = { [key: string]: any },
> = {
  pagination: MODE extends 'cursor'
    ? CursorPagination
    : MODE extends 'offset'
      ? OffsetPagination
      : CursorPagination | OffsetPagination
} & Omit<META, 'pagination'>

export type IListResponseBody<
  DATA,
  MODE extends 'offset' | 'cursor' = 'offset' | 'cursor',
  META extends object = { [key: string]: any },
> = IResponseBody<DATA[], IListResponseBodyMeta<MODE, META>> & {
  meta: IListResponseBodyMeta<MODE, META>
}
