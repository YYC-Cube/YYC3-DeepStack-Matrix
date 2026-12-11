/**
 * @file: intelligence-nav-cd.test.tsx
 * @description: CD 批次 C4a — ai-family-intelligence 全 API + useAIFamilyNav 全交互 + AudioProcessor
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [lib],[hooks],[intelligence],[cd-coverage]
 */
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  executeIntelligenceTask,
  getAllMCPTools,
  getAllSkills,
  getMCPToolByName,
  getSkillById,
  getSkillsByCategory,
  getSkillsByLevel,
  initializeAgentInstances,
  intelligentRoute,
} from '../lib/ai-family-intelligence'
import { useAIFamilyNav } from '../hooks/useAIFamilyNav'
import { AudioProcessor } from '../lib/yyc3-core/multimodal/audio-processor'

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('ai-family-intelligence 注册表', () => {
  it('技能注册表：全量/按 id/按类别/按等级，未知 id undefined', () => {
    const all = getAllSkills()
    expect(all.length).toBeGreaterThan(0)
    expect(getSkillById(all[0].id)?.id).toBe(all[0].id)
    expect(getSkillById('__nope__')).toBeUndefined()

    const byCategory = getSkillsByCategory(all[0].category)
    for (const s of byCategory) expect(s.category).toBe(all[0].category)

    const byLevel = getSkillsByLevel(all[0].level)
    for (const s of byLevel) expect(s.level).toBe(all[0].level)
    expect(getSkillsByLevel('__nope__' as never)).toEqual([])
  })

  it('MCP 工具注册表：全量/按名命中与未命中', () => {
    const tools = getAllMCPTools()
    expect(tools.length).toBeGreaterThan(0)
    expect(getMCPToolByName(tools[0].name)?.name).toBe(tools[0].name)
    expect(getMCPToolByName('__nope__')).toBeUndefined()
  })

  it('initializeAgentInstances：八位家人各配对应类别技能与全量工具', () => {
    const instances = initializeAgentInstances()
    expect(instances).toHaveLength(8)
    const navigator = instances.find((i) => i.member.id === 'navigator')!
    expect(navigator.status).toBe('idle')
    expect(navigator.contextWindow).toBe(8192)
    expect(navigator.tokenUsage).toBe(0)
    expect(navigator.skills.every((s) => s.category === 'nlp')).toBe(true)
    expect(navigator.tools.length).toBe(getAllMCPTools().length)
  })

  it('intelligentRoute：全模式命中 → single_agent；无命中 → voting；复合+长输入 → chain', async () => {
    // analysis 全部命中词 → confidence 1.0 ≥60 → single_agent
    const single = await intelligentRoute('帮我分析统计对比评估这份数据')
    expect(single.recommendedStrategy).toBe('single_agent')
    expect(single.primaryAgent).toBeDefined()
    expect(single.reasoning).toContain('意图识别')
    expect(single.suggestedSkills.length).toBeLessThanOrEqual(3)

    // 无命中词 → 默认 chat_general 0.3 → <60 → voting_aggregation
    const voting = await intelligentRoute('？？？？')
    expect(voting.recommendedStrategy).toBe('voting_aggregation')
    expect(voting.supportingAgents?.map((m) => m.id)).toEqual(['thinker', 'navigator'])

    // 含连接词且长输入 → chain_collaboration
    const chain = await intelligentRoute('帮我分析统计对比评估这份数据，并且给出完整的优化方向与实施步骤清单说明')
    expect(chain.recommendedStrategy).toBe('chain_collaboration')
    expect(chain.supportingAgents?.map((m) => m.id)).toEqual(['thinker', 'prophet'])
  })

  it('executeIntelligenceTask：带 query 输入完成执行并返回结构', async () => {
    const instances = initializeAgentInstances()
    const result = await executeIntelligenceTask({
      id: 'task-1',
      type: 'single_agent',
      agents: [instances[0].member.id],
      participants: [instances[0].member.id],
      leader: instances[0].member.id,
      primaryAgent: instances[0].member,
      input: { query: '系统运行状态如何' },
      context: { sessionId: 's1', history: [], metadata: {} },
    } as never)
    expect(result).toBeDefined()
    expect(typeof result).toBe('object')
  })
})

