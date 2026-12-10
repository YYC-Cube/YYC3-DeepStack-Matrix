/**
 * @file: page-config-manage.test.ts
 * @description: page-config 注册表查询与覆盖持久化深测 — 覆盖工具函数全分支
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [config],[page-config],[coverage]
 */
import { beforeEach, describe, expect, it } from 'vitest'
import {
  getAllPages,
  getMergedPageConfig,
  getNavGroups,
  getPageConfig,
  getPageConfigByPath,
  getPagesByCategory,
  loadPageConfigOverrides,
  resetAllPageConfigs,
  resetPageConfig,
  savePageConfigOverrides,
  updatePageConfig,
} from './page-config'

const STORAGE_KEY = 'yyc3-page-configs'

beforeEach(() => localStorage.clear())

describe('page-config 注册表查询', () => {
  it('getPageConfig 命中与未命中', () => {
    const page = getPageConfig('data-monitoring')
    expect(page?.id).toBe('data-monitoring')
    expect(getPageConfig('__nope__')).toBeUndefined()
  })

  it('getPageConfigByPath 命中与未命中', () => {
    expect(getPageConfigByPath('/')?.id).toBe('data-monitoring')
    expect(getPageConfigByPath('/__nope__')).toBeUndefined()
  })

  it('getPagesByCategory 过滤正确', () => {
    const monitoring = getPagesByCategory('monitoring')
    expect(monitoring.length).toBeGreaterThan(0)
    for (const p of monitoring) expect(p.category).toBe('monitoring')
  })

  it('getAllPages 按 navOrder 升序', () => {
    const pages = getAllPages()
    expect(pages.length).toBeGreaterThan(0)
    const orders = pages.map((p) => p.sidebar.navOrder)
    expect(orders).toEqual([...orders].sort((a, b) => a - b))
  })

  it('getNavGroups 只收 showInNav 且按 navGroup 聚合', () => {
    const groups = getNavGroups()
    const flat = Object.values(groups).flat()
    expect(flat.length).toBeGreaterThan(0)
    for (const p of flat) {
      expect(p.sidebar.showInNav).toBe(true)
      expect(groups[p.sidebar.navGroup]).toContain(p)
    }
  })
})

describe('page-config 覆盖持久化', () => {
  it('load 空/有值/坏 JSON；save 正常写入', () => {
    expect(loadPageConfigOverrides()).toEqual({})
    savePageConfigOverrides({ 'data-monitoring': { pageId: 'data-monitoring', overrides: {}, updatedAt: 1 } })
    expect(localStorage.getItem(STORAGE_KEY)).toContain('data-monitoring')
    expect(loadPageConfigOverrides()['data-monitoring'].updatedAt).toBe(1)
    localStorage.setItem(STORAGE_KEY, 'broken{')
    expect(loadPageConfigOverrides()).toEqual({})
  })

  it('updatePageConfig 未知页返回 null', () => {
    expect(updatePageConfig('__nope__', {})).toBeNull()
  })

  it('updatePageConfig 合并覆盖并可多次叠加', () => {
    const first = updatePageConfig('data-monitoring', { title: '自定义标题' } as never)
    expect(first?.title).toBe('自定义标题')
    expect(first?.id).toBe('data-monitoring')

    const second = updatePageConfig('data-monitoring', { description: '自定义描述' } as never)
    expect(second?.title).toBe('自定义标题')
    expect(second?.description).toBe('自定义描述')

    const merged = getMergedPageConfig('data-monitoring')
    expect(merged?.title).toBe('自定义标题')
  })

  it('getMergedPageConfig 无覆盖返回基础配置，未知页 undefined', () => {
    expect(getMergedPageConfig('data-monitoring')?.id).toBe('data-monitoring')
    expect(getMergedPageConfig('__nope__')).toBeUndefined()
  })

  it('resetPageConfig 只清指定页；resetAllPageConfigs 全清', () => {
    updatePageConfig('data-monitoring', { title: 'x' } as never)
    updatePageConfig('patrol-dashboard', { title: 'y' } as never)

    resetPageConfig('data-monitoring')
    expect(loadPageConfigOverrides()['data-monitoring']).toBeUndefined()
    expect(loadPageConfigOverrides()['patrol-dashboard']).toBeDefined()

    resetAllPageConfigs()
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })
})
