export interface IResponseBody<DATA, META extends object = { [key: string]: any }> {
  data: DATA

  meta?: META
}
