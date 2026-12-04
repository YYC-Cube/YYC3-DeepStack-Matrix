/**
 * @file: gap-closure.test.ts
 * @description: leisure-core 分支缺口收口（v8@5 计数口径收紧后 83.08%→85+）— pricing 跨零点/日期段、
 *               ticket 全分支（过期/无购/非整数量）、voice-box 私网族与传输超时
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [pricing],[ticket],[voice-box],[branch-coverage]
 */
import { describe, expect, it } from 'vitest';
import { resolvePricingSlot } from '../src/pricing.js';
import type { PricingSlotLike } from '../src/pricing.js';
import { calcPurchaseAmount, canUseTicket, ticketBalance } from '../src/ticket.js';
import type { TicketRule, TicketTxn } from '../src/types.js';
import { isPrivateHost, validateVoiceBoxUrl, HttpVoiceBoxTransport } from '../src/voice-box.js';

/* ───────────── pricing 分支 ───────────── */

function slot(over: Partial<PricingSlotLike> = {}): PricingSlotLike {
  return {
    roomTypeId: 1,
    startClock: '08:00',
    endClock: '22:00',
    unitPrice: 100,
    priority: 0,
    ...over,
  };
}

describe('pricing 分支收口', () => {
  const at = new Date(2026, 11, 4, 10, 0); // 周五 10:00

  it('无同房型候选 → undefined', () => {
    expect(resolvePricingSlot([slot({ roomTypeId: 9 })], 1, at)).toBeUndefined();
  });

  it('常规窗命中/未命中边界（end 开区间）', () => {
    expect(resolvePricingSlot([slot()], 1, at)?.unitPrice).toBe(100);
    const late = new Date(2026, 11, 4, 22, 0);
    expect(resolvePricingSlot([slot()], 1, late)).toBeUndefined();
  });

  it('全天窗（start===end）恒命中', () => {
    expect(resolvePricingSlot([slot({ startClock: '00:00', endClock: '00:00' })], 1, at)).toBeTruthy();
  });

  it('跨零点窗：22:00-02:00 在 01:00 命中、12:00 不命中', () => {
    const s = slot({ startClock: '22:00', endClock: '02:00' });
    expect(resolvePricingSlot([s], 1, new Date(2026, 11, 4, 1, 0))).toBeTruthy();
    expect(resolvePricingSlot([s], 1, new Date(2026, 11, 4, 12, 0))).toBeUndefined();
  });

  it('星期过滤：仅命中 daysOfWeek 内，空数组视为不限', () => {
    const friOnly = slot({ daysOfWeek: [5] }); // 2026-12-04 为周五
    expect(resolvePricingSlot([friOnly], 1, at)).toBeTruthy();
    expect(resolvePricingSlot([slot({ daysOfWeek: [1] })], 1, at)).toBeUndefined();
    expect(resolvePricingSlot([slot({ daysOfWeek: [] })], 1, at)).toBeTruthy();
    expect(resolvePricingSlot([slot({ daysOfWeek: null })], 1, at)).toBeTruthy();
  });

  it('日期段过滤：from 前 / to 后 / 段内 / 仅单侧', () => {
    const inRange = slot({ dateFrom: '2026-12-01', dateTo: '2026-12-31' });
    expect(resolvePricingSlot([inRange], 1, at)).toBeTruthy();
    expect(resolvePricingSlot([slot({ dateFrom: '2026-12-05' })], 1, at)).toBeUndefined();
    expect(resolvePricingSlot([slot({ dateTo: '2026-12-03' })], 1, at)).toBeUndefined();
    expect(resolvePricingSlot([slot({ dateFrom: '2026-12-04' })], 1, at)).toBeTruthy();
  });

  it('priority 取最高；同分取先创建', () => {
    const low = slot({ unitPrice: 80, priority: 1 });
    const high = slot({ unitPrice: 120, priority: 5 });
    expect(resolvePricingSlot([low, high], 1, at)?.unitPrice).toBe(120);
    const a = slot({ unitPrice: 90, priority: 2 });
    const b = slot({ unitPrice: 95, priority: 2 });
    expect(resolvePricingSlot([a, b], 1, at)?.unitPrice).toBe(90);
    // priority 缺省按 0
    expect(resolvePricingSlot([slot({ unitPrice: 70 }), slot({ unitPrice: 60, priority: undefined })], 1, at)?.unitPrice).toBe(70);
  });

  it('非法时刻格式/越界 → 抛错', () => {
    expect(() => resolvePricingSlot([slot({ startClock: '8点' })], 1, at)).toThrow(/invalid clock format/);
    expect(() => resolvePricingSlot([slot({ startClock: '24:00' })], 1, at)).toThrow(/invalid clock range/);
  });
});

