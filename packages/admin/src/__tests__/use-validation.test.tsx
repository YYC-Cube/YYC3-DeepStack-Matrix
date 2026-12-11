/**
 * @file: use-validation.test.tsx
 * @description: useValidation 深测 — 六类单字段校验器全分支 + validateFields 批量（首错短路/errorMap）+ Hook 实时状态
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [admin],[use-validation],[hook],[test]
 */
import { describe, expect, it } from 'vitest';
import { act, fireEvent, renderHook, render, screen } from './rtl';
import {
  validateUrl, validateApiKey, validatePort, validateIp, validateModelName, validateRange,
  validateFields,
  useValidation,
} from '../hooks/useValidation';

describe('单字段校验器', () => {
  it('validateUrl：空值放行 / 四协议放行 / 格式无效 / 协议拒绝', () => {
    expect(validateUrl('')).toBeNull();
    expect(validateUrl('http://a.com')).toBeNull();
    expect(validateUrl('https://a.com/v1')).toBeNull();
    expect(validateUrl('ws://10.0.0.1:3113/ws')).toBeNull();
    expect(validateUrl('wss://a.com')).toBeNull();
    expect(validateUrl('not-a-url')).toBe('URL 格式无效');
    expect(validateUrl('ftp://a.com')).toBe('URL 协议必须为 http/https/ws/wss');
  });

  it('validateApiKey：空值放行 / 长度不足 / 含空格 / 合法', () => {
    expect(validateApiKey('')).toBeNull();
    expect(validateApiKey('short')).toBe('API Key 长度不足 (最少 8 位)');
    expect(validateApiKey('has space inside')).toBe('API Key 不应包含空格');
    expect(validateApiKey('sk-1234567890')).toBeNull();
  });

  it('validatePort：NaN / 越界 / 合法（字符串与数字双入参）', () => {
    expect(validatePort('abc')).toBe('端口号必须为数字');
    expect(validatePort('0')).toBe('端口号范围 1-65535');
    expect(validatePort(65536)).toBe('端口号范围 1-65535');
    expect(validatePort('3113')).toBeNull();
    expect(validatePort(65535)).toBeNull();
    expect(validatePort(1)).toBeNull();
  });

  it('validateIp：空值放行 / 单行 IP / CIDR / 多行 / 无效行 / 段超 255', () => {
    expect(validateIp('')).toBeNull();
    expect(validateIp('192.168.1.1')).toBeNull();
    expect(validateIp('10.0.0.0/16')).toBeNull();
    expect(validateIp('10.0.0.0/16\n192.168.3.5')).toBeNull();
    // 999 是 3 位数字，先过 CIDR 正则再触发段范围检查（真实行为：报"超出范围"而非"无效"）
    expect(validateIp('999.1.1.1')).toBe('IP 段超出范围: 999.1.1.1');
    expect(validateIp('not-an-ip')).toBe('无效 IP/CIDR: not-an-ip');
    expect(validateIp('10.0.0.256')).toBe('IP 段超出范围: 10.0.0.256');
    expect(validateIp('10.0.0.1\nbad-line')).toBe('无效 IP/CIDR: bad-line');
  });

  it('validateModelName：空值放行 / 过长 / 非法字符 / 合法', () => {
    expect(validateModelName('')).toBeNull();
    expect(validateModelName('x'.repeat(129))).toBe('模型名称过长 (最多 128 字符)');
    expect(validateModelName('a<b>c')).toBe('模型名称包含非法字符');
    expect(validateModelName('glm-4.7|{x}')).toBe('模型名称包含非法字符');
    expect(validateModelName('qwen2.5:7b')).toBeNull();
  });

  it('validateRange：NaN / 低于下限 / 超过上限 / 区间内（字符串与数字双入参）', () => {
    expect(validateRange('abc')).toBe('必须为数字');
    expect(validateRange('5', 10, 20)).toBe('不能小于 10');
    expect(validateRange(30, 10, 20)).toBe('不能大于 20');
    expect(validateRange('15', 10, 20)).toBeNull();
    expect(validateRange(10.5)).toBeNull();
  });
});

