/**
 * hooks-useAIFamilyNav 测试：成员选择/场景映射/搜索推荐评分/协同任务/快捷操作/统计
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[test],[hooks],[navigation]
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import { renderHook, act } from './rtl';
import { useAIFamilyNav, SCENARIO_LABELS, type AIFamilyScenario } from '../hooks/useAIFamilyNav';

describe('useAIFamilyNav', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('初始状态：8 位家人、无选中、无场景', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    expect(result.current.allMembers).toHaveLength(8);
    expect(result.current.selectedMemberId).toBeNull();
    expect(result.current.activeScenario).toBeNull();
    expect(result.current.scenarioMember).toBeUndefined();
    expect(result.current.selectedMember).toBeUndefined();
    expect(result.current.searchQuery).toBe('');
    expect(result.current.collaborationTasks).toEqual([]);
    expect(result.current.activeAction).toBeNull();
    unmount();
  });

  it('scenarios：8 个场景含中文标签与成员映射', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    expect(result.current.scenarios).toHaveLength(8);
    const analysis = result.current.scenarios.find((s) => s.id === 'analysis')!;
    expect(analysis.zh).toBe('数据分析');
    expect(analysis.memberId).toBe('thinker');
    expect(analysis.member.id).toBe('thinker');
    unmount();
  });

  it('selectMember：设置选中并联动场景；重复选择取反', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    act(() => { result.current.selectMember('prophet'); });
    expect(result.current.selectedMemberId).toBe('prophet');
    expect(result.current.activeScenario).toBe('prediction');
    expect(result.current.scenarioMember!.id).toBe('prophet');

    act(() => { result.current.selectMember('prophet'); });
    expect(result.current.selectedMemberId).toBeNull();
    unmount();
  });

  it('selectMember：未知成员只清空不设置场景', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    act(() => { result.current.selectMember('ghost'); });
    expect(result.current.selectedMemberId).toBe('ghost');
    expect(result.current.selectedMember).toBeUndefined();
    unmount();
  });

  it('selectScenario：场景与成员联动', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    act(() => { result.current.selectScenario('security' as AIFamilyScenario); });
    expect(result.current.activeScenario).toBe('security');
    expect(result.current.selectedMemberId).toBe('sentinel');
    unmount();
  });

  it('无搜索词时 recommendedMembers 全量展示', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    expect(result.current.recommendedMembers).toHaveLength(8);
    expect(result.current.recommendedMembers.every((c) => !c.isRecommended)).toBe(true);
    unmount();
  });

  it('搜索词命中成员名称 → 置顶推荐', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    act(() => { result.current.setSearchQuery('千行'); });
    const cards = result.current.recommendedMembers;
    expect(cards[0]!.member.id).toBe('navigator');
    expect(cards[0]!.isRecommended).toBe(true);
    expect(cards[0]!.recentActivity).toContain('name');
    unmount();
  });

  it('搜索词命中专长 → recentActivity 含 expertise', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    act(() => { result.current.setSearchQuery('意图识别'); });
    const navigatorCard = result.current.recommendedMembers.find((c) => c.member.id === 'navigator');
    expect(navigatorCard!.isRecommended).toBe(true);
    expect(navigatorCard!.recentActivity).toContain('expertise');
    unmount();
  });

  it('知识库联动：搜索词 + 场景激活后返回知识结果', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    expect(result.current.knowledgeResults).toEqual([]); // 未激活场景
    act(() => {
      result.current.setSearchQuery('react');
      result.current.selectScenario('quality' as AIFamilyScenario); // → typescript 分类
    });
    // searchKnowledge 由 core 包提供，正常返回数组（可为空）
    expect(Array.isArray(result.current.knowledgeResults)).toBe(true);
    unmount();
  });

  it('createCollaborationTask：主协作者按场景映射，支持副场景', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    let task!: ReturnType<typeof result.current.createCollaborationTask>;
    act(() => {
      task = result.current.createCollaborationTask('全链路分析', 'analysis' as AIFamilyScenario, ['prediction', 'recommendation']);
    });
    expect(task.primaryMemberId).toBe('thinker');
    expect(task.supportingMemberIds).toEqual(['prophet', 'bolero']);
    expect(task.status).toBe('pending');
    expect(task.id).toMatch(/^task/);
    expect(result.current.collaborationTasks).toHaveLength(1);
    unmount();
  });

  it('executeQuickAction call/chat：选中成员', () => {
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    act(() => { result.current.executeQuickAction('creative', 'call'); });
    expect(result.current.selectedMemberId).toBe('creative');
    expect(result.current.activeAction).toBe('call');
    act(() => { vi.advanceTimersByTime(500); });
    expect(result.current.activeAction).toBeNull();
    unmount();
  });

  it('executeQuickAction consult/collaborate：创建协同任务', () => {
    vi.useFakeTimers();
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    act(() => { result.current.executeQuickAction('prophet', 'consult'); });
    expect(result.current.collaborationTasks).toHaveLength(1);
    expect(result.current.collaborationTasks[0]!.title).toContain('先知');

    act(() => { result.current.executeQuickAction('creative', 'collaborate'); });
    expect(result.current.collaborationTasks).toHaveLength(2);
    expect(result.current.collaborationTasks[0]!.supportingMemberIds).toEqual(['thinker', 'prophet']); // 默认 analysis+prediction
    act(() => { vi.advanceTimersByTime(500); });
    unmount();
  });

  it('clearSelection：清空全部选中状态', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    act(() => {
      result.current.selectScenario('analysis' as AIFamilyScenario);
      result.current.setSearchQuery('x');
    });
    act(() => { result.current.clearSelection(); });
    expect(result.current.selectedMemberId).toBeNull();
    expect(result.current.activeScenario).toBeNull();
    expect(result.current.activeAction).toBeNull();
    unmount();
  });

  it('stats：成员状态与任务计数', () => {
    const { result, unmount } = renderHook(() => useAIFamilyNav());
    act(() => {
      result.current.createCollaborationTask('t1', 'analysis' as AIFamilyScenario);
      result.current.createCollaborationTask('t2', 'prediction' as AIFamilyScenario);
    });
    const stats = result.current.stats;
    expect(stats.totalMembers).toBe(8);
    expect(stats.pendingTasks).toBe(2);
    expect(stats.activeTasks).toBe(0);
    expect(stats.totalContribution).toBeGreaterThan(0);
    unmount();
  });
});

describe('SCENARIO_LABELS', () => {
  it('8 个场景均有中英文与图标', () => {
    const keys = Object.keys(SCENARIO_LABELS) as AIFamilyScenario[];
    expect(keys).toHaveLength(8);
    for (const k of keys) {
      expect(SCENARIO_LABELS[k].zh).toBeTruthy();
      expect(SCENARIO_LABELS[k].en).toBeTruthy();
      expect(SCENARIO_LABELS[k].icon).toBeTruthy();
    }
  });
});