/* ───────────── ticket 全分支 ───────────── */

const RULE = { id: 7, price: 9.99, validDays: 30 } as unknown as TicketRule;

function txn(over: Partial<Pick<TicketTxn, 'ticketRuleId' | 'type' | 'qty' | 'createdAt'>>): Pick<TicketTxn, 'ticketRuleId' | 'type' | 'qty' | 'createdAt'> {
  return {
    ticketRuleId: 7,
    type: 'BUY',
    qty: 1,
    createdAt: new Date(2026, 11, 1).toISOString(),
    ...over,
  };
}

describe('ticket 分支收口', () => {
  it('余额聚合：BUY+/USE−/EXPIRE 不重复扣 + ruleId 过滤', () => {
    const txns = [
      txn({ qty: 5 }),
      txn({ type: 'USE', qty: 2 }),
      txn({ type: 'EXPIRE', qty: -1 }),
      txn({ ticketRuleId: 8, qty: 9 }),
    ];
    expect(ticketBalance(txns as Pick<TicketTxn, 'ticketRuleId' | 'type' | 'qty'>[], 7)).toBe(3);
    // EXPIRE 行不计（日切已写负数 qty，避免重复扣）→ 5−2+9=12
    expect(ticketBalance(txns as Pick<TicketTxn, 'ticketRuleId' | 'type' | 'qty'>[])).toBe(12);
  });

  it('calcPurchaseAmount：正常/四舍五入/非法数量抛错', () => {
    expect(calcPurchaseAmount(RULE, 3)).toBe(29.97);
    expect(calcPurchaseAmount(RULE, 1)).toBe(9.99);
    expect(() => calcPurchaseAmount(RULE, 0)).toThrow(/positive integer/);
    expect(() => calcPurchaseAmount(RULE, 1.5)).toThrow(/positive integer/);
  });

  it('canUseTicket：无余额 / 无 BUY 记录均 NO_BALANCE', () => {
    expect(canUseTicket([], RULE)).toEqual({ ok: false, reason: 'NO_BALANCE' });
    // 余额>0 但无 BUY 记录（如 EXPIRE 负数结构）→ NO_BALANCE
    expect(
      canUseTicket([txn({ type: 'USE', qty: -2 })] as never, { ...RULE, validDays: 30 } as TicketRule),
    ).toEqual({ ok: false, reason: 'NO_BALANCE' });
  });

  it('canUseTicket：过期 → EXPIRED；期内有效 → ok', () => {
    const txns = [txn({ qty: 3 })];
    const inside = new Date(2026, 11, 10);
    const after = new Date(2027, 1, 1);
    expect(canUseTicket(txns as never, RULE, inside)).toEqual({ ok: true });
    expect(canUseTicket(txns as never, RULE, after)).toEqual({ ok: false, reason: 'EXPIRED' });
  });

  it('validDays=0 长期有效不做过期判定', () => {
    const txns = [txn({ qty: 3 })];
    expect(canUseTicket(txns as never, { ...RULE, validDays: 0 } as TicketRule, new Date(2030, 0, 1))).toEqual({ ok: true });
  });
});

/* ───────────── voice-box 私网族与传输 ───────────── */

describe('voice-box 分支收口', () => {
  it('isPrivateHost：IPv6 环回/ULA/link-local、.local/.lan、IPv4 私网段', () => {
    for (const h of ['::1', 'fc00::1', 'fd12::1', 'fe80::1', 'nas.local', 'box.lan', '10.1.2.3', '172.16.0.1', '192.168.3.45', '127.0.0.1']) {
      expect(isPrivateHost(h), h).toBe(true);
    }
    expect(isPrivateHost('[::1]')).toBe(true);
    expect(isPrivateHost('8.8.8.8')).toBe(false);
    expect(isPrivateHost('example.com')).toBe(false);
  });

  it('validateVoiceBoxUrl：非 http 协议拒绝', () => {
    expect(validateVoiceBoxUrl('ftp://192.168.1.2/tts?text={text}')).toEqual({ ok: false, reason: '仅允许 http/https' });
  });

  it('validateVoiceBoxUrl：非法 URL 拒绝', () => {
    expect(validateVoiceBoxUrl('not a url {text}')).toMatchObject({ ok: false });
  });

  it('HttpVoiceBoxTransport：超时 → ok=false 且不抛', async () => {
    const t = new HttpVoiceBoxTransport({
      urlTemplate: 'http://192.168.1.2/tts?text={text}',
      timeoutMs: 20,
      fetchImpl: ((_url: string, init?: { signal?: AbortSignal }) =>
        new Promise((_res, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        })) as never,
    });
    const r = await t.announce('你好');
    expect(r.ok).toBe(false);
  });
});
