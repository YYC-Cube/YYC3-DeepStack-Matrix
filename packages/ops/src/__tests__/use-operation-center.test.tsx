/**
 * @file: use-operation-center.test.tsx
 * @description: useOperationCenter hook 深测 — 分类/日志筛选搜索/executeAction 成败与身份回填/模板 CRUD 与运行（fake timers 全链路）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[use-operation-center],[hook],[fake-timers],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from './rtl';
import { toast } from 'sonner';
import { useOperationCenter } from '../hooks/useOperationCenter';

/** 裸渲染探针：hook 返回值挂到外部变量（无 renderHook 依赖，复制试点模板写法） */
function probeHook<T>(useHook: () => T): { current: T } {
  const ref: { current: T } = { current: undefined as unknown as T };
  function Probe() {
    ref.current = useHook();
    return null;
  }
  render(<Probe />);
  return ref;
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useOperationCenter', () => {
  it('初始状态：5 分类 / 12 快捷操作 / 3 模板 / 12 日志，loaded 标记', async () => {
    const h = probeHook(useOperationCenter);
    expect(h.current.categories).toHaveLength(5);
    expect(h.current.activeCategory).toBe('all');
    expect(h.current.actions).toHaveLength(12);
    expect(h.current.allActions).toHaveLength(12);
    expect(h.current.templates).toHaveLength(3);
    expect(h.current.allLogs).toHaveLength(12);
    // usePersistedList 的 IDB 加载在 jsdom 下降级为空 → loaded=true
    await act(async () => {});
    expect(h.current.templatesLoaded).toBe(true);
    expect(h.current.logsLoaded).toBe(true);
  });

  it('分类筛选：切换 node 后 actions 只剩 3 项，日志默认不受分类影响', () => {
    const h = probeHook(useOperationCenter);
    act(() => { h.current.setActiveCategory('node'); });
    expect(h.current.activeCategory).toBe('node');
    expect(h.current.actions).toHaveLength(3);
    expect(h.current.actions.every((a) => a.category === 'node')).toBe(true);
    expect(h.current.logs).toHaveLength(12); // logFilter=all 时日志不筛选
  });

  it('byCategory 过滤 + 搜索命中 action/user（大小写不敏感）', () => {
    const h = probeHook(useOperationCenter);
    act(() => {
      h.current.setActiveCategory('model');
      h.current.setLogFilter('byCategory');
    });
    expect(h.current.logs.every((l) => l.category === 'model')).toBe(true);

    act(() => { h.current.setLogFilter('all'); });
    act(() => { h.current.setSearchQuery('DEV_YANG'); }); // 用户名大写命中小写数据
    expect(h.current.logs.length).toBeGreaterThan(0);
    expect(h.current.logs.every((l) => l.user.toLowerCase().includes('dev_yang'))).toBe(true);

    act(() => { h.current.setSearchQuery('不存在的关键词xyz'); });
    expect(h.current.logs).toHaveLength(0);
  });

  it('executeAction 成功链路：running → success → 日志身份回填 → 3s 后重置 pending', async () => {
    localStorage.setItem('yyc3_session', JSON.stringify({ user: { email: 'op@yyc3.local' } }));
    const successSpy = vi.spyOn(toast, 'success');
    // 第一次 random 控制执行延时，第二次 >0.15 → success
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    const h = probeHook(useOperationCenter);
    let promise!: Promise<void>;
    act(() => { promise = h.current.executeAction('qa1'); });
    expect(h.current.isExecuting).toBe('qa1');
    expect(h.current.allActions.find((a) => a.id === 'qa1')?.status).toBe('running');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
      await promise;
    });
    expect(h.current.isExecuting).toBeNull();
    const qa1 = h.current.allActions.find((a) => a.id === 'qa1')!;
    expect(qa1.status).toBe('success');
    expect(successSpy).toHaveBeenCalledWith('重启节点 执行成功');
    // 新日志：身份来自会话邮箱而非硬编码 admin
    const newest = h.current.allLogs[0];
    expect(newest.action).toBe('重启节点');
    expect(newest.user).toBe('op@yyc3.local');
    expect(newest.status).toBe('success');

    // 3s 后状态重置 pending
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
    expect(h.current.allActions.find((a) => a.id === 'qa1')?.status).toBe('pending');
  });

  it('executeAction 失败链路：toast.error + 日志 failed', async () => {
    const errorSpy = vi.spyOn(toast, 'error');
    vi.spyOn(Math, 'random').mockReturnValue(0.1); // <0.15 → failed

    const h = probeHook(useOperationCenter);
    let promise!: Promise<void>;
    act(() => { promise = h.current.executeAction('qa2'); });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
      await promise;
    });
    expect(h.current.allActions.find((a) => a.id === 'qa2')?.status).toBe('failed');
    expect(errorSpy).toHaveBeenCalledWith('部署模型 执行失败', { description: '请检查日志获取详情' });
    expect(h.current.allLogs[0].status).toBe('failed');
  });

  it('未知 actionId 直接返回，不改变状态', async () => {
    const h = probeHook(useOperationCenter);
    await act(async () => { await h.current.executeAction('no-such'); });
    expect(h.current.isExecuting).toBeNull();
    expect(h.current.allLogs).toHaveLength(12);
  });

  it('runTemplate：lastUsed 更新 + 每步落一条 [模板名] 步骤日志（身份来自会话）', async () => {
    // 修复后（治理覆盖率战役 #2）：模板步骤日志身份与 executeAction 一致，取自 getCurrentOperator
    localStorage.setItem('yyc3_session', JSON.stringify({ user: { email: 'tpl-runner@yyc3.local' } }));
    const infoSpy = vi.spyOn(toast, 'info');
    const successSpy = vi.spyOn(toast, 'success');
    const h = probeHook(useOperationCenter);
    const before = h.current.templates.find((t) => t.id === 'tpl1')!;

    let promise!: Promise<void>;
    act(() => { promise = h.current.runTemplate('tpl1'); });
    await act(async () => {
      // 5 步 × 800ms
      await vi.advanceTimersByTimeAsync(4200);
      await promise;
    });

    expect(infoSpy).toHaveBeenCalledWith('正在执行模板：模型部署标准流程', { description: '共 5 步' });
    expect(successSpy).toHaveBeenCalledWith('模板「模型部署标准流程」执行完成');
    expect(h.current.templates.find((t) => t.id === 'tpl1')!.lastUsed).toBeGreaterThan(before.lastUsed ?? 0);
    const tplLogs = h.current.allLogs.filter((l) => l.id.startsWith('log-tpl'));
    expect(tplLogs).toHaveLength(5);
    expect(tplLogs[0].action).toBe('[模型部署标准流程] 切换流量'); // prepend → 最新步骤在最前
    expect(tplLogs[4].action).toBe('[模型部署标准流程] 选择目标节点');
    expect(tplLogs.every((l) => l.category === 'model' && l.status === 'success')).toBe(true);
    // 回归：不再硬编码 admin，每条步骤日志身份均来自会话邮箱
    expect(tplLogs.every((l) => l.user === 'tpl-runner@yyc3.local')).toBe(true);
    expect(tplLogs.some((l) => l.user === 'admin')).toBe(false);
  });

  it('runTemplate 未知模板 no-op', async () => {
    const h = probeHook(useOperationCenter);
    await act(async () => { await h.current.runTemplate('nope'); });
    expect(h.current.allLogs).toHaveLength(12);
  });

  it('addTemplate / deleteTemplate：列表增删 + toast', () => {
    const successSpy = vi.spyOn(toast, 'success');
    const infoSpy = vi.spyOn(toast, 'info');
    const h = probeHook(useOperationCenter);

    act(() => {
      h.current.addTemplate('巡检', '每日巡检', 'system', ['步骤 A', '步骤 B']);
    });
    expect(h.current.templates).toHaveLength(4);
    const added = h.current.templates.find((t) => t.name === '巡检')!;
    expect(added.id.startsWith('tpl')).toBe(true);
    expect(added.steps).toEqual(['步骤 A', '步骤 B']);
    expect(successSpy).toHaveBeenCalledWith('模板「巡检」已创建');

    act(() => { h.current.deleteTemplate(added.id); });
    expect(h.current.templates).toHaveLength(3);
    expect(infoSpy).toHaveBeenCalledWith('模板已删除');
  });

  it('getCurrentOperator 三分支：ghost 优先 / 会话邮箱 / 解析失败回退 unknown', async () => {
    const h = probeHook(useOperationCenter);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);

    localStorage.setItem('yyc3_ghost', '1');
    let p!: Promise<void>;
    act(() => { p = h.current.executeAction('qa3'); });
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); await p; });
    expect(h.current.allLogs[0].user).toBe('ghost@yyc3.local');

    // 非法 JSON → unknown
    localStorage.removeItem('yyc3_ghost');
    localStorage.setItem('yyc3_session', '{broken json');
    act(() => { p = h.current.executeAction('qa3'); });
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); await p; });
    expect(h.current.allLogs[0].user).toBe('unknown');

    // 会话无 email → unknown
    localStorage.setItem('yyc3_session', JSON.stringify({ user: {} }));
    act(() => { p = h.current.executeAction('qa3'); });
    await act(async () => { await vi.advanceTimersByTimeAsync(4000); await p; });
    expect(h.current.allLogs[0].user).toBe('unknown');
  });
});
