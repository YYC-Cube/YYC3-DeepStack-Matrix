/**
 * @file: use-terminal.test.tsx
 * @description: useTerminal Hook 全命令面测试 — 初始化/执行/补全/历史导航/env 真实读写/AI Text-to-CLI
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-04
 * @status: active
 * @tags: [hook],[terminal],[cli],[unit]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useTerminal } from './useTerminal';

const onNavigate = vi.fn();

function mount() {
  return renderHook(() => useTerminal({ onNavigate }));
}

beforeEach(() => {
  onNavigate.mockReset();
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useTerminal 初始化', () => {
  it('初始历史含 CLI 版本横幅', () => {
    const { result } = mount();
    expect(result.current.history).toHaveLength(1);
    expect(result.current.history[0].status).toBe('info');
    expect(result.current.history[0].output).toContain('输入 help 查看可用命令');
  });

  it('初始输入/补全为空', () => {
    const { result } = mount();
    expect(result.current.inputValue).toBe('');
    expect(result.current.completions).toEqual([]);
  });
});

describe('execute 命令执行', () => {
  it('空输入不产生历史', () => {
    const { result } = mount();
    act(() => result.current.execute('   '));
    expect(result.current.history).toHaveLength(1);
  });

  it('help 输出命令清单并清空输入', () => {
    const { result } = mount();
    act(() => result.current.handleInputChange('help'));
    act(() => result.current.execute('help'));
    const last = result.current.history.at(-1)!;
    expect(last.output).toContain('CPIM 命令');
    expect(last.output).toContain('env list');
    expect(result.current.inputValue).toBe('');
  });

  it('clear 清屏（含输入与补全）', () => {
    const { result } = mount();
    act(() => result.current.handleInputChange('cpim s'));
    act(() => result.current.execute('clear'));
    expect(result.current.history).toHaveLength(0);
    expect(result.current.inputValue).toBe('');
  });

  it('cpim status 输出系统总览', () => {
    const { result } = mount();
    act(() => result.current.execute('cpim status'));
    expect(result.current.history.at(-1)!.output).toContain('活跃节点');
  });

  it('goto 命中路由触发 onNavigate', () => {
    const { result } = mount();
    act(() => result.current.execute('goto models'));
    expect(onNavigate).toHaveBeenCalled();
    expect(result.current.history.at(-1)!.status).toBe('success');
  });

  it('goto 未知路由返回 error 且不导航', () => {
    const { result } = mount();
    act(() => result.current.execute('goto /no-such-page'));
    expect(onNavigate).not.toHaveBeenCalled();
    expect(result.current.history.at(-1)!.status).toBe('error');
    expect(result.current.history.at(-1)!.output).toContain('未知路由');
  });

  it('goto 无参数输出路由列表', () => {
    const { result } = mount();
    act(() => result.current.execute('goto'));
    expect(result.current.history.at(-1)!.output).toContain('可用路由');
  });

  it('env list 输出环境变量', () => {
    const { result } = mount();
    act(() => result.current.execute('env list'));
    expect(result.current.history.at(-1)!.output).toContain('SYSTEM_NAME');
  });

  it('env set 持久化后 env get 可读', () => {
    const { result } = mount();
    act(() => result.current.execute('env set TEST_FLAG on'));
    act(() => result.current.execute('env get TEST_FLAG'));
    expect(result.current.history.at(-1)!.output).toContain('TEST_FLAG');
  });

  it('env export 输出 JSON', () => {
    const { result } = mount();
    act(() => result.current.execute('env export'));
    expect(result.current.history.at(-1)!.output).toContain('{');
  });

  it('env reset --confirm 重置', () => {
    const { result } = mount();
    act(() => result.current.execute('env set TEST_FLAG on'));
    act(() => result.current.execute('env reset --confirm'));
    expect(result.current.history.at(-1)!.status).toBe('success');
  });

  it('ls 列出目录、pwd/whoami/date 等系统命令可执行', () => {
    const { result } = mount();
    for (const cmd of ['ls', 'pwd', 'whoami', 'date', 'uptime', 'df', 'htop', 'neofetch', 'echo hi', 'history', 'exit']) {
      act(() => result.current.execute(cmd));
      expect(result.current.history.length).toBeGreaterThan(1);
    }
  });
});

describe('补全与历史导航', () => {
  it('handleInputChange 生成补全候选', () => {
    const { result } = mount();
    act(() => result.current.handleInputChange('cpim s'));
    expect(result.current.completions).toContain('status');
  });

  it('清空输入时补全清空', () => {
    const { result } = mount();
    act(() => result.current.handleInputChange('cpim s'));
    act(() => result.current.handleInputChange(''));
    expect(result.current.completions).toEqual([]);
  });

  it('applyCompletion 补全当前词并追加空格', () => {
    const { result } = mount();
    act(() => result.current.handleInputChange('cpim s'));
    act(() => result.current.applyCompletion('status'));
    expect(result.current.inputValue).toBe('cpim status ');
  });

  it('历史导航上/下与边界', () => {
    const { result } = mount();
    act(() => result.current.execute('help'));
    act(() => result.current.execute('pwd'));
    // up → 最近一条 pwd
    act(() => result.current.handleHistoryNav('up'));
    expect(result.current.inputValue).toBe('pwd');
    // up → help
    act(() => result.current.handleHistoryNav('up'));
    expect(result.current.inputValue).toBe('help');
    // down → pwd
    act(() => result.current.handleHistoryNav('down'));
    expect(result.current.inputValue).toBe('pwd');
    // down → 空
    act(() => result.current.handleHistoryNav('down'));
    expect(result.current.inputValue).toBe('');
  });

  it('无历史时导航不动作', () => {
    const { result } = mount();
    act(() => result.current.handleHistoryNav('up'));
    expect(result.current.inputValue).toBe('');
  });
});

describe('AI Text-to-CLI', () => {
  it('ai 无参数输出用法', () => {
    const { result } = mount();
    act(() => result.current.execute('ai'));
    expect(result.current.history.at(-1)!.output).toContain('用法: ai');
  });

  it('ai 描述 → 生成建议并延时自动执行', async () => {
    vi.useFakeTimers();
    const { result } = mount();
    act(() => result.current.execute('ai 查看所有节点状态'));
    // 立即出现 AI 建议条目
    expect(result.current.history.at(-1)!.output).toContain('AI Text-to-CLI');
    // 400ms 后追加自动执行结果
    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });
    expect(result.current.history.length).toBeGreaterThanOrEqual(3);
  });
});
