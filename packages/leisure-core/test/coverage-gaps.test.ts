/**
 * @file: coverage-gaps.test.ts
 * @description: 补测 business-day 入参校验/解析工具 与 stage-fee 上场校验分支(文件级 85% 收口)
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [business-day],[stage-fee],[validation],[unit]
 */
import { describe, expect, it } from 'vitest';
import {
  formatDateLocal,
  millisSinceBusinessDayStart,
  normalizeCutTime,
  parseDateLocal,
  resolveBusinessDate,
} from '../src/business-day.js';
import { assertCanTakeSession, sumFeeBalance } from '../src/stage-fee.js';

describe('business-day 入参校验与工具', () => {
  it('normalizeCutTime 解析 HH:mm 且容忍空格', () => {
    expect(normalizeCutTime('08:00')).toEqual({ h: 8, m: 0 });
    expect(normalizeCutTime(' 23:59 ')).toEqual({ h: 23, m: 59 });
  });

  it('normalizeCutTime 缺省回落 08:00', () => {
    expect(normalizeCutTime(undefined)).toEqual({ h: 8, m: 0 });
  });

  it('normalizeCutTime 格式非法 → 抛错', () => {
    expect(() => normalizeCutTime('8点')).toThrow(/invalid cutTime format/);
    expect(() => normalizeCutTime('0800')).toThrow(/invalid cutTime format/);
  });

  it('normalizeCutTime 越界 → 抛错', () => {
    expect(() => normalizeCutTime('24:00')).toThrow(/invalid cutTime range/);
    expect(() => normalizeCutTime('08:60')).toThrow(/invalid cutTime range/);
  });

  it('formatDateLocal 补零输出 YYYY-MM-DD', () => {
    expect(formatDateLocal(new Date(2026, 0, 5, 3, 4))).toBe('2026-01-05');
    expect(formatDateLocal(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('parseDateLocal 往返一致', () => {
    const d = parseDateLocal('2026-02-28');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(1);
    expect(d.getDate()).toBe(28);
  });

  it('parseDateLocal 格式非法 → 抛错', () => {
    expect(() => parseDateLocal('2026/02/28')).toThrow(/invalid date format/);
    expect(() => parseDateLocal('20260228')).toThrow(/invalid date format/);
  });

  it('millisSinceBusinessDayStart:日切后 1h = 3600000ms', () => {
    const at = new Date(2026, 10, 1, 9, 0);
    expect(millisSinceBusinessDayStart(at, { cutTime: '08:00' })).toBe(3_600_000);
  });

  it('millisSinceBusinessDayStart:日切前时刻归前一日并计偏移', () => {
    const at = new Date(2026, 10, 1, 2, 0);
    // 营业日 10-31 起于 10-31 08:00 → 18h
    expect(millisSinceBusinessDayStart(at, { cutTime: '08:00' })).toBe(18 * 3_600_000);
  });

  it('resolveBusinessDate 缺省配置按 08:00', () => {
    expect(resolveBusinessDate(new Date(2026, 10, 1, 7, 59))).toBe('2026-10-31');
    expect(resolveBusinessDate(new Date(2026, 10, 1, 8, 0))).toBe('2026-11-01');
  });
});

/* ── stage-fee 上场校验分支 ── */

function baseArtist(over: Record<string, number> = {}) {
  return {
    sameRoomMinMinutes: 0,
    maxCrossRooms: 0,
    firstShowMinMinutes: 0,
    maxTotalShows: 0,
    ...over,
  } as never;
}

function baseCtx(over: Record<string, unknown> = {}) {
  return {
    artist: baseArtist(),
    totalShowsDone: 0,
    activeCrossDurations: [] as number[],
    sameRoomAsActive: false,
    allowStageWithoutCheckin: false,
    hasCheckedInToday: true,
    ...over,
  } as never;
}

describe('assertCanTakeSession 串台/最低时长分支', () => {
  it('无任何约束 → ok 且无 requiredMinMinutes', () => {
    const r = assertCanTakeSession(baseCtx());
    expect(r.ok).toBe(true);
    expect(r.requiredMinMinutes).toBeUndefined();
  });

  it('同包厢续台未满最低时长 → 违规 400', () => {
    const r = assertCanTakeSession(
      baseCtx({
        artist: baseArtist({ sameRoomMinMinutes: 60 }),
        sameRoomAsActive: true,
        activeCrossDurations: [30],
      }),
    );
    expect(r.ok).toBe(false);
    expect(r.violations.some((v) => v.code === 400)).toBe(true);
  });

  it('同包厢续台已满最低时长 → 放行', () => {
    const r = assertCanTakeSession(
      baseCtx({
        artist: baseArtist({ sameRoomMinMinutes: 60 }),
        sameRoomAsActive: true,
        activeCrossDurations: [90],
      }),
    );
    expect(r.ok).toBe(true);
  });

  it('同包厢续台但无进行中场次 → 最低时长不校验', () => {
    const r = assertCanTakeSession(
      baseCtx({
        artist: baseArtist({ sameRoomMinMinutes: 60 }),
        sameRoomAsActive: true,
        activeCrossDurations: [],
      }),
    );
    expect(r.ok).toBe(true);
  });

  it('换包厢 + 不允许串台 → 违规', () => {
    const r = assertCanTakeSession(
      baseCtx({
        artist: baseArtist({ maxCrossRooms: 0 }),
        activeCrossDurations: [10],
      }),
    );
    expect(r.ok).toBe(false);
    expect(r.violations.some((v) => /串台/.test(v.message))).toBe(true);
  });

  it('换包厢 + 已达串台上限 → 违规', () => {
    const r = assertCanTakeSession(
      baseCtx({
        artist: baseArtist({ maxCrossRooms: 2 }),
        activeCrossDurations: [10, 20],
      }),
    );
    expect(r.ok).toBe(false);
    expect(r.violations.some((v) => /超出允许串台数/.test(v.message))).toBe(true);
  });

  it('换包厢 + 未达串台上限 → 放行', () => {
    const r = assertCanTakeSession(
      baseCtx({
        artist: baseArtist({ maxCrossRooms: 2 }),
        activeCrossDurations: [10],
      }),
    );
    expect(r.ok).toBe(true);
  });

  it('首台 → 返回 requiredMinMinutes', () => {
    const r = assertCanTakeSession(
      baseCtx({ artist: baseArtist({ firstShowMinMinutes: 45 }), totalShowsDone: 0 }),
    );
    expect(r.requiredMinMinutes).toBe(45);
  });

  it('非首台 → 不返回 requiredMinMinutes', () => {
    const r = assertCanTakeSession(
      baseCtx({ artist: baseArtist({ firstShowMinMinutes: 45 }), totalShowsDone: 3 }),
    );
    expect(r.requiredMinMinutes).toBeUndefined();
  });
});

describe('sumFeeBalance', () => {
  it('正负流水聚合且保留两位', () => {
    expect(sumFeeBalance([{ amount: 100 }, { amount: -30.555 }, { amount: 0.555 }])).toBe(70);
  });

  it('空流水 → 0', () => {
    expect(sumFeeBalance([])).toBe(0);
  });
});
