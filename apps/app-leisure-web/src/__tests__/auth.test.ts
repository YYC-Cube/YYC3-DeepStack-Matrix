/**
 * @file: auth.test.ts
 * @description: P5 冒烟 — src/stores/auth.ts zustand 登录态: 流转/持久化/权限判定
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-17
 * @status: active
 * @tags: [auth],[store],[smoke],[unit]
 *
 * TODO(defect) 如实登记: login 参数解构不含 refreshToken → 传入也被丢弃,
 * 状态里 refreshToken 恒 null(api.ts tryRefresh 因此永远拿不到内存态 token);
 * 本用例按真实行为断言,缺陷待 Owner 决策修复后翻转断言。
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { useAuthStore } from '@/stores/auth'

const reset = (): void => {
  localStorage.clear()
  useAuthStore.setState({ token: null, refreshToken: null, name: '', permCodes: [], mustChangePassword: false })
}

beforeEach(reset)

describe('登录态流转', () => {
  it('初始态:未登录(token 空/无权限)', () => {
    const s = useAuthStore.getState()
    expect(s.token).toBeNull()
    expect(s.name).toBe('')
    expect(s.permCodes).toEqual([])
    expect(s.mustChangePassword).toBe(false)
  })

  it('login 写入 token/name/permCodes;mustChangePassword 缺省收敛为 false', () => {
    useAuthStore.getState().login({ token: 't-1', name: '店长甲', permCodes: ['room:ops', 'artist:audit'] })
    const s = useAuthStore.getState()
    expect(s.token).toBe('t-1')
    expect(s.name).toBe('店长甲')
    expect(s.permCodes).toEqual(['room:ops', 'artist:audit'])
    expect(s.mustChangePassword).toBe(false)
  })

  it('login 显式 mustChangePassword:true(首登必改)生效', () => {
    useAuthStore.getState().login({ token: 't-2', name: '新人', permCodes: [], mustChangePassword: true })
    expect(useAuthStore.getState().mustChangePassword).toBe(true)
  })

  it('TODO(defect): login 传入 refreshToken 被丢弃,状态恒 null(续期链路未接线)', () => {
    useAuthStore.getState().login({ token: 't-3', refreshToken: 'r-3', name: 'x', permCodes: [] })
    expect(useAuthStore.getState().refreshToken).toBeNull()
  })

  it('logout 清空全部登录态', () => {
    useAuthStore.getState().login({ token: 't-4', name: '财务', permCodes: ['fee:read'], mustChangePassword: true })
    useAuthStore.getState().logout()
    const s = useAuthStore.getState()
    expect(s.token).toBeNull()
    expect(s.name).toBe('')
    expect(s.permCodes).toEqual([])
    expect(s.mustChangePassword).toBe(false)
  })
})

describe('hasPerm(RBAC 权限判定)', () => {
  it('含该 code 为 true,不含为 false', () => {
    useAuthStore.setState({ permCodes: ['room:ops'] })
    expect(useAuthStore.getState().hasPerm('room:ops')).toBe(true)
    expect(useAuthStore.getState().hasPerm('fee:write')).toBe(false)
  })

  it('登出后权限全空', () => {
    useAuthStore.setState({ permCodes: ['room:ops'] })
    useAuthStore.getState().logout()
    expect(useAuthStore.getState().hasPerm('room:ops')).toBe(false)
  })
})

describe('localStorage 持久化(zustand persist,键 leisure-web-auth)', () => {
  it('login 后持久化含 token 与 permCodes;logout 后 token 清空落盘', () => {
    useAuthStore.getState().login({ token: 'persist-token', name: '店长', permCodes: ['a:1'] })
    const raw = localStorage.getItem('leisure-web-auth')
    expect(raw).not.toBeNull()
    const persisted = JSON.parse(raw as string) as { state: { token: string | null; permCodes: string[] } }
    expect(persisted.state.token).toBe('persist-token')
    expect(persisted.state.permCodes).toEqual(['a:1'])

    useAuthStore.getState().logout()
    const after = JSON.parse(localStorage.getItem('leisure-web-auth') as string) as { state: { token: string | null } }
    expect(after.state.token).toBeNull()
  })
})
