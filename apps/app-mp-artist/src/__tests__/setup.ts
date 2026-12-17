/**
 * @file: setup.ts
 * @description: P5 冒烟 — Taro 全局最小桩:仅覆盖 src/lib/api.ts 实际消费的 API 面
 *               (request/getStorageSync/setStorageSync;showToast/navigateTo 等页面级
 *               API 待页面冒烟排期时按需扩充)。存储桩以内存 Map 承载,经
 *               globalThis.__mpTaroStorage 暴露给用例做 beforeEach 复位。
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-17
 * @status: active
 * @tags: [setup],[taro],[mock]
 */
import { vi } from 'vitest'

const storage = vi.hoisted(() => new Map<string, string>())

;(globalThis as unknown as { __mpTaroStorage: Map<string, string> }).__mpTaroStorage = storage

vi.mock('@tarojs/taro', () => ({
  default: {
    request: vi.fn(),
    getStorageSync: vi.fn((key: string) => storage.get(key) ?? ''),
    setStorageSync: vi.fn((key: string, value: string) => {
      storage.set(key, value)
    }),
    removeStorageSync: vi.fn((key: string) => {
      storage.delete(key)
    }),
  },
}))
