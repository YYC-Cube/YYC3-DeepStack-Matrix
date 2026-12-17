/**
 * @file: api.test.ts
 * @description: P5 冒烟 — src/lib/api.ts 销售端 API 层: 登录态存取/JWT 本人 id/稳定伪 code/
 *               信封解包(OK/NEED_BIND/业务错误/HTTP 错误/网络异常)/鉴权头与幂等键/errText 翻译
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-17
 * @status: active
 * @tags: [api],[taro],[smoke],[unit]
 *
 * 环境说明:node 环境无 localStorage → 存储适配 rawGet/rawSet 走 Taro Storage 桩分支;
 * H5 的 localStorage 直连分支(绕开 Taro H5 封装时序差异)在 node 态不可达,登记为
 * 本轮不可测面,后续 jsdom 环境冒烟补齐。Taro.request 桩由 src/__tests__/setup.ts 提供。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import Taro from '@tarojs/taro'
import { LeisureError } from '@yyc3/leisure-core'
import {
  apiBase,
  checkin,
  clearAuth,
  errText,
  getStableCode,
  loadAuth,
  myId,
  myTxns,
  placeSelfOrder,
  saveAuth,
  wxLogin,
} from '../lib/api'

const store = (globalThis as unknown as { __mpTaroStorage: Map<string, string> }).__mpTaroStorage
const mockRequest = vi.mocked(Taro.request)

/** 取首个 Taro.request 调用参数(Taro 类型 header 可选,运行时由 api 层必传;拟收窄) */
const firstReq = (): Taro.request.Option & { header: Record<string, string> } => {
  expect(mockRequest).toHaveBeenCalled()
  return mockRequest.mock.calls[0][0] as Taro.request.Option & { header: Record<string, string> }
}

/** Taro.request 信封成功体 */
const okRes = (data: unknown, statusCode = 200) => ({ statusCode, data: { code: 0, data } })

/** 构造 JWT(base64url header.payload.signature),payload.sub 可控 */
const fakeJwt = (sub: number | unknown): string => {
  const b64 = (o: unknown): string => Buffer.from(JSON.stringify(o)).toString('base64url')
  return `${b64({ alg: 'none' })}.${b64({ sub })}.sig`
}

beforeEach(() => {
  store.clear()
  mockRequest.mockClear()
})

describe('登录态存取(Taro Storage 持久化)', () => {
  it('空存储 → loadAuth null', () => {
    expect(loadAuth()).toBeNull()
  })

  it('saveAuth → loadAuth 往返一致', () => {
    saveAuth({ token: 'tk-1', name: '销售经理', storeId: 2 })
    expect(loadAuth()).toEqual({ token: 'tk-1', name: '销售经理', storeId: 2 })
  })

  it('损坏 JSON → null;token 空串/缺失 → null(登录态不可用即视为未登录)', () => {
    Taro.setStorageSync('leisure-mp-auth', '{broken')
    expect(loadAuth()).toBeNull()
    Taro.setStorageSync('leisure-mp-auth', JSON.stringify({ token: '', name: 'x', storeId: 1 }))
    expect(loadAuth()).toBeNull()
    Taro.setStorageSync('leisure-mp-auth', JSON.stringify({ name: 'x', storeId: 1 }))
    expect(loadAuth()).toBeNull()
  })

  it('clearAuth 清空登录态', () => {
    saveAuth({ token: 'tk-2', name: 'n', storeId: 1 })
    clearAuth()
    expect(loadAuth()).toBeNull()
  })

  it('myId:解码 JWT payload.sub;未登录/垃圾 token/sub 缺失 → null', () => {
    expect(myId()).toBeNull()
    saveAuth({ token: fakeJwt(42), name: 'n', storeId: 1 })
    expect(myId()).toBe(42)
    saveAuth({ token: fakeJwt('not-a-number'), name: 'n', storeId: 1 })
    expect(myId()).toBeNull()
    saveAuth({ token: 'garbage.not.base64', name: 'n', storeId: 1 })
    expect(myId()).toBeNull()
  })
})

describe('getStableCode(dev 骨架:持久化稳定伪 code)', () => {
  it('首取生成 mp-<ts>-<n> 并落盘;再取返回同值(无随机数,时间戳+计数器)', () => {
    const c1 = getStableCode()
    expect(c1.startsWith('mp-')).toBe(true)
    expect(getStableCode()).toBe(c1)
    expect(Taro.getStorageSync('leisure-mp-dev-code')).toBe(c1)
  })
})

