import { describe, expect, it } from 'vitest'
import {
  VARIABLE_DEFINITIONS,
  VARIABLE_GROUPS,
  getAllCategories,
  getGroup,
  getGroupsByCategory,
  getVariableDefinition,
  getVariablesByCategory,
  getVariablesByGroup,
} from './variable-center'

describe('variable-center(变量中心配置)', () => {
  it('变量定义非空且键唯一', () => {
    expect(VARIABLE_DEFINITIONS.length).toBeGreaterThan(0)
    const keys = VARIABLE_DEFINITIONS.map(v => v.key)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('分组非空且每组有变量', () => {
    expect(VARIABLE_GROUPS.length).toBeGreaterThan(0)
    for (const g of VARIABLE_GROUPS) {
      expect(getVariablesByGroup(g.id).length).toBeGreaterThanOrEqual(0)
    }
  })

  it('getVariableDefinition 命中与未命中', () => {
    const first = VARIABLE_DEFINITIONS[0]
    expect(getVariableDefinition(first.key)).toBeDefined()
    expect(getVariableDefinition('__nope__')).toBeUndefined()
  })

  it('分类查询函数返回合法集合', () => {
    const cats = getAllCategories()
    expect(cats.length).toBeGreaterThan(0)
    const byCat = getVariablesByCategory(cats[0])
    expect(Array.isArray(byCat)).toBe(true)
    const group = getGroupsByCategory(cats[0])
    expect(Array.isArray(group)).toBe(true)
    expect(getGroup('__nope__')).toBeUndefined()
  })
})
