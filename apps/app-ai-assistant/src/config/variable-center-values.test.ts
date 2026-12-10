/**
 * @file: variable-center-values.test.ts
 * @description: variable-center 变量值管理深测 — 覆盖 存取/合并/校验/导入导出 全分支
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [config],[variable-center],[coverage]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  exportVariables,
  getMergedVariableValue,
  getVariableValue,
  importVariables,
  loadVariableValues,
  resetAllVariableValues,
  resetVariableValue,
  saveVariableValues,
  setVariableValue,
  validateVariable,
} from './variable-center'

const STORAGE_KEY = 'yyc3-variable-values'

beforeEach(() => localStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('variable-center 变量值存取', () => {
  it('loadVariableValues 空/有值/坏 JSON', () => {
    expect(loadVariableValues()).toEqual({})
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ a: { key: 'a', value: 1 } }))
    expect(loadVariableValues()).toEqual({ a: { key: 'a', value: 1 } })
    localStorage.setItem(STORAGE_KEY, 'not-json{')
    expect(loadVariableValues()).toEqual({})
  })

  it('saveVariableValues 正常写入；setItem 抛错被吞掉', () => {
    saveVariableValues({ a: { key: 'a', value: 2 } as never })
    expect(localStorage.getItem(STORAGE_KEY)).toContain('"a"')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(() => saveVariableValues({})).not.toThrow()
  })

  it('getVariableValue 命中存量/回退默认值/未知键', () => {
    setVariableValue('node.defaultPort', 8080)
    expect(getVariableValue('node.defaultPort').value).toBe(8080)

    localStorage.clear()
    const def = getVariableValue('node.defaultPort')
    expect(def.source).toBe('default')
    expect(def.value).toBeTypeOf('number')

    const unknown = getVariableValue('__nope__')
    expect(unknown.value).toBeUndefined()
  })

  it('setVariableValue 默认 user 源，可指定 source', () => {
    setVariableValue('system.name', 'demo')
    expect(getVariableValue('system.name').source).toBe('user')
    setVariableValue('system.name', 'server', 'remote' as never)
    expect(getVariableValue('system.name').source).toBe('remote')
  })

  it('resetVariableValue / resetAllVariableValues', () => {
    setVariableValue('system.name', 'x')
    resetVariableValue('system.name')
    expect(getVariableValue('system.name').source).toBe('default')

    setVariableValue('system.name', 'y')
    resetAllVariableValues()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
    expect(loadVariableValues()).toEqual({})
  })

  it('getMergedVariableValue 存量优先/默认回退', () => {
    setVariableValue('gpu.warningThreshold', 70)
    expect(getMergedVariableValue('gpu.warningThreshold')).toBe(70)

    resetAllVariableValues()
    expect(getMergedVariableValue('gpu.warningThreshold')).toBeTypeOf('number')
    expect(getMergedVariableValue('__nope__')).toBeUndefined()
  })
})

describe('variable-center 校验与导入导出', () => {
  it('validateVariable 未知键', () => {
    const r = validateVariable('__nope__', 1)
    expect(r.valid).toBe(false)
    expect(r.errors[0]).toContain('Unknown variable')
  })

  it('validateVariable 必填为空', () => {
    expect(validateVariable('env.storagePrefix', '').valid).toBe(false)
    expect(validateVariable('env.storagePrefix', null).valid).toBe(false)
    expect(validateVariable('env.storagePrefix', undefined).valid).toBe(false)
    expect(validateVariable('env.storagePrefix', 'yyc3').valid).toBe(true)
  })

  it('validateVariable 数值 min/max 与通过', () => {
    expect(validateVariable('node.defaultPort', 80).valid).toBe(false)
    expect(validateVariable('node.defaultPort', 70000).valid).toBe(false)
    expect(validateVariable('node.defaultPort', 8080).valid).toBe(true)
    // min 单独存在（env.idbVersion 只有 min）
    expect(validateVariable('env.idbVersion', 0).valid).toBe(false)
    expect(validateVariable('env.idbVersion', 3).valid).toBe(true)
  })

  it('validateVariable 无 validation 定义直接通过', () => {
    expect(validateVariable('system.name', 'anything').valid).toBe(true)
  })

  it('exportVariables 默认剔除敏感项，includeSensitive 保留', () => {
    setVariableValue('secret.openaiKey', 'sk-demo-not-real')
    setVariableValue('system.name', 'demo')
    const safe = exportVariables()
    expect(safe.version).toBe('1.0.0')
    expect(safe.sensitive).toBe(false)
    expect(safe.variables['secret.openaiKey']).toBeUndefined()
    expect(safe.variables['system.name']).toBe('demo')

    const full = exportVariables(true)
    expect(full.sensitive).toBe(true)
    expect(full.variables['secret.openaiKey']).toBe('sk-demo-not-real')
  })

  it('importVariables 只导入已知且合法的键', () => {
    const payload = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      sensitive: false,
      variables: { 'system.name': 'imported', __nope__: 1, 'node.defaultPort': 8080 },
    }
    const r = importVariables(payload)
    expect(r.imported).toBe(2)
    expect(r.skipped).toBe(1)
    expect(getVariableValue('system.name').value).toBe('imported')
  })

  it('importVariables 未 overwrite 时已存在的用户值被跳过；overwrite 覆盖', () => {
    setVariableValue('system.name', 'local')
    const payload = { version: '1', exportedAt: '', sensitive: false, variables: { 'system.name': 'remote' } }
    expect(importVariables(payload)).toEqual({ imported: 0, skipped: 1 })
    expect(importVariables(payload, true)).toEqual({ imported: 1, skipped: 0 })
    expect(getVariableValue('system.name').value).toBe('remote')
  })

  it('importVariables 校验失败计入 skipped', () => {
    const payload = { version: '1', exportedAt: '', sensitive: false, variables: { 'node.defaultPort': 1 } }
    const r = importVariables(payload)
    expect(r).toEqual({ imported: 0, skipped: 1 })
  })
})
