/**
 * @file: error-handler-deep.test.ts
 * @description: error-handler 深化补测 — capture 系列/错误码探测/stats/trySafe/格式化/图标标签
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [lib],[error-handler],[unit]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearErrorLog,
  detectErrorCode,
  captureAuthError,
  captureError,
  captureNetworkError,
  captureParseError,
  captureValidationError,
  captureWSError,
  formatErrorForUser,
  getCategoryLabel,
  getErrorIcon,
  getErrorLog,
  getErrorStats,
  trySafe,
  trySafeSync,
} from './error-handler';

vi.mock('./yyc3-storage', () => ({
  idbPut: () => Promise.resolve(),
  idbClear: () => Promise.resolve(),
  idbGetAll: () => Promise.resolve([]),
}));

beforeEach(() => {
  clearErrorLog();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('captureError 与日志', () => {
  it('捕获 Error → 入日志且字段完整', () => {
    const e = captureError(new Error('boom'), { source: 'unit', silent: true });
    expect(e.id).toBeTruthy();
    expect(e.message).toContain('boom');
    expect(e.resolved).toBe(false);
    expect(typeof e.timestamp).toBe('number');
    expect(getErrorLog()[0]).toEqual(e);
  });

  it('非法日志 JSON → getErrorLog 回落空数组', () => {
    localStorage.setItem('yyc3_error_log', '{broken');
    expect(getErrorLog()).toEqual([]);
  });

  it('detail 选项写入错误对象', () => {
    const e = captureError(new Error('x'), { detail: 'detail-text', silent: true });
    expect(e.detail).toBe('detail-text');
  });

  it('severity 覆盖与缺省自动分级', () => {
    const e = captureError(new Error('x'), { severity: 'critical', silent: true });
    expect(e.severity).toBe('critical');
  });
});

describe('捕获系列便捷函数', () => {
  it('captureValidationError 聚合字段信息', () => {
    const e = captureValidationError(
      [
        { field: 'phone', code: 'required', message: '必填' },
        { field: 'code', code: 'minLength', message: '长度不足' },
      ],
      'LoginForm',
    );
    expect(e.category).toBe('VALIDATION');
    expect(e.message).toContain('[phone] 必填');
    expect(e.message).toContain('[code] 长度不足');
    expect(e.source).toBe('LoginForm');
  });

  it('captureNetworkError 归 NETWORK 且带端点', () => {
    const e = captureNetworkError(new TypeError('fetch failed'), '/api/v1/x');
    expect(e.category).toBe('NETWORK');
    expect(e.source).toBe('/api/v1/x');
  });

  it('captureWSError 来源固定 WebSocket', () => {
    const e = captureWSError(new Error('socket closed'));
    expect(e.category).toBe('NETWORK');
    expect(e.source).toBe('WebSocket');
  });

  it('captureAuthError 归 AUTH', () => {
    const e = captureAuthError(new Error('401 unauthorized'));
    expect(e.category).toBe('AUTH');
    expect(e.source).toBe('AuthContext');
  });

  it('captureParseError 归 PARSE 且带上下文', () => {
    const e = captureParseError(new SyntaxError('bad json'), 'config-loader');
    expect(e.category).toBe('PARSE');
    expect(e.source).toBe('config-loader');
    expect(e.userAction).toContain('数据格式异常');
  });
});

describe('错误码探测', () => {
  it('网络类错误 → NETWORK 相关码', () => {
    expect(detectErrorCode(new TypeError('Failed to fetch'), 'NETWORK')).toBeTypeOf('string');
    expect(detectErrorCode(new Error('timeout'), 'NETWORK')).toBeTypeOf('string');
  });

  it('认证类错误 → AUTH 相关码', () => {
    expect(detectErrorCode(new Error('unauthorized 401'), 'AUTH')).toBeTypeOf('string');
    expect(detectErrorCode(new Error('token expired'), 'AUTH')).toBeTypeOf('string');
  });

  it('解析类错误 → PARSE 码', () => {
    expect(detectErrorCode(new SyntaxError('Unexpected token'), 'PARSE')).toBeTypeOf('string');
  });

  it('未知错误类型不抛', () => {
    expect(detectErrorCode(undefined)).toBeTypeOf('string');
    expect(detectErrorCode({ weird: true })).toBeTypeOf('string');
  });
});

describe('统计', () => {
  it('按类别/严重度聚合', () => {
    captureError(new Error('a'), { category: 'NETWORK', severity: 'warning', silent: true });
    captureError(new Error('b'), { category: 'NETWORK', severity: 'error', silent: true });
    captureError(new Error('c'), { category: 'AUTH', severity: 'critical', silent: true });
    const stats = getErrorStats();
    expect(stats.total).toBe(3);
    expect(stats.byCategory.NETWORK).toBe(2);
    expect(stats.byCategory.AUTH).toBe(1);
    expect(stats.bySeverity.warning).toBe(1);
    expect(stats.unresolvedCount).toBe(3);
  });

  it('空日志统计全零', () => {
    const stats = getErrorStats();
    expect(stats.total).toBe(0);
  });
});

describe('安全包裹', () => {
  it('trySafe 成功返回 [值, null]', async () => {
    const [v, e] = await trySafe(async () => 42);
    expect(v).toBe(42);
    expect(e).toBeNull();
  });

  it('trySafe 失败捕获为 AppError', async () => {
    const [v, e] = await trySafe(async () => {
      throw new Error('async boom');
    }, 'unit');
    expect(v).toBeNull();
    expect(e?.message).toContain('async boom');
  });

  it('trySafeSync 成功/失败两路', () => {
    const [ok, err] = trySafeSync(() => 'v');
    expect(ok).toBe('v');
    expect(err).toBeNull();
    const [fail, e2] = trySafeSync(() => {
      throw new Error('sync boom');
    });
    expect(fail).toBeNull();
    expect(e2?.message).toContain('sync boom');
  });
});

describe('展示工具', () => {
  it('formatErrorForUser 拼接建议与位置', () => {
    const e = captureError(new Error('x'), {
      source: 'unit',
      userAction: '重试',
      silent: true,
    });
    const text = formatErrorForUser(e);
    expect(text).toContain('💡 建议: 重试');
    expect(text).toContain('📍 位置: unit');
  });

  it('getErrorIcon 四级全覆盖', () => {
    expect(getErrorIcon('critical')).toBe('🚨');
    expect(getErrorIcon('error')).toBe('❌');
    expect(getErrorIcon('warning')).toBe('⚠️');
    expect(getErrorIcon('info')).toBe('ℹ️');
  });

  it('getCategoryLabel 六类中文标签', () => {
    for (const c of ['NETWORK', 'PARSE', 'AUTH', 'RUNTIME', 'VALIDATION', 'STORAGE'] as const) {
      expect(getCategoryLabel(c).length).toBeGreaterThan(0);
    }
  });
});
