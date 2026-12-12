/**
 * @file: components-FamilyModelSettings.test.tsx
 * @description: FamilyModelSettings 组件测试 — 8 位家人模型卡（展开/模型切换→store）/连接诊断状态机（缺 Key 失败与
 *   ollama 全通过）/密钥管理（configuredModels 联动 + 无配置模型时 addModel 承接 Key）/总览统计/导出配置/搜索过滤
 *   ；fetchOllamaModels 空转桩隔离网络，并断言挂载 effect 仅跑一次（依赖收敛修复后无重入）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[model-settings],[component],[zustand],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { FamilyModelSettings } from '../components/FamilyModelSettings';
import { useFamilySettingsSlice } from '../store/family-settings-slice';
import { useFamilyMemberSlice } from '../store';
import { BUILTIN_PROVIDERS, useProviderSlice } from '@yyc3-deepstack/store/provider-slice';
import type { ConfiguredModel } from '@yyc3-deepstack/core/types';
import { DEFAULT_MODEL_ASSIGNMENTS } from '../components/shared';

/** fetchOllamaModels 空转桩 — jsdom 无 Ollama 服务，隔离网络；同时用调用数断言挂载 effect 仅跑一次 */
const noopFetchOllama = vi.fn(async () => []);

/** 恢复 slices 默认种子（模块级 zustand 单例 → setState 手动重置；assignments 必须重置为默认，
 *  否则跨用例泄漏前序用例的模型切换结果） */
