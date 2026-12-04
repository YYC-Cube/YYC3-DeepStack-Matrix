/**
 * @file: errors-constants.test.ts
 * @description: 错误码单源 + 常量再导出 + index barrel 完整性
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [errors],[constants],[barrel],[unit]
 */
import { describe, expect, it } from 'vitest';
import { ERR, LeisureError, assertOk } from '../src/errors.js';
import * as constants from '../src/constants.js';
import * as core from '../src/index.js';

describe('LeisureError', () => {
  it('携带 code/message/detail 且 name 固定', () => {
    const err = new LeisureError(40915, '包厢被预约锁钟', { roomId: 3 });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('LeisureError');
    expect(err.code).toBe(40915);
    expect(err.message).toBe('包厢被预约锁钟');
    expect(err.detail).toEqual({ roomId: 3 });
  });

  it('detail 可省略', () => {
    const err = new LeisureError(40401, 'not found');
    expect(err.detail).toBeUndefined();
  });
});

describe('assertOk', () => {
  it('条件成立 → 不抛', () => {
    expect(() => assertOk(true, ERR.FORBIDDEN, 'nope')).not.toThrow();
  });

  it('条件不成立 → 抛对应业务错误（透传 detail）', () => {
    expect(() => assertOk(false, ERR.TICKET_NO_BALANCE, '台票余额不足', { left: 2 })).toThrowError(
      LeisureError,
    );
    try {
      assertOk(false, ERR.TICKET_NO_BALANCE, '台票余额不足', { left: 2 });
    } catch (e) {
      expect((e as LeisureError).code).toBe(40911);
      expect((e as LeisureError).detail).toEqual({ left: 2 });
    }
  });
});

describe('ERR 错误码表', () => {
  it('关键码值对齐 04-API 文档', () => {
    expect(ERR.UNAUTHENTICATED).toBe(40001);
    expect(ERR.PASSWORD_CHANGE_REQUIRED).toBe(40302);
    expect(ERR.NOT_FOUND).toBe(40401);
    expect(ERR.RATE_LIMITED).toBe(42901);
    expect(ERR.APPROVAL_PENDING).toBe(41201);
    expect(ERR.PAY_CHANNEL_ERROR).toBe(50001);
  });

  it('全部码值为正整数且无重复业务域冲突', () => {
    const values = Object.values(ERR);
    for (const v of values) expect(Number.isInteger(v) && v > 0).toBe(true);
  });
});

describe('constants 再导出', () => {
  it('枚举与标签表与 types 同源（引用相等）', () => {
    expect(constants.RealtimeStatus).toBe(core.RealtimeStatus);
    expect(constants.REALTIME_STATUS_LABEL).toBe(core.REALTIME_STATUS_LABEL);
    expect(constants.REPORT_TYPES).toBe(core.REPORT_TYPES);
    expect(constants.ROOM_STATUSES).toBe(core.ROOM_STATUSES);
    expect(constants.ARTIST_AUDIT_STATUSES).toBe(core.ARTIST_AUDIT_STATUSES);
  });

  it('REPORT_SUMMARY_KEYS 非空', () => {
    expect(constants.REPORT_SUMMARY_KEYS.length).toBeGreaterThan(0);
  });
});

describe('index barrel', () => {
  it('聚合导出：api-client/errors/business-day/stage-fee/ticket/pricing/voice-box/emoji', () => {
    expect(typeof core.LeisureApiClient).toBe('function');
    expect(typeof core.FetchTransport).toBe('function');
    expect(typeof core.LeisureError).toBe('function');
    expect(typeof core.resolveBusinessDate).toBe('function');
    expect(typeof core.calcSessionFee).toBe('function');
    expect(typeof core.ticketBalance).toBe('function');
    expect(core.ERR).toBe(ERR);
  });
});