describe('validateFields 批量校验', () => {
  it('全通过 → valid=true / errors 空', () => {
    const r = validateFields([
      { field: 'name', label: '名称', value: 'glm-4', rules: [{ type: 'required' }, { type: 'modelName' }] },
    ]);
    expect(r.valid).toBe(true);
    expect(r.errors).toHaveLength(0);
    expect(r.errorMap).toEqual({});
  });

  it('required 空值：默认消息与自定义消息', () => {
    const r = validateFields([
      { field: 'a', label: '字段A', value: '  ', rules: [{ type: 'required' }] },
      { field: 'b', label: '字段B', value: '', rules: [{ type: 'required', message: 'B 必填' }] },
    ]);
    expect(r.valid).toBe(false);
    expect(r.errorMap.a).toBe('字段A 不能为空');
    expect(r.errorMap.b).toBe('B 必填');
  });

  it('每字段只报第一个错误（首错短路）', () => {
    const r = validateFields([
      { field: 'port', label: '端口', value: '0', rules: [{ type: 'port' }, { type: 'range', min: 1 }] },
    ]);
    expect(r.errorMap.port).toBe('端口号范围 1-65535');
  });

  it('minLength / maxLength / pattern / custom 分支', () => {
    const r = validateFields([
      { field: 'l', label: 'L', value: 'ab', rules: [{ type: 'minLength', min: 3 }] },
      { field: 'm', label: 'M', value: 'abcdef', rules: [{ type: 'maxLength', max: 5 }] },
      { field: 'p', label: 'P', value: 'xyz', rules: [{ type: 'pattern', regex: /^\d+$/ }] },
      { field: 'c', label: 'C', value: 'bad', rules: [{ type: 'custom', validate: (v) => (v === 'ok' ? null : 'custom 失败') }],
      },
    ]);
    expect(r.errorMap.l).toBe('L 最少 3 字符');
    expect(r.errorMap.m).toBe('M 最多 5 字符');
    expect(r.errorMap.p).toBe('P 格式不正确');
    expect(r.errorMap.c).toBe('custom 失败');
  });

  it('规则失败时的 r.message 覆盖内置消息（url 为例）', () => {
    const r = validateFields([
      { field: 'u', label: 'U', value: 'ftp://x', rules: [{ type: 'url', message: '必须是 http(s)' }] },
    ]);
    expect(r.errorMap.u).toBe('必须是 http(s)');
  });

  it('minLength/maxLength/pattern 的自定义消息覆盖', () => {
    const r = validateFields([
      { field: 'a', label: 'A', value: 'x', rules: [{ type: 'minLength', min: 3, message: 'A 太短' }] },
      { field: 'b', label: 'B', value: 'abcdef', rules: [{ type: 'maxLength', max: 5, message: 'B 太长' }] },
      { field: 'c', label: 'C', value: 'xyz', rules: [{ type: 'pattern', regex: /\d+/, message: 'C 要数字' }] },
    ]);
    expect(r.errorMap.a).toBe('A 太短');
    expect(r.errorMap.b).toBe('B 太长');
    expect(r.errorMap.c).toBe('C 要数字');
  });
});

describe('useValidation Hook', () => {
  it('validateField：错误写入 → 修正后移除；返回值 true/false', () => {
    const { result } = renderHook(() => useValidation());
    expect(result.current.errors).toEqual({});
    expect(result.current.hasErrors).toBe(false);

    let ok = false;
    act(() => {
      ok = result.current.validateField('port', '端口', '0', [{ type: 'port' }]);
    });
    expect(ok).toBe(false);
    expect(result.current.errors.port).toBe('端口号范围 1-65535');
    expect(result.current.hasErrors).toBe(true);

    act(() => {
      ok = result.current.validateField('port', '端口', '3113', [{ type: 'port' }]);
    });
    expect(ok).toBe(true);
    expect(result.current.errors).toEqual({});
    expect(result.current.hasErrors).toBe(false);
  });

  it('validateAll：整表错误映射整体替换', () => {
    const { result } = renderHook(() => useValidation());
    act(() => {
      result.current.validateAll([
        { field: 'a', label: 'A', value: '', rules: [{ type: 'required' }] },
        { field: 'b', label: 'B', value: 'ok', rules: [{ type: 'required' }] },
      ]);
    });
    expect(Object.keys(result.current.errors)).toEqual(['a']);

    act(() => {
      result.current.validateAll([
        { field: 'c', label: 'C', value: '', rules: [{ type: 'required' }] },
      ]);
    });
    // 旧错误 a 被整体替换为新错误集
    expect(Object.keys(result.current.errors)).toEqual(['c']);
  });

  it('clearError / clearAll', () => {
    const { result } = renderHook(() => useValidation());
    act(() => {
      result.current.validateAll([
        { field: 'a', label: 'A', value: '', rules: [{ type: 'required' }] },
        { field: 'b', label: 'B', value: '', rules: [{ type: 'required' }] },
      ]);
    });
    act(() => result.current.clearError('a'));
    expect(Object.keys(result.current.errors)).toEqual(['b']);
    act(() => result.current.clearAll());
    expect(result.current.hasErrors).toBe(false);
  });

  it('Hook 可在组件树中消费（渲染探针显示错误文案）', () => {
    function Probe() {
      const { errors, validateAll } = useValidation();
      return (
        <div>
          <button
            onClick={() =>
              validateAll([{ field: 'name', label: '模型名称', value: '', rules: [{ type: 'required' }] }])
            }
          >
            run
          </button>
          <span data-testid="probe-err">{errors.name ?? ''}</span>
        </div>
      );
    }
    render(<Probe />);
    fireEvent.click(screen.getByText('run'));
    expect(screen.getByTestId('probe-err').textContent).toBe('模型名称 不能为空');
  });
});
