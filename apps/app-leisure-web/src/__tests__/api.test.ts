/**
 * @file: api.test.ts
 * @description: P5 冒烟 — src/lib/api.ts 泛化请求与错误治理: 信封解析/HTTP 错误/网络异常/40001 登出/40302 改密/toast 分流/幂等键
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-17
 * @status: active
 * @tags: [api],[smoke],[unit]
 *
 * 不可测面登记: tryRefresh(静默续期)为模块私有且当前无任何调用方——
 * TODO(defect): 40001 分支直接登出,未按注释语义先走静默续期重试;login 也从未
 * 写入 refreshToken(见 auth.test.ts)→ 续期链路整体未接线。冒烟按真实行为断言。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LeisureError } from '@yyc3/leisure-core'
import { useAuthStore } from '@/stores/auth'
import { idemKey, req, toastError } from '@/lib/api'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

import { toast } from 'sonner'

const mockToastError = vi.mocked(toast.error)

/** fetch 桩:信封成功体 */
const jsonRes = (body: unknown, status = 200): Response =>
  ({ status, ok: status < 400, json: async () => body }) as unknown as Response

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn())
  localStorage.clear()
  useAuthStore.setState({ token: null, refreshToken: null, name: '', permCodes: [], mustChangePassword: false })
  window.location.hash = ''
  mockToastError.mockClear()
})

describe('req(泛化请求,经 FetchTransport 信封契约)', () => {
  it('成功路径:解包 code=0 的 data;携带 token 时自动附 Authorization', async () => {
    useAuthStore.setState({ token: 'jwt-abc' })
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(jsonRes({ code: 0, data: { ok: 1 } }))
    await expect(req('GET', '/ping')).resolves.toEqual({ ok: 1 })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/ping')
    const headers = init?.headers as Record<string, string>
    expect(headers.Authorization).toBe('Bearer jwt-abc')
    expect(headers['Content-Type']).toBe('application/json')
  })

  it('幂等键透传资金写接口头 Idempotency-Key', async () => {
    const fetchMock = vi.mocked(fetch)
    fetchMock.mockResolvedValueOnce(jsonRes({ code: 0, data: null }))
    await req('POST', '/wallet/recharge', { amount: '1' }, { idempotencyKey: 'web-key-1' })
    const headers = vi.mocked(fetch).mock.calls[0][1]?.headers as Record<string, string>
    expect(headers['Idempotency-Key']).toBe('web-key-1')
  })

  it('HTTP 错误(json 解析失败→信封 null)→ LeisureError(code=statusCode)', async () => {
    vi.mocked(fetch).mockResolvedValueOnce({
      status: 500,
      json: async () => {
        throw new Error('invalid json')
      },
    } as unknown as Response)
    await expect(req('GET', '/x')).rejects.toMatchObject({ name: 'LeisureError', code: 500, message: 'HTTP 500' })
  })

  it('网络异常(fetch reject)原样上抛(非信封错误不吞)', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await expect(req('GET', '/x')).rejects.toThrow(TypeError)
  })

  it('业务码 40001:抛 LeisureError 且守卫登出+跳登录页', async () => {
    useAuthStore.setState({ token: 'will-be-cleared', name: '店长' })
    vi.mocked(fetch).mockResolvedValueOnce(jsonRes({ code: 40001, msg: '未认证' }))
    await expect(req('GET', '/x')).rejects.toBeInstanceOf(LeisureError)
    expect(useAuthStore.getState().token).toBeNull()
    expect(useAuthStore.getState().name).toBe('')
    expect(window.location.hash).toBe('#/login')
  })

  it('业务码 40302(首登必改):置 mustChangePassword 并跳改密页', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(jsonRes({ code: 40302, msg: '请先修改密码' }))
    await expect(req('GET', '/x')).rejects.toBeInstanceOf(LeisureError)
    expect(useAuthStore.getState().mustChangePassword).toBe(true)
    expect(window.location.hash).toBe('#/change-password')
  })
})

describe('toastError(统一错误提示分流)', () => {
  it('40001/40302 交由守卫处理:返回 true,不弹纯错误 toast', async () => {
    expect(toastError(new LeisureError(40001, '未认证'))).toBe(true)
    expect(window.location.hash).toBe('#/login')
    expect(toastError(new LeisureError(40302, '请先修改密码'))).toBe(true)
    expect(window.location.hash).toBe('#/change-password')
    expect(mockToastError).not.toHaveBeenCalled()
  })

  it('其余业务错误:弹后端中文文案,返回 false', () => {
    expect(toastError(new LeisureError(40905, '未到签退时限'))).toBe(false)
    expect(mockToastError).toHaveBeenCalledWith('未到签退时限')
  })

  it('非 LeisureError:弹 fallback 文案', () => {
    expect(toastError(new TypeError('boom'))).toBe(false)
    expect(mockToastError).toHaveBeenCalledWith('操作失败')
    expect(toastError(new Error('x'), '保存失败')).toBe(false)
    expect(mockToastError).toHaveBeenLastCalledWith('保存失败')
  })
})

describe('idemKey(资金写幂等键单源)', () => {
  it('前缀 web-<seed>-<随机键>;同 seed 两次生成互不相同', () => {
    const k1 = idemKey('recharge')
    const k2 = idemKey('recharge')
    expect(k1.startsWith('web-recharge-')).toBe(true)
    expect(k2.startsWith('web-recharge-')).toBe(true)
    expect(k1).not.toBe(k2)
  })
})
