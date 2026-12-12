/**
 * @file: service-connection-test.test.tsx
 * @description: ServiceConnectionTest 集成测 — 全链路测试（fetch/WebSocket 双打桩）/AI 401 认证失败链路/DB 探测/CORS 代理配置/环境检测面板
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-12
 * @status: active
 * @tags: [ops],[service-connection-test],[integration],[network-stub],[test]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from './rtl';
import { toast } from 'sonner';
import { BUILTIN_PROVIDERS, useProviderSlice } from '@yyc3-deepstack/store/provider-slice';
import { useDbConnSlice } from '@yyc3-deepstack/store/db-conn-slice';
import { useUIPrefsSlice } from '@yyc3-deepstack/store/ui-prefs-slice';
import { ServiceConnectionTest } from '../ServiceConnectionTest';

// ── fetch 打桩：路由 /api/tags(200)、chat(200)、chat/completions(OPTIONS 200 → POST 401)、外网(200)、内网(快速失败) ──
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  const method = (init?.method ?? 'GET').toUpperCase();
  if (url.includes('/api/tags')) {
    return new Response(JSON.stringify({ models: [{ name: 'qwen2.5:7b' }] }), { status: 200 });
  }
  if (url.includes('/api/chat')) {
    return new Response(JSON.stringify({ message: { content: 'pong' } }), { status: 200 });
  }
  if (url.includes('chat/completions')) {
    if (method === 'OPTIONS' || method === 'GET') {
      return new Response('ok', { status: 200 });
    }
    // 带 Authorization 的认证探测 → 401 失败链路；无 Key 的代理探测 → 200 成功链路
    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (headers['Authorization']) {
      return new Response(JSON.stringify({ error: { message: 'Unauthorized' } }), { status: 401 });
    }
    return new Response(JSON.stringify({ choices: [] }), { status: 200 });
  }
  if (url.startsWith('http://192.168.1.1') || url.startsWith('http://10.0.0.1')) {
    // 内网网关：快速拒绝（errorType=network → skip 分支）
    throw new TypeError('Failed to fetch');
  }
  // 百度/Google/TCP 探测等 → 立即 200
  return new Response('ok', { status: 200 });
});

// ── WebSocket 打桩：异步触发 onerror（连接失败路径）──
class FakeWebSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(_url: string) {
    queueMicrotask(() => { this.onerror?.(); });
  }
  close() { this.onclose?.(); }
}

beforeEach(() => {
  cleanup();
  localStorage.clear();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('WebSocket', FakeWebSocket);
  fetchMock.mockClear();
  useProviderSlice.setState({
    providers: BUILTIN_PROVIDERS.map((p) => ({ ...p, models: [...p.models] })),
    configuredModels: [],
    ollamaModels: [],
    ollamaLoading: false,
    ollamaError: null,
    activeModelId: null,
    testingIds: [],
  });
  useDbConnSlice.setState({ connections: [], sqlHistory: [] });
  useUIPrefsSlice.setState({ connectionTestResults: [], corsProxyUrl: '' });
  vi.spyOn(toast, 'info').mockReturnValue(1);
  vi.spyOn(toast, 'success').mockReturnValue(1);
  vi.spyOn(toast, 'error').mockReturnValue(1);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ServiceConnectionTest 集成', () => {
  it('空闲态：标题/统计全 0/快捷单项按钮（本地+云服务商）/空态提示/环境检测（本地部署徽标）/诊断参考', () => {
    const { container } = render(<ServiceConnectionTest />);
    expect(container.querySelector('h2')?.textContent).toBe('全链路服务连接测试');
    expect(container.textContent).toContain('YYC³ Cloud Intelli-Matrix · AI / DB / WS / Network 全方位诊断');
    // 快捷按钮：网络连通性 / WebSocket / Ollama(本地) / Z.ai / DeepSeek（云前 4）
    expect(screen.getByText('网络连通性')).toBeTruthy();
    expect(screen.getByText('WebSocket')).toBeTruthy();
    expect(screen.getByText('Ollama (本地)')).toBeTruthy();
    expect(screen.getByText('Z.ai (智谱)')).toBeTruthy();
    // 空态提示含服务商标计数
    expect(container.textContent).toContain('将测试: 3 个 AI 服务商 · 0 个数据库 · WebSocket · 网络连通性');
    // 环境检测（jsdom localhost → 本地部署徽标）
    expect(container.textContent).toContain('本地部署');
    expect(container.textContent).toContain('OLLAMA_ORIGINS');
    // 诊断参考
    expect(container.textContent).toContain('CORS 跨域问题');
    expect(container.textContent).toContain('本地部署拓扑');
  });

  it('一键全部测试：网络/WS/3 服务商探测全部入列，统计卡联动', async () => {
    const { container } = render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText('一键全部测试'));

    // 结果逐步出现：网络 + WS + 3 服务商（无已配置模型 → 全量探测）= 5
    await waitFor(() => {
      expect(container.textContent).toContain('测试结果 (5)');
    }, { timeout: 8000 });
    // WS 失败（打桩 onerror）
    expect(container.textContent).toContain('WebSocket (ws://localhost:3113/ws)');
    expect(container.textContent).toContain('失败');
    // 统计卡
    expect(container.textContent).toContain('测试项');
    // toast 汇总（5 项：0 通过 / 4 警告 / 1 失败 之类的组合）
    expect(vi.mocked(toast.success).mock.calls.some((c) => String(c[0]).includes('测试完成'))).toBe(true);
  });

  it('已配置模型 401：认证失败步骤 + 建议 + overall fail', async () => {
    useProviderSlice.setState({
      configuredModels: [{
        id: 'cm-z', providerId: 'zhipu', providerLabel: 'Z.ai (智谱)',
        model: 'glm-4-flash', baseUrl: 'https://open.bigmodel.cn/api/coding/paas/v4',
        apiKey: 'bad-key', status: 'unchecked',
      } as never],
    });
    const { container } = render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText('一键全部测试'));

    await waitFor(() => {
      expect(container.textContent).toContain('Z.ai (智谱) / glm-4-flash');
    }, { timeout: 8000 });

    // 展开结果卡查看步骤
    fireEvent.click(screen.getByText('Z.ai (智谱) / glm-4-flash'));
    await waitFor(() => {
      // 「API Key 认证」同时命中步骤行与诊断参考卡 → ≥2 处
      expect(screen.getAllByText('API Key 认证').length).toBeGreaterThanOrEqual(2);
    });
    expect(screen.getByText('API Key 无效或已过期')).toBeTruthy();
    expect(screen.getByText(/请检查 Z\.ai \(智谱\) 的 API Key 是否正确/)).toBeTruthy();
    expect(screen.getByText('网络可达性')).toBeTruthy();
    expect(screen.getByText('CORS 跨域检测')).toBeTruthy();

    // 回归（治理覆盖率战役 #3）：authType=api-key 的服务商同样走 Bearer 头（死分支已合并）
    const authCall = fetchMock.mock.calls.find(
      ([u, init]) => String(u).includes('chat/completions') && (init?.method ?? 'GET').toUpperCase() === 'POST',
    );
    const authHeaders = ((authCall?.[1]?.headers ?? {}) as Record<string, string>);
    expect(authHeaders['Authorization']).toBe('Bearer bad-key');
  });

  it('DB 连接测试：浏览器限制说明 + TCP/REST 端口探测 + 方案建议', async () => {
    useDbConnSlice.setState({
      connections: [{
        id: 'db-1', name: '本地 PG', type: 'postgresql', host: '127.0.0.1', port: 5432,
        database: 'yyc3', username: 'postgres', password: '', status: 'disconnected',
      } as never],
    });
    const { container } = render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText('一键全部测试'));

    await waitFor(() => {
      expect(container.textContent).toContain('本地 PG (postgresql)');
    }, { timeout: 8000 });

    fireEvent.click(screen.getByText('本地 PG (postgresql)'));
    await waitFor(() => {
      expect(screen.getByText('浏览器限制检测')).toBeTruthy();
    });
    expect(screen.getByText(/浏览器无法直接建立 TCP\/Socket 连接/)).toBeTruthy();
    expect(screen.getByText('TCP 端口探测 (no-cors)')).toBeTruthy();
    expect(screen.getByText(/数据库直连方案/)).toBeTruthy();
  });

  it('DB 分支矩阵：sqlite 警告说明 / redis 跳过 HTTP 探测', async () => {
    useDbConnSlice.setState({
      connections: [
        { id: 'db-s', name: '本地库', type: 'sqlite', host: 'local', port: 0, database: '', username: '', password: '', status: 'disconnected' },
        { id: 'db-r', name: '缓存库', type: 'redis', host: '127.0.0.1', port: 6379, database: '0', username: '', password: '', status: 'disconnected' },
      ] as never,
    });
    const { container } = render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText('一键全部测试'));
    await waitFor(() => {
      expect(container.textContent).toContain('本地库 (sqlite)');
    }, { timeout: 8000 });

    fireEvent.click(container.textContent!.includes('本地库 (sqlite)') ? screen.getByText('本地库 (sqlite)') : container);
    await waitFor(() => {
      expect(screen.getByText('SQLite 检测')).toBeTruthy();
    });
    expect(screen.getByText(/嵌入式文件数据库/)).toBeTruthy();

    // redis 卡
    fireEvent.click(screen.getByText('缓存库 (redis)'));
    await waitFor(() => {
      expect(screen.getByText('HTTP 接口探测')).toBeTruthy();
    });
    expect(screen.getByText(/Redis 默认无 HTTP 接口/)).toBeTruthy();
  });

  it('CORS 代理已配置：云服务商走代理通道分支', async () => {
    useUIPrefsSlice.setState({ corsProxyUrl: 'http://127.0.0.1:8010' });
    const { container } = render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText('一键全部测试'));
    await waitFor(() => {
      expect(container.textContent).toContain('测试结果 (');
    }, { timeout: 8000 });

    // 展开第一个云服务商结果（Z.ai，模型名取自内置注册表首个模型）
    const zhipuModel = useProviderSlice.getState().providers.find((p) => p.id === 'zhipu')!.models[0];
    fireEvent.click(screen.getByText(`Z.ai (智谱) / ${zhipuModel}`));
    await waitFor(() => {
      expect(screen.getByText('CORS 代理通道')).toBeTruthy();
    });
    expect(screen.getByText(/代理转发成功/)).toBeTruthy();
  });

  it('结果卡展开/收起切换 + 清空结果', async () => {
    const { container } = render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText('一键全部测试'));
    await waitFor(() => {
      expect(container.textContent).toContain('测试结果 (');
    }, { timeout: 8000 });

    // 展开第一条（网络连通性）— 快捷按钮与结果卡同名，取最后一次出现的（结果卡标题）
    const nameEls = screen.getAllByText('网络连通性');
    fireEvent.click(nameEls[nameEls.length - 1]);
    await waitFor(() => {
      expect(screen.getByText('浏览器网络状态')).toBeTruthy();
    });
    expect(screen.getByText('navigator.onLine = true')).toBeTruthy();

    // 清空
    fireEvent.click(screen.getByText('清空'));
    expect(useUIPrefsSlice.getState().connectionTestResults).toEqual([]);
    expect(screen.getByText('点击「一键全部测试」开始诊断')).toBeTruthy();
  });

  it('CORS 代理面板：输入写入 slice，清除按钮出现', () => {
    const { container } = render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText('CORS 代理').closest('button')!);
    expect(container.textContent).toContain('CORS 代理配置');
    const input = screen.getByPlaceholderText('http://localhost:8080');
    fireEvent.change(input, { target: { value: 'http://127.0.0.1:8010' } });
    expect(useUIPrefsSlice.getState().corsProxyUrl).toBe('http://127.0.0.1:8010');
    expect(container.textContent).toContain('npx cors-anywhere');
  });

  it('单项快速测试：网络连通性按钮入列一条结果', async () => {
    const { container } = render(<ServiceConnectionTest />);
    fireEvent.click(screen.getByText('网络连通性'));
    await waitFor(() => {
      expect(container.textContent).toContain('测试结果 (1)');
    }, { timeout: 8000 });
    expect(container.textContent).toContain('网络连通性');
  });
});