describe('wxLogin(B1 登录信封解包)', () => {
  it('OK 路径:解包 token;URL/method/data/header 契约', async () => {
    mockRequest.mockResolvedValueOnce(okRes({ status: 'OK', token: 'jwt-a', name: '小张' }) as never)
    const r = await wxLogin('mp-code-1')
    expect(r).toEqual({ status: 'OK', token: 'jwt-a', name: '小张' })
    const arg = firstReq()
    expect(arg.url).toBe('http://127.0.0.1:3001/api/v1/auth/wx/login')
    expect(arg.method).toBe('POST')
    expect(arg.data).toEqual({ code: 'mp-code-1' })
    expect(arg.timeout).toBe(10_000)
    expect(arg.header['Content-Type']).toBe('application/json')
  })

  it('NEED_BIND 路径:透传 bindToken(未绑定走绑定页)', async () => {
    mockRequest.mockResolvedValueOnce(okRes({ status: 'NEED_BIND', bindToken: 'bt-9' }) as never)
    const r = await wxLogin('mp-code-2')
    expect(r).toEqual({ status: 'NEED_BIND', bindToken: 'bt-9' })
  })

  it('业务错误(code≠0)→ 抛 LeisureError(code,msg)', async () => {
    mockRequest.mockResolvedValueOnce({ statusCode: 200, data: { code: 40902, msg: '微信已在他店绑定' } } as never)
    await expect(wxLogin('mp-code-3')).rejects.toMatchObject({
      name: 'LeisureError',
      code: 40902,
      message: '微信已在他店绑定',
    })
  })

  it('网络异常(request reject)→ 统一翻译为 LeisureError(-1,静态文案)', async () => {
    mockRequest.mockRejectedValueOnce(new Error('request:fail') as never)
    await expect(wxLogin('mp-code-4')).rejects.toMatchObject({
      name: 'LeisureError',
      code: -1,
      message: '网络异常,请检查网络后重试',
    })
  })

  it('HTTP 错误(data null)→ LeisureError(statusCode, HTTP <code>)', async () => {
    mockRequest.mockResolvedValueOnce({ statusCode: 500, data: null } as never)
    await expect(wxLogin('mp-code-5')).rejects.toMatchObject({
      name: 'LeisureError',
      code: 500,
      message: 'HTTP 500',
    })
  })
})

describe('鉴权头与端点契约', () => {
  it('checkin:已登录自动附 Bearer token;URL 全字面量', async () => {
    saveAuth({ token: 'jwt-b', name: 'n', storeId: 1 })
    mockRequest.mockResolvedValueOnce(okRes({ reportId: 1, businessDate: '2026-12-17' }) as never)
    await checkin({ reportType: 'CHECKIN' })
    const arg = firstReq()
    expect(arg.url).toBe('http://127.0.0.1:3001/api/v1/attendance/checkin')
    expect(arg.method).toBe('POST')
    expect(arg.header.Authorization).toBe('Bearer jwt-b')
  })

  it('未登录时无 Authorization 头(authHeaders 按 loadAuth 判空)', async () => {
    mockRequest.mockResolvedValueOnce(okRes({ reportId: 1, businessDate: '2026-12-17' }) as never)
    await checkin({ reportType: 'CHECKIN' })
    expect(firstReq().header.Authorization).toBeUndefined()
  })

  it('myTxns:营业日区间 query 编码拼接', async () => {
    mockRequest.mockResolvedValueOnce(okRes({ balance: 0, rows: [] }) as never)
    await myTxns({ businessDateFrom: '2026-12-17', businessDateTo: '2026-12-18' })
    const arg = firstReq()
    expect(arg.url).toBe('http://127.0.0.1:3001/api/v1/stage-fee/my?businessDateFrom=2026-12-17&businessDateTo=2026-12-18')
    expect(arg.method).toBe('GET')
  })

  it('placeSelfOrder:自点单幂等键头(mp-<ts>-<n> 非加密用途)', async () => {
    saveAuth({ token: 'jwt-c', name: 'n', storeId: 1 })
    mockRequest.mockResolvedValueOnce(okRes({ orderId: 1, totalAmount: 100 }) as never)
    await placeSelfOrder({ sessionId: 7, items: [{ goodsId: 3, qty: 2 }] })
    const arg = firstReq()
    expect(arg.url).toBe('http://127.0.0.1:3001/api/v1/self-orders')
    expect(arg.header['Idempotency-Key']).toMatch(/^mp-\d+-\d+$/)
    expect(arg.timeout).toBe(15_000)
  })
})

describe('errText(错误文案统一翻译)', () => {
  it('40001:清登录态并给静态过期文案', () => {
    saveAuth({ token: 'jwt-d', name: 'n', storeId: 1 })
    expect(errText(new LeisureError(40001, '未认证'))).toBe('登录已过期,请重新进入')
    expect(loadAuth()).toBeNull()
  })

  it('其余 LeisureError 透出后端中文文案', () => {
    expect(errText(new LeisureError(40905, '未到门店签退时限'))).toBe('未到门店签退时限')
  })

  it('非 LeisureError(编程错误等)→ 兜底文案', () => {
    expect(errText(new TypeError('boom'))).toBe('操作失败,请重试')
  })
})

describe('apiBase(WS 等非 HTTP 场景复用)', () => {
  it('返回编译期内联基址(与 defineConstants 缺省一致)', () => {
    expect(apiBase()).toBe('http://127.0.0.1:3001/api/v1')
  })
})