describe('useAIFamilyNav', () => {
  it('初始：全成员、无选中、推荐列表含全部成员（非推荐态）', () => {
    const { result } = renderHook(() => useAIFamilyNav())
    expect(result.current.allMembers).toHaveLength(8)
    expect(result.current.selectedMember).toBeUndefined()
    expect(result.current.activeScenario).toBeNull()
    expect(result.current.recommendedMembers).toHaveLength(8)
    expect(result.current.recommendedMembers.every((c) => !c.isRecommended)).toBe(true)
    expect(result.current.scenarios.length).toBeGreaterThan(0)
    expect(result.current.collaborationTasks).toEqual([])
  })

  it('搜索关键词：命中 name/expertise 的成员被推荐并带匹配字段', () => {
    const { result } = renderHook(() => useAIFamilyNav())
    const member = result.current.allMembers[0]
    act(() => result.current.setSearchQuery(member.name))
    const top = result.current.recommendedMembers.find((c) => c.member.id === member.id)
    expect(top?.isRecommended).toBe(true)
    expect(top?.recentActivity).toContain('name')
  })

  it('selectMember 选中再点取消；场景联动', () => {
    const { result } = renderHook(() => useAIFamilyNav())
    const memberId = result.current.scenarios[0].memberId
    act(() => result.current.selectMember(memberId))
    expect(result.current.selectedMemberId).toBe(memberId)
    expect(result.current.selectedMember?.id).toBe(memberId)
    expect(result.current.activeScenario).not.toBeNull()
    act(() => result.current.selectMember(memberId))
    expect(result.current.selectedMemberId).toBeNull()
  })

  it('selectScenario 切场景并联动成员；knowledgeResults 随场景+搜索产生', () => {
    const { result } = renderHook(() => useAIFamilyNav())
    const scenario = result.current.scenarios[0].id
    act(() => result.current.selectScenario(scenario))
    expect(result.current.activeScenario).toBe(scenario)
    expect(result.current.scenarioMember?.id).toBe(result.current.scenarios[0].memberId)

    act(() => result.current.setSearchQuery('架构'))
    expect(Array.isArray(result.current.knowledgeResults)).toBe(true)
  })

  it('createCollaborationTask(title, scenario, supporting) 追加任务；clearSelection 清空选择', () => {
    const { result } = renderHook(() => useAIFamilyNav())
    const scenario = result.current.scenarios[0].id
    act(() => {
      result.current.createCollaborationTask('分析任务', scenario, [result.current.scenarios[1].id])
    })
    expect(result.current.collaborationTasks).toHaveLength(1)
    expect(result.current.collaborationTasks[0].title).toBe('分析任务')
    expect(result.current.collaborationTasks[0].scenario).toBe(scenario)
    expect(result.current.collaborationTasks[0].primaryMemberId).toBe(result.current.scenarios[0].memberId)

    act(() => result.current.selectMember(result.current.scenarios[0].memberId))
    act(() => result.current.clearSelection())
    expect(result.current.selectedMemberId).toBeNull()
    expect(result.current.activeScenario).toBeNull()
  })

  it('executeQuickAction 驱动 activeAction 与统计', () => {
    const { result } = renderHook(() => useAIFamilyNav())
    const memberId = result.current.allMembers[0].id
    act(() => {
      result.current.executeQuickAction?.(memberId, 'consult')
    })
    expect(result.current.stats).toBeDefined()
    expect(typeof result.current.stats.totalMembers).toBe('number')
  })
})

describe('AudioProcessor', () => {
  it('transcribe：base64 输入成功解析', async () => {
    const spy = vi.fn(async () => new Response(JSON.stringify({ text: '转录文本', language: 'zh' }), { status: 200 }))
    vi.stubGlobal('fetch', spy)
    const processor = new AudioProcessor({ openaiApiKey: 'k', openaiBaseUrl: 'https://api.example/v1' })
    const result = await processor.transcribe({ data: btoa('audio-bytes'), format: 'wav' } as never)
    expect(result.text).toBe('转录文本')
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.example/v1/audio/transcriptions')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k')
    expect(init.body).toBeInstanceOf(FormData)
  })

  it('transcribe：HTTP 失败抛错', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500, statusText: 'Server Error' })))
    const processor = new AudioProcessor({})
    await expect(processor.transcribe({ data: btoa('x'), format: 'mp3' } as never)).rejects.toThrow('转录失败')
  })

  it('synthesize：成功返回 Buffer 音频与时长估算；失败包装错误', async () => {
    const spy = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]).buffer as ArrayBuffer, { status: 200 }))
    vi.stubGlobal('fetch', spy)
    const processor = new AudioProcessor({})
    const result = await processor.synthesize('hello world', { speed: 1 })
    expect(result.audio.length).toBe(3)
    expect(result.format).toBe('mp3')
    expect(result.duration).toBeGreaterThan(0)

    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 500, statusText: 'Server Error' })))
    await expect(processor.synthesize('x')).rejects.toThrow('语音合成失败')
  })
})