function resetSlices() {
  useFamilySettingsSlice.setState({
    voiceProfiles: [], voiceConversations: [], commMessages: [],
    uiConfig: useFamilySettingsSlice.getState().uiConfig,
    modelAssignments: DEFAULT_MODEL_ASSIGNMENTS.map((a) => ({ ...a })),
    providerKeys: {}, musicWorks: [],
  });
  const seeded = useFamilyMemberSlice.getState();
  useFamilyMemberSlice.setState({ members: seeded.members });
  useProviderSlice.setState({
    providers: BUILTIN_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    configuredModels: [], ollamaModels: [], ollamaLoading: false, ollamaError: null,
    activeModelId: null, testingIds: [],
    // 空转桩替换真实 action：源码已修复（effect 依赖收敛为稳定的 fetchOllamaModels 引用，
    // 不再依赖整个 providerSlice → ollamaLoading set 不会再触发 effect 重入死循环），
    // 此处仅隔离 jsdom 下的真实网络请求。
    fetchOllamaModels: noopFetchOllama,
  });
  noopFetchOllama.mockClear();
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  localStorage.clear();
  resetSlices();
  cleanup();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 展开指定家人的模型卡（shortName → 卡片头按钮） */
function expandCard(shortName: string) {
  fireEvent.click(screen.getByText(shortName).closest('button') as HTMLButtonElement);
}

describe('FamilyModelSettings', () => {
  it('默认家人模型 tab：标题/接入统计/8 张成员卡/搜索框', () => {
    render(<FamilyModelSettings />);
    expect(screen.getByText('AI Family 大模型控制中心')).toBeTruthy();
    expect(screen.getByText('为每位家人注入生命力 - 独立模型绑定 & 语音赋能')).toBeTruthy();
    // 接入：ollama 恒计入（无 key）→ 1/3
    expect(screen.getByText('1/3 接入')).toBeTruthy();
    expect(screen.getByText('0/8 已测通')).toBeTruthy();
    expect(screen.getByText('导出配置')).toBeTruthy();
    // 8 位家人卡片（shortName）
    for (const n of ['千行', '万物', '先知', '伯乐', '天枢', '守护', '宗师', '灵韵']) {
      expect(screen.getByText(n)).toBeTruthy();
    }
    expect(screen.getByPlaceholderText('搜索家人...')).toBeTruthy();
    // 修复后：挂载 effect 依赖收敛为稳定的 fetchOllamaModels 引用 → 仅跑一次；
    // tab 切换触发重渲染也不重入
    expect(noopFetchOllama).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('总览'));
    fireEvent.click(screen.getByText('家人模型'));
    expect(noopFetchOllama).toHaveBeenCalledTimes(1);
  });

  it('搜索过滤：宗师 → 仅 1 张卡片', () => {
    render(<FamilyModelSettings />);
    fireEvent.change(screen.getByPlaceholderText('搜索家人...'), { target: { value: '宗师' } });
    expect(screen.getByText('宗师')).toBeTruthy();
    expect(screen.queryByText('千行')).toBeNull();
    // 英文标题同样命中（Master）
    fireEvent.change(screen.getByPlaceholderText('搜索家人...'), { target: { value: '' } });
    fireEvent.change(screen.getByPlaceholderText('搜索家人...'), { target: { value: 'Meta' } });
    expect(screen.getByText('天枢')).toBeTruthy();
    expect(screen.queryByText('宗师')).toBeNull();
  });

  it('展开成员卡：职能定位/服务商分组/模型切换写入 store', () => {
    render(<FamilyModelSettings />);
    expandCard('千行');
    expect(screen.getByText('职能定位')).toBeTruthy();
    expect(screen.getByText('语义理解与意图识别')).toBeTruthy();
    // 服务商分组（label 来自 provider slice；卡片头部 provider 徽标同文 → 多处）
    expect(screen.getAllByText('Z.ai (智谱)').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('DeepSeek').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('Ollama (本地)').length).toBeGreaterThanOrEqual(1);
    // 当前模型 glm-4-plus；切换到 deepseek-chat（模型名同时出现在当前模型展示位 → 取按钮）
    const modelBtn = screen.getAllByText('deepseek-chat')
      .map((el) => el.closest('button'))
      .find(Boolean) as HTMLButtonElement;
    fireEvent.click(modelBtn);
    const assignment = useFamilySettingsSlice.getState().modelAssignments.find((a) => a.memberId === 'navigator');
    expect(assignment?.providerId).toBe('deepseek');
    expect(assignment?.modelId).toBe('deepseek-chat');
    // 连接测试/语音预览按钮存在
    expect(screen.getByText('连接测试')).toBeTruthy();
    expect(screen.getByText('语音预览')).toBeTruthy();
  });

  it('连接诊断（缺 zhipu Key）：第一步即失败 → 诊断失败 + 修复建议', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    render(<FamilyModelSettings />);
    expandCard('千行');
    fireEvent.click(screen.getByText('连接测试'));
    // 「诊断中...」为瞬态（同步被首个 step 覆盖）→ 断言首步进度
    expect(screen.getByText(/API Key 检查\.\.\./)).toBeTruthy();
    // 每步 300 + 0.5*400 = 500ms；step1 失败即 break
    await advance(700);
    expect(screen.getByText('诊断失败')).toBeTruthy();
    expect(screen.getByText(/❌ API Key 检查: 缺少 zhipu API Key/)).toBeTruthy();
    expect(screen.getByText(/请在「密钥管理」标签页配置对应 API Key/)).toBeTruthy();
    // 头部已测通计数不变（失败不算）
    expect(screen.getByText('0/8 已测通')).toBeTruthy();
  });

  it('连接诊断（ollama 宗师）：4 步全通过 → 全部通过 (350ms) + 诊断详情', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    vi.spyOn(Math, 'random').mockReturnValue(0.9); // 全部 ok；推理延迟 80+0.9*300=350ms
    render(<FamilyModelSettings />);
    expandCard('宗师');
    fireEvent.click(screen.getByText('连接测试'));
    // 4 步 × (300 + 0.9*400 = 660ms)
    await advance(4000);
    expect(screen.getByText(/全部通过 \(350ms\)/)).toBeTruthy();
    expect(screen.getByText('诊断详情')).toBeTruthy();
    expect(screen.getByText(/✅ API Key 检查: 本地模型无需 API Key/)).toBeTruthy();
    expect(screen.getByText(/✅ 推理响应测试/)).toBeTruthy();
    // 头部已测通计数 +1
    expect(screen.getByText('1/8 已测通')).toBeTruthy();
    // 语音预览：jsdom 无 speechSynthesis → 早退无异常
    fireEvent.click(screen.getByText('语音预览'));
  });

  it('密钥管理：ollama 之外的服务商列出输入框；有 configuredModel 时输入生效并计入接入', () => {
    useProviderSlice.setState({
      configuredModels: [{
        id: 'cm-zhipu-1', providerId: 'zhipu', providerLabel: 'Z.ai (智谱)', model: 'glm-4-plus',
        apiKey: '', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', createdAt: 0, lastUsed: null, status: 'unchecked',
      } as ConfiguredModel],
    });
    render(<FamilyModelSettings />);
    fireEvent.click(screen.getByText('密钥管理'));
    expect(screen.getByText('API 密钥管理')).toBeTruthy();
    expect(screen.getByText('密钥仅存储在本地 localStorage')).toBeTruthy();
    // zhipu 与 deepseek 各一行（ollama 排除）
    const zhipuInput = screen.getByPlaceholderText('输入 Z.ai (智谱) API Key...') as HTMLInputElement;
    expect(screen.getByPlaceholderText('输入 DeepSeek API Key...')).toBeTruthy();
    fireEvent.change(zhipuInput, { target: { value: 'sk-test-123456' } });
    expect(zhipuInput.value).toBe('sk-test-123456');
    // configuredModels 同步
    expect(useProviderSlice.getState().configuredModels[0].apiKey).toBe('sk-test-123456');
    // 头部接入计数 2/3（ollama + zhipu）
    expect(screen.getByText('2/3 接入')).toBeTruthy();
  });

  it('密钥管理：无 configuredModel 的服务商输入经 addModel 承接不丢失', () => {
    render(<FamilyModelSettings />);
    fireEvent.click(screen.getByText('密钥管理'));
    const deepseekInput = screen.getByPlaceholderText('输入 DeepSeek API Key...') as HTMLInputElement;
    fireEvent.change(deepseekInput, { target: { value: 'sk-orphan' } });
    // 修复后：无 configuredModel 时走 addModel（以该服务商首个内置模型）新建条目承接 Key，
    // 输入不再被静默丢弃（受控 input 回显 apiKeys 派生值）
    expect(deepseekInput.value).toBe('sk-orphan');
    const cms = useProviderSlice.getState().configuredModels;
    expect(cms).toHaveLength(1);
    expect(cms[0].providerId).toBe('deepseek');
    expect(cms[0].model).toBe('deepseek-chat'); // BUILTIN_PROVIDERS deepseek models[0]
    expect(cms[0].apiKey).toBe('sk-orphan');
    // 头部接入计数：ollama（恒计入）+ deepseek（新承接到 Key）→ 2/3
    expect(screen.getByText('2/3 接入')).toBeTruthy();
  });

  it('总览 tab：统计卡/家人→模型分配一览/一键测通按钮', () => {
    render(<FamilyModelSettings />);
    fireEvent.click(screen.getByText('总览'));
    // 修复后：统计卡 label 乱码（U+FFFD）已清理为「AI 提供商」
    expect(screen.getByText('AI 提供商')).toBeTruthy();
    expect(screen.queryByText(/AI 提\uFFFD/)).toBeNull();
    expect(screen.getByText('可用模型')).toBeTruthy();
    expect(screen.getByText('密钥配置')).toBeTruthy();
    expect(screen.getByText('测试通过')).toBeTruthy();
    expect(screen.getByText(/模型分配一览/)).toBeTruthy();
    // 8 行分配表
    expect(screen.getByText('语义理解与意图识别')).toBeTruthy();
    expect(screen.getByText('安全分析与威胁检测')).toBeTruthy();
    expect(screen.getByText('一键测通全部家人')).toBeTruthy();
  });

  it('导出配置：Blob→a.download 链路', () => {
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:cfg'), configurable: true, writable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(), configurable: true, writable: true,
    });
    render(<FamilyModelSettings />);
    fireEvent.click(screen.getByText('导出配置'));
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect((URL as unknown as { createObjectURL: () => string }).createObjectURL).toHaveBeenCalled();
  });
});
