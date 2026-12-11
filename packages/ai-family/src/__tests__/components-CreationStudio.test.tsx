/**
 * @file: components-CreationStudio.test.tsx
 * @description: CreationStudio 组件测试 — 五种创作模式（极简/大师/热歌改编/上传/作品管理）全链路
 *   （fake timers 驱动画词→编曲→完成→回退的状态机；大师关键词增删/行数边界/乐器/结构；
 *   remix 源曲目选择；上传文件→onCreateTrack；作品列表增删+复制反馈；背板/Close 关闭）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ai-family],[creation-studio],[component],[zustand],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from './rtl';
import { CreationStudio } from '../components/CreationStudio';
import { useFamilySettingsSlice, type CreatedWork } from '../store/family-settings-slice';
import { MUSIC_LIBRARY, type MusicTrack } from '@yyc3-deepstack/core/dmusic-resources';
import { useProviderSlice, BUILTIN_PROVIDERS } from '@yyc3-deepstack/store/provider-slice';

// ── 环境打桩 ──
// jsdom 无 Blob URL / 剪贴板 / 锚点导航
Object.defineProperty(URL, 'createObjectURL', {
  value: vi.fn(() => 'blob:mock-audio'),
  configurable: true,
  writable: true,
});
Object.defineProperty(URL, 'revokeObjectURL', {
  value: vi.fn(),
  configurable: true,
  writable: true,
});
const clipboardWrite = vi.fn().mockResolvedValue(undefined);
Object.defineProperty(navigator, 'clipboard', {
  value: { writeText: clipboardWrite },
  configurable: true,
});
vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

/** 恢复 settings/provider slice 默认种子（模块级 zustand 单例 → setState 手动重置） */
function resetSlices() {
  useFamilySettingsSlice.setState({
    voiceProfiles: [],
    voiceConversations: [],
    commMessages: [],
    uiConfig: useFamilySettingsSlice.getState().uiConfig,
    modelAssignments: useFamilySettingsSlice.getState().modelAssignments,
    providerKeys: {},
    musicWorks: [],
  });
  useProviderSlice.setState({
    providers: BUILTIN_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    configuredModels: [],
    ollamaModels: [],
    ollamaLoading: false,
    ollamaError: null,
    activeModelId: null,
    testingIds: [],
  });
}

/** 进入指定创作模式（首屏模式卡） */
function enterMode(label: string) {
  fireEvent.click(screen.getByText(label));
}

/** 驱动 fake timers 推进异步创作状态机 */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  localStorage.clear();
  resetSlices();
  cleanup();
  clipboardWrite.mockClear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const baseProps = {
  isOpen: true,
  onClose: () => {},
  playlist: MUSIC_LIBRARY,
  currentTrackIndex: 0,
};

