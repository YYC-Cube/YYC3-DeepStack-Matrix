/**
 * @file: format.test.ts
 * @description: P5 冒烟 — src/lib/format.ts 展示格式化: num 收敛/金额/时间/枚举中文标签
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-17
 * @status: active
 * @tags: [format],[smoke],[unit]
 */
import { describe, expect, it } from 'vitest'
import {
  AUDIT_LABEL,
  RT_COLOR,
  RT_LABEL,
  ROOM_STATUS_LABEL,
  TXN_TYPE_LABEL,
  fmtMoney,
  fmtTime,
  num,
  today,
} from '@/lib/format'

describe('num 收敛(后端 Decimal 过 API 为字符串)', () => {
  it('空值三态(null/undefined/空串)收敛为 0', () => {
    expect(num(null)).toBe(0)
    expect(num(undefined)).toBe(0)
    expect(num('')).toBe(0)
  })

  it('number 原样透传,字符串转数值', () => {
    expect(num(42)).toBe(42)
    expect(num('1234.56')).toBe(1234.56)
    expect(num('-7')).toBe(-7)
  })

  it("0 与 '0' 字符串均为 0;非数字字符串为 NaN(如实透传,由调用方兜底)", () => {
    expect(num(0)).toBe(0)
    expect(num('0')).toBe(0)
    expect(Number.isNaN(num('abc'))).toBe(true)
  })

  it('大数与科学计数字符串可还原', () => {
    expect(num('1234567890123')).toBe(1234567890123)
    expect(num('1e3')).toBe(1000)
  })
})

describe('fmtMoney(zh-CN 两位小数千分位)', () => {
  it('0 与空值 → 0.00', () => {
    expect(fmtMoney(0)).toBe('0.00')
    expect(fmtMoney(null)).toBe('0.00')
    expect(fmtMoney(undefined)).toBe('0.00')
    expect(fmtMoney('')).toBe('0.00')
  })

  it('负数保留符号(标红由调用方 MoneyText 配合)', () => {
    expect(fmtMoney(-1234.5)).toBe('-1,234.50')
    expect(fmtMoney('-99.9')).toBe('-99.90')
  })

  it('千分位与两位小数补齐', () => {
    expect(fmtMoney(1234.5)).toBe('1,234.50')
    expect(fmtMoney('12345678.9')).toBe('12,345,678.90')
    expect(fmtMoney(1)).toBe('1.00')
  })
})

describe('fmtTime(ISO → YYYY-MM-DD HH:mm 本地)', () => {
  it('空值 → 占位符 —', () => {
    expect(fmtTime(null)).toBe('—')
    expect(fmtTime(undefined)).toBe('—')
    expect(fmtTime('')).toBe('—')
  })

  it('非法日期如实回显原值', () => {
    expect(fmtTime('not-a-date')).toBe('not-a-date')
  })

  it('合法 ISO(无时区=本地)格式化为补零年月日时分', () => {
    expect(fmtTime('2026-01-05T09:08:00')).toBe('2026-01-05 09:08')
    expect(fmtTime('2026-12-31T23:59:59')).toBe('2026-12-31 23:59')
  })

  it('接受 Date 实例', () => {
    expect(fmtTime(new Date(2026, 2, 4, 7, 5))).toBe('2026-03-04 07:05')
  })
})

describe('today 与枚举标签单源', () => {
  it('today 为 YYYY-MM-DD 且等于本地当日', () => {
    const d = new Date()
    const p = (n: number): string => String(n).padStart(2, '0')
    expect(today()).toBe(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`)
  })

  it('审核状态三态中文', () => {
    expect(AUDIT_LABEL.PENDING).toBe('等待审核')
    expect(AUDIT_LABEL.APPROVED).toBe('审核通过')
    expect(AUDIT_LABEL.REJECTED).toBe('审核未通过')
  })

  it('流水类型/包厢状态/实时状态标签齐全', () => {
    expect(TXN_TYPE_LABEL.RECHARGE).toBe('充值')
    expect(TXN_TYPE_LABEL.REVERSE).toBe('冲正')
    expect(ROOM_STATUS_LABEL.FREE).toBe('空闲')
    expect(ROOM_STATUS_LABEL.MAINTENANCE).toBe('维修')
    expect(RT_LABEL.ON_STAGE).toBe('上钟')
    expect(RT_LABEL.CROSS).toBe('串台')
    expect(RT_COLOR.ON_STAGE).toBe('#00ff88')
    expect(RT_COLOR.IDLE).toBe('#8b9bb4')
  })
})
