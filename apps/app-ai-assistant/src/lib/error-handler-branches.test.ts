/**
 * @file: error-handler-branches.test.ts
 * @description: error-handler 分支矩阵 — 17 类错误码 / DOMException 分类 / 严重级 switch / 全局监听 / 全文日志
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[error-handler],[branches]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  captureError,
  clearErrorLog,
  detectErrorCode,
  formatErrorForUser,
  getCategoryLabel,
  getErrorIcon,
  getErrorLog,
  getErrorStats,
  getFullErrorLog,
  installGlobalErrorListeners,
  trySafe,
  trySafeSync,
} from './error-handler'
import * as storage from './yyc3-storage'

vi.mock('./yyc3-storage', () => ({
  idbPut: vi.fn(() => Promise.resolve()),
  idbClear: vi.fn(() => Promise.resolve()),
  idbGetAll: vi.fn(() => Promise.resolve([])),
}))

beforeEach(() => {
  clearErrorLog()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('detectErrorCode 全错误码矩阵', () => {
  // detectErrorCode 的子分支挂在「显式 category」下（自动分类只到 RUNTIME/PARSE/STORAGE/AUTH/NETWORK 五类）
  const cases: Array<[string, 'NETWORK' | 'AUTH' | 'VALIDATION' | 'PARSE' | 'STORAGE' | 'RUNTIME', string]> = [
    ['请求 timeout 了', 'NETWORK', 'NETWORK_TIMEOUT'],
    ['连接超时', 'NETWORK', 'NETWORK_TIMEOUT'],
    ['device offline', 'NETWORK', 'NETWORK_OFFLINE'],
    ['网络不可用', 'NETWORK', 'NETWORK_OFFLINE'],
    ['fetch failed', 'NETWORK', 'NETWORK_OFFLINE'],
    ['CORS blocked', 'NETWORK', 'NETWORK_CORS'],
    ['跨域拒绝', 'NETWORK', 'NETWORK_CORS'],
    ['token expired', 'AUTH', 'AUTH_EXPIRED'],
    ['凭据过期', 'AUTH', 'AUTH_EXPIRED'],
    ['invalid credentials', 'AUTH', 'AUTH_INVALID'],
    ['参数无效', 'AUTH', 'AUTH_INVALID'],
    ['forbidden', 'AUTH', 'AUTH_FORBIDDEN'],
    ['禁止访问', 'AUTH', 'AUTH_FORBIDDEN'],
    ['HTTP 403', 'AUTH', 'AUTH_FORBIDDEN'],
    ['url malformed', 'VALIDATION', 'VALIDATION_INVALID_URL'],
    ['地址不合法', 'VALIDATION', 'VALIDATION_INVALID_URL'],
    ['number expected', 'VALIDATION', 'VALIDATION_INVALID_NUMBER'],
    ['必须为数字', 'VALIDATION', 'VALIDATION_INVALID_NUMBER'],
    ['required field', 'VALIDATION', 'VALIDATION_REQUIRED_FIELD'],
    ['该字段必填', 'VALIDATION', 'VALIDATION_REQUIRED_FIELD'],
    ['range exceeded', 'VALIDATION', 'VALIDATION_OUT_OF_RANGE'],
    ['超出范围', 'VALIDATION', 'VALIDATION_OUT_OF_RANGE'],
    ['bad json', 'PARSE', 'PARSE_JSON_ERROR'],
    ['bad xml', 'PARSE', 'PARSE_XML_ERROR'],
    ['quota exceeded', 'STORAGE', 'STORAGE_QUOTA_EXCEEDED'],
    ['存储空间不足', 'STORAGE', 'STORAGE_QUOTA_EXCEEDED'],
    ['storage disabled', 'STORAGE', 'STORAGE_NOT_AVAILABLE'],
    ['存储不可用', 'STORAGE', 'STORAGE_NOT_AVAILABLE'],
    ['type mismatch', 'RUNTIME', 'RUNTIME_TYPE_ERROR'],
    ['类型错误', 'RUNTIME', 'RUNTIME_TYPE_ERROR'],
    ['reference missing', 'RUNTIME', 'RUNTIME_REFERENCE_ERROR'],
    ['引用未定义', 'RUNTIME', 'RUNTIME_REFERENCE_ERROR'],
    ['something else', 'NETWORK', 'UNKNOWN'],
  ]

  it.each(cases)('[%s] → %s', (message, category, code) => {
    expect(detectErrorCode(new Error(message), category)).toBe(code)
  })

  it('自动分类可替代显式 category（TypeError → RUNTIME 分支）', () => {
    expect(detectErrorCode(new TypeError('type mismatch'))).toBe('RUNTIME_TYPE_ERROR')
  })

  it('非 Error 值的 message 抽取（字符串/对象/未知）', () => {
    expect(detectErrorCode('timeout', 'NETWORK')).toBe('NETWORK_TIMEOUT')
    expect(detectErrorCode({ message: 'forbidden' }, 'AUTH')).toBe('AUTH_FORBIDDEN')
    expect(detectErrorCode(12345)).toBe('UNKNOWN')
  })
})

describe('自动分类（categorizeError）', () => {
  it('TypeError/SyntaxError → RUNTIME/PARSE', () => {
    expect(captureError(new TypeError('t'), { silent: true }).category).toBe('RUNTIME')
    expect(captureError(new SyntaxError('s'), { silent: true }).category).toBe('PARSE')
  })

  it('DOMException 子类型：配额 → STORAGE(warning)，安全 → AUTH', () => {
    const quota = captureError(new DOMException('full', 'QuotaExceededError'), { silent: true })
    expect(quota.category).toBe('STORAGE')
    expect(quota.severity).toBe('warning')

    const security = captureError(new DOMException('denied', 'SecurityError'), { silent: true })
    expect(security.category).toBe('AUTH')
    expect(security.severity).toBe('error')

    const other = captureError(new DOMException('other', 'AbortError'), { silent: true })
    expect(other.category).toBe('UNKNOWN')
  })

  it('Event(type=error) → NETWORK', () => {
    const evt = new Event('error')
    expect(captureError(evt, { silent: true }).category).toBe('NETWORK')
  })
})

describe('captureError 严重级日志分流', () => {
  it('critical/error/warning/info 各自走对应 console 通道', () => {
    captureError(new Error('c'), { severity: 'critical' })
    captureError(new Error('e'), { severity: 'error' })
    captureError(new Error('w'), { severity: 'warning' })
    captureError(new Error('i'), { severity: 'info' })
    expect(console.error).toHaveBeenCalledTimes(2)
    expect(console.warn).toHaveBeenCalledTimes(1)
    expect(console.info).toHaveBeenCalledTimes(1)
  })

  it('silent 不输出；userAction 优先于自动建议', () => {
    captureError(new Error('quiet'), { silent: true })
    expect(console.error).not.toHaveBeenCalled()

    const e = captureError(new Error('timeout'), { category: 'NETWORK', userAction: '自定义建议', silent: true })
    expect(e.userAction).toBe('自定义建议')
  })

  it('日志上限 200 条滚动裁剪', () => {
    for (let i = 0; i < 205; i++) {
      captureError(new Error(`e${i}`), { silent: true })
    }
    const log = getErrorLog()
    expect(log).toHaveLength(200)
    expect(log[0].message).toBe('e204')
  })
})

describe('getErrorStats / getFullErrorLog', () => {
  it('统计分类/分级/未解决数与最后时间', async () => {
    captureError(new Error('timeout'), { category: 'NETWORK', silent: true })
    const resolved = captureError(new Error('type'), { category: 'RUNTIME', silent: true })
    const log = getErrorLog()
    const idx = log.findIndex((e) => e.id === resolved.id)
    log[idx] = { ...log[idx], resolved: true }
    localStorage.setItem('yyc3_error_log', JSON.stringify(log))

    const stats = getErrorStats()
    expect(stats.total).toBe(2)
    expect(stats.byCategory.NETWORK).toBe(1)
    expect(stats.byCategory.RUNTIME).toBe(1)
    expect(stats.unresolvedCount).toBe(1)
    expect(stats.lastErrorTime).toBeTypeOf('number')

    const full = await getFullErrorLog()
    expect(Array.isArray(full)).toBe(true)
  })

  it('IndexedDB 读失败回落 localStorage 日志', async () => {
    captureError(new Error('fallback'), { silent: true })
    vi.mocked(storage.idbGetAll).mockRejectedValueOnce(new Error('idb down'))
    const full = await getFullErrorLog()
    expect(full[0].message).toBe('fallback')
  })

  it('空日志的 lastErrorTime 为 null', () => {
    expect(getErrorStats().lastErrorTime).toBeNull()
  })
})

describe('trySafe / 格式化 / 图标标签', () => {
  it('trySafe 成功与失败两分支', async () => {
    const [ok, okErr] = await trySafe(async () => 42, 'src')
    expect(ok).toBe(42)
    expect(okErr).toBeNull()

    const [bad, badErr] = await trySafe(async () => {
      throw new Error('async boom')
    }, 'src')
    expect(bad).toBeNull()
    expect(badErr?.message).toContain('async boom')
    expect(badErr?.source).toBe('src')
  })

  it('trySafeSync 成功与失败两分支', () => {
    const [ok, err] = trySafeSync(() => 'v')
    expect(ok).toBe('v')
    expect(err).toBeNull()

    const [bad, badErr] = trySafeSync(() => {
      throw new Error('sync boom')
    })
    expect(bad).toBeNull()
    expect(badErr?.message).toContain('sync boom')
  })

  it('formatErrorForUser 按 userAction/source 有无拼装', () => {
    const bare = formatErrorForUser({ message: 'm' } as never)
    expect(bare).toBe('⚠️ m')

    const full = formatErrorForUser({ message: 'm', userAction: 'do it', source: 'here' } as never)
    expect(full).toContain('💡 建议: do it')
    expect(full).toContain('📍 位置: here')
  })

  it('getErrorIcon 四级 + 未知兜底', () => {
    expect(getErrorIcon('critical')).toBe('🚨')
    expect(getErrorIcon('error')).toBe('❌')
    expect(getErrorIcon('warning')).toBe('⚠️')
    expect(getErrorIcon('info')).toBe('ℹ️')
    expect(getErrorIcon('other' as never)).toBe('❓')
  })

  it('getCategoryLabel 已知与未知', () => {
    expect(getCategoryLabel('NETWORK')).toBe('网络错误')
    expect(getCategoryLabel('UNKNOWN')).toBe('未知错误')
  })
})

describe('installGlobalErrorListeners', () => {
  it('安装后捕获 window error 与 unhandledrejection（重复安装幂等）', () => {
    installGlobalErrorListeners()
    installGlobalErrorListeners()
    expect(console.info).toHaveBeenCalledWith('[YYC³] 全局错误监听器已安装')

    const errEvent = new ErrorEvent('error', { message: 'global boom', error: new Error('global boom'), filename: 'app.js', lineno: 3, colno: 9 })
    window.dispatchEvent(errEvent)
    expect(getErrorLog()[0].source).toBe('app.js:3:9')

    const rejection = new Event('unhandledrejection') as Event & { reason?: unknown }
    rejection.reason = new Error('rejected')
    window.dispatchEvent(rejection)
    expect(getErrorLog()[0].source).toBe('UnhandledPromiseRejection')
  })
})