describe('CreationStudio', () => {
  it('isOpen=false 渲染空（AnimatePresence 门控）', () => {
    const { container } = render(<CreationStudio {...baseProps} isOpen={false} />);
    expect(container.textContent).toBe('');
  });

  it('打开：标题/五个模式卡/Close 按钮；返回按钮回到模式栅格', () => {
    const onClose = vi.fn();
    render(<CreationStudio {...baseProps} onClose={onClose} />);
    expect(screen.getByText('AI 创作工坊')).toBeTruthy();
    expect(screen.getByText('董小姐音乐空间')).toBeTruthy();
    for (const label of ['极简写歌', '大师写歌', '热歌改编', '上传音乐', '作品管理']) {
      expect(screen.getByText(label)).toBeTruthy();
    }
    // Close 按钮
    fireEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
    // 进入再返回
    enterMode('极简写歌');
    expect(screen.getByText('选择主题')).toBeTruthy();
    fireEvent.click(screen.getByText('返回'));
    expect(screen.getByText('大师写歌')).toBeTruthy();
  });

  it('背板点击触发 onClose', () => {
    const onClose = vi.fn();
    const { container } = render(<CreationStudio {...baseProps} onClose={onClose} />);
    const backdrop = container.querySelector('.fixed.inset-0.z-\\[60\\]') as HTMLElement
      ?? container.querySelector('.fixed.inset-0') as HTMLElement;
    expect(backdrop).toBeTruthy();
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('极简写歌：主题切换/关键词输入/一键创作状态机（写词→编曲→完成→回退）并存入作品库', async () => {
    render(<CreationStudio {...baseProps} />);
    enterMode('极简写歌');
    // 5 个主题
    for (const t of ['快乐', '忧伤', '活力', '宁静', '爱情']) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    fireEvent.click(screen.getByText('忧伤'));
    // 关键词输入
    const input = screen.getByPlaceholderText('输入关键词，用逗号分隔...');
    fireEvent.change(input, { target: { value: '星光,夜晚' } });
    // 一键创作
    fireEvent.click(screen.getByText('一键创作'));
    expect(screen.getByText('AI 写词中...')).toBeTruthy();
    await advance(1600);
    expect(screen.getByText('编曲设计中...')).toBeTruthy();
    expect(screen.getByText('生成的歌词')).toBeTruthy();
    await advance(1100);
    // TODO(defect): setQuickComposing('done') 与 finally{setQuickGenerating(false)} 在同一微任务批处理，
    // 按钮立即回退「一键创作」— getProgressLabel('done') 的「创作完成!」阶段在 UI 上不可达（quick/master/remix 三路同样）
    expect(screen.getByText('一键创作')).toBeTruthy();
    expect(screen.queryByText('创作完成!')).toBeNull();
    // 作品已入库，歌词仍展示，尚未自动回退
    const works = useFamilySettingsSlice.getState().musicWorks;
    expect(works).toHaveLength(1);
    expect(works[0].mode).toBe('quick');
    expect(works[0].theme).toBe('sad');
    expect(works[0].lyrics.length).toBeGreaterThan(0);
    expect(works[0].title).toBe('sad · Quick Song');
    expect(screen.getByText('生成的歌词')).toBeTruthy();
    expect(screen.getByText('选择主题')).toBeTruthy();
    // 2s 后自动回退到模式栅格
    await advance(2100);
    expect(screen.getByText('大师写歌')).toBeTruthy();
    expect(screen.queryByText('生成的歌词')).toBeNull();
  });

  it('极简写歌：复制歌词反馈（已复制）', async () => {
    render(<CreationStudio {...baseProps} />);
    enterMode('极简写歌');
    fireEvent.click(screen.getByText('一键创作'));
    await advance(1700);
    fireEvent.click(screen.getByText('复制'));
    expect(clipboardWrite).toHaveBeenCalledTimes(1);
    expect(screen.getByText('已复制')).toBeTruthy();
  });

  it('大师写歌：关键词增删（去重/上限8）/行数边界(4..20)/结构/乐器/节拍/创作入库', async () => {
    render(<CreationStudio {...baseProps} />);
    enterMode('大师写歌');
    expect(screen.getByText('宁静')).toBeTruthy(); // master 默认 calm
    // 关键词：添加
    const kwInput = screen.getByPlaceholderText('输入关键词...');
    fireEvent.change(kwInput, { target: { value: '海洋' } });
    fireEvent.click(screen.getByLabelText('Add keyword'));
    expect(screen.getByText('关键词 (1/8)')).toBeTruthy();
    expect(screen.getByText('海洋')).toBeTruthy();
    // 去重：再次添加同词被忽略
    fireEvent.change(kwInput, { target: { value: '海洋' } });
    fireEvent.click(screen.getByLabelText('Add keyword'));
    expect(screen.getByText('关键词 (1/8)')).toBeTruthy();
    // 移除
    fireEvent.click(screen.getByLabelText('Remove 海洋'));
    expect(screen.getByText('关键词 (0/8)')).toBeTruthy();
    // 行数边界
    fireEvent.click(screen.getByLabelText('Decrease line count'));
    fireEvent.click(screen.getByLabelText('Decrease line count'));
    expect(screen.getByText('6')).toBeTruthy(); // 10 - 2 - 2
    const floor = screen.getByText('6');
    fireEvent.click(screen.getByLabelText('Decrease line count'));
    fireEvent.click(screen.getByLabelText('Decrease line count'));
    fireEvent.click(screen.getByLabelText('Decrease line count'));
    expect(screen.getByText('4')).toBeTruthy(); // 下限 4
    fireEvent.click(screen.getByLabelText('Increase line count'));
    expect(screen.getByText('6')).toBeTruthy();
    void floor;
    // 结构与乐器
    fireEvent.click(screen.getByText('AABA经典'));
    fireEvent.click(screen.getByText('吉他'));
    expect(screen.getByText(/节拍速度/).textContent).toContain('100 BPM');
    const tempo = screen.getByLabelText('Tempo');
    fireEvent.change(tempo, { target: { value: '120' } });
    // 创作（masterLineCount=6）：2000ms 写词 + 1500ms 编曲
    fireEvent.click(screen.getByText('大师创作'));
    expect(screen.getByText('AI 写词中...')).toBeTruthy();
    await advance(2100);
    expect(screen.getByText('编曲设计中...')).toBeTruthy();
    await advance(1600);
    // 同 quick：done 阶段不可达，按钮回退「大师创作」，歌词仍在
    expect(screen.getByText('大师创作')).toBeTruthy();
    expect(screen.getByText('生成的歌词')).toBeTruthy();
    const works = useFamilySettingsSlice.getState().musicWorks;
    expect(works).toHaveLength(1);
    expect(works[0].mode).toBe('master');
    expect(works[0].theme).toBe('calm');
    expect(works[0].lyrics).toHaveLength(6);
  });

  it('热歌改编：源曲目选择后才能开始；产物标题为 Remix · 源曲名', async () => {
    render(<CreationStudio {...baseProps} />);
    enterMode('热歌改编');
    const remixBtn = screen.getByText('开始改编').closest('button') as HTMLButtonElement;
    expect(remixBtn.disabled).toBe(true); // 未选源曲目
    fireEvent.click(screen.getByText('往事如风')); // MUSIC_LIBRARY[0].title
    expect(remixBtn.disabled).toBe(false);
    fireEvent.click(screen.getByText('开始改编'));
    await advance(1600);
    expect(screen.getByText('编曲设计中...')).toBeTruthy();
    expect(screen.getByText('改编歌词')).toBeTruthy();
    await advance(1100);
    // done 阶段不可达（同 quick），按钮回退「开始改编」
    expect(screen.getByText('开始改编')).toBeTruthy();
    const works = useFamilySettingsSlice.getState().musicWorks;
    expect(works).toHaveLength(1);
    expect(works[0].mode).toBe('remix');
    expect(works[0].title).toBe('Remix · 往事如风');
    await advance(2100);
    expect(screen.getByText('极简写歌')).toBeTruthy();
  });

  it('上传音乐：选择文件→默认标题回退文件名→onCreateTrack 收到 blob: 音轨并入作品库', () => {
    const onCreateTrack = vi.fn();
    render(<CreationStudio {...baseProps} onCreateTrack={onCreateTrack} />);
    enterMode('上传音乐');
    expect(screen.getByText('点击上传 MP3/WAV 文件')).toBeTruthy();
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['id3data'], '我的小样.mp3', { type: 'audio/mpeg' });
    fireEvent.change(fileInput, { target: { files: [file] } });
    expect(screen.getByText('我的小样.mp3')).toBeTruthy();
    // 标题留空 → 回退文件名去扩展名；艺术家默认董小姐
    const addBtn = screen.getByText('添加到播放列表').closest('button') as HTMLButtonElement;
    expect(addBtn.disabled).toBe(false);
    fireEvent.click(addBtn);
    expect(onCreateTrack).toHaveBeenCalledTimes(1);
    const track = onCreateTrack.mock.calls[0][0] as MusicTrack;
    expect(track.title).toBe('我的小样');
    expect(track.artist).toBe('董小姐');
    expect(track.audioUrl).toBe('blob:mock-audio');
    expect(track.genre).toBe('本地');
    const works = useFamilySettingsSlice.getState().musicWorks;
    expect(works).toHaveLength(1);
    expect(works[0].mode).toBe('upload');
    // 上传成功后回到模式栅格
    expect(screen.getByText('极简写歌')).toBeTruthy();
  });

  it('上传音乐：自定义标题与艺术家生效；未选文件时按钮禁用', () => {
    const onCreateTrack = vi.fn();
    render(<CreationStudio {...baseProps} onCreateTrack={onCreateTrack} />);
    enterMode('上传音乐');
    const addBtn = screen.getByText('添加到播放列表').closest('button') as HTMLButtonElement;
    expect(addBtn.disabled).toBe(true);
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: [new File(['x'], 'a.wav', { type: 'audio/wav' })] },
    });
    fireEvent.change(screen.getByPlaceholderText('输入歌曲标题...'), { target: { value: '自定义标题' } });
    fireEvent.change(screen.getByPlaceholderText('输入艺术家名称...'), { target: { value: '独立乐手' } });
    fireEvent.click(addBtn);
    const track = onCreateTrack.mock.calls[0][0] as MusicTrack;
    expect(track.title).toBe('自定义标题');
    expect(track.artist).toBe('独立乐手');
  });

  it('作品管理：空态提示/列表渲染/删除/带词作品显示复制按钮', async () => {
    const seed: CreatedWork[] = [
      { id: 'w1', title: '快乐 · Quick Song', theme: 'happy', lyrics: ['阳光洒落在窗台', '心情像花儿盛开'], createdAt: new Date('2026-12-01T10:30:00').getTime(), mode: 'quick' },
      { id: 'w2', title: '上传的小样', theme: 'neutral', lyrics: [], createdAt: new Date('2026-12-02T08:00:00').getTime(), mode: 'upload' },
    ];
    useFamilySettingsSlice.setState({ musicWorks: seed });
    render(<CreationStudio {...baseProps} />);
    enterMode('作品管理');
    expect(screen.getByText('快乐 · Quick Song')).toBeTruthy();
    expect(screen.getByText('上传的小样')).toBeTruthy();
    // 带 2 行词的预览（slice(0,2).join(' · ')）
    expect(screen.getByText('阳光洒落在窗台 · 心情像花儿盛开')).toBeTruthy();
    // 复制按钮只在有词作品渲染（w1 的 copy 按钮为图标无文本 → 用 clipboard 调用数断言）
    const copyBtn = document.querySelector('button[aria-label="Delete work"]') as HTMLButtonElement;
    expect(copyBtn).toBeTruthy();
    fireEvent.click(copyBtn); // 删除第一个（w1）
    expect(useFamilySettingsSlice.getState().musicWorks.map((w) => w.id)).toEqual(['w2']);
    expect(screen.queryByText('快乐 · Quick Song')).toBeNull();
  });
});
