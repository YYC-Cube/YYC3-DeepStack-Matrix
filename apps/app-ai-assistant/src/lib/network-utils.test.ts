/**
 * network-utils 补测(此前 18.5%):URL 推导/配置存取/WebRTC IP/接口检测/WS+HTTP 连通测试
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_NETWORK_CONFIG,
  generateWsUrl,
  getLocalIP,
  getNetworkInterfaces,
  loadNetworkConfig,
  resetNetworkConfig,
  saveNetworkConfig,
  testHTTPConnection,
  testWebSocketConnection,
} from './network-utils'
import type { NetworkConfig } from '../types'

/* ---------- 纯函数与配置存取 ---------- */

describe('generateWsUrl / DEFAULT_NETWORK_CONFIG', () => {
  it('按 ws://address:port/ws 拼接', () => {
    expect(generateWsUrl('10.0.0.2', '3113')).toBe('ws://10.0.0.2:3113/ws')
  })

  it('默认配置 wsUrl 与 serverAddress+port 内部一致', () => {
    expect(DEFAULT_NETWORK_CONFIG.wsUrl).toBe(
      generateWsUrl(DEFAULT_NETWORK_CONFIG.serverAddress, DEFAULT_NETWORK_CONFIG.port),
    )
    expect(DEFAULT_NETWORK_CONFIG.mode).toBe('auto')
    expect(DEFAULT_NETWORK_CONFIG.nasAddress).toContain(':9898')
  })
})

describe('网络配置 localStorage 存取', () => {
  beforeEach(() => {
    resetNetworkConfig()
  })

  it('无存储时返回默认配置副本(改副本不动默认)', () => {
    const c = loadNetworkConfig()
    expect(c).toEqual(DEFAULT_NETWORK_CONFIG)
    c.serverAddress = 'x'
    expect(DEFAULT_NETWORK_CONFIG.serverAddress).not.toBe('x')
  })

  it('save→load 往返(部分字段合并保留默认)', () => {
    const patch = { serverAddress: '10.1.2.3', port: '9999' } as Partial<NetworkConfig>
    saveNetworkConfig({ ...loadNetworkConfig(), ...patch } as NetworkConfig)
    const loaded = loadNetworkConfig()
    expect(loaded.serverAddress).toBe('10.1.2.3')
    expect(loaded.port).toBe('9999')
    expect(loaded.mode).toBe('auto') // 未覆盖字段回落默认
  })

  it('存储损坏 JSON → 回落默认不抛', () => {
    localStorage.setItem('network_config', '{broken json')
    expect(loadNetworkConfig()).toEqual(DEFAULT_NETWORK_CONFIG)
  })

  it('reset 清存储并返回默认副本', () => {
    saveNetworkConfig({ ...DEFAULT_NETWORK_CONFIG, serverAddress: '1.1.1.1' })
    const after = resetNetworkConfig()
    expect(after.serverAddress).toBe(DEFAULT_NETWORK_CONFIG.serverAddress)
    expect(localStorage.getItem('network_config')).toBeNull()
  })
})

/* ---------- WebRTC 本机 IP ---------- */

class FakePC {
  static sdp: string | null = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\nc=IN IP4 192.168.1.7\r\n'
  static explode = false
  createDataChannel(): void {}
  async createOffer(): Promise<{ sdp: string | null }> {
    if (FakePC.explode) throw new Error('no webrtc')
    return { sdp: FakePC.sdp }
  }
  async setLocalDescription(): Promise<void> {}
  close(): void {}
}

describe('getLocalIP(WebRTC)', () => {
  beforeEach(() => {
    FakePC.sdp = 'c=IN IP4 192.168.1.7\r\n'
    FakePC.explode = false
    vi.stubGlobal('RTCPeerConnection', FakePC)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('从 SDP 提取候选 IP', async () => {
    await expect(getLocalIP()).resolves.toBe('192.168.1.7')
  })

  it('sdp 为 null → 127.0.0.1', async () => {
    FakePC.sdp = null
    await expect(getLocalIP()).resolves.toBe('127.0.0.1')
  })

  it('候选为 0.0.0.0 视为无效 → 127.0.0.1', async () => {
    FakePC.sdp = 'c=IN IP4 0.0.0.0\r\n'
    await expect(getLocalIP()).resolves.toBe('127.0.0.1')
  })

  it('WebRTC 不可用(构造即炸) → 127.0.0.1', async () => {
    vi.stubGlobal(
      'RTCPeerConnection',
      class {
        constructor() {
          throw new Error('unsupported')
        }
      },
    )
    await expect(getLocalIP()).resolves.toBe('127.0.0.1')
  })
})

/* ---------- 接口检测 ---------- */

describe('getNetworkInterfaces', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('4g 生效类型 → wlan0/WiFi,有真实 IP 时补 lo0', async () => {
    vi.stubGlobal('RTCPeerConnection', FakePC)
    Object.defineProperty(navigator, 'connection', {
      value: { effectiveType: '4g' },
      configurable: true,
    })
    const ifs = await getNetworkInterfaces()
    expect(ifs[0]).toMatchObject({ name: 'wlan0', type: 'WiFi', ip: '192.168.1.7', status: 'active' })
    expect(ifs.some((i) => i.name === 'lo0' && i.type === 'Loopback')).toBe(true)
  })

  it('无 connection API → en0/有线以太网', async () => {
    vi.stubGlobal('RTCPeerConnection', FakePC)
    Object.defineProperty(navigator, 'connection', { value: undefined, configurable: true })
    const ifs = await getNetworkInterfaces()
    expect(ifs[0].name).toBe('en0')
    expect(ifs[0].type).toBe('有线以太网')
  })

  it('离线(navigator.onLine=false) → inactive', async () => {
    vi.stubGlobal('RTCPeerConnection', FakePC)
    Object.defineProperty(navigator, 'connection', { value: undefined, configurable: true })
    const original = navigator.onLine
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
    try {
      const ifs = await getNetworkInterfaces()
      expect(ifs[0].status).toBe('inactive')
    } finally {
      Object.defineProperty(navigator, 'onLine', { value: original, configurable: true })
    }
  })

  it('回环 IP(127.0.0.1)时不追加 lo0', async () => {
    FakePC.sdp = null
    vi.stubGlobal('RTCPeerConnection', FakePC)
    Object.defineProperty(navigator, 'connection', { value: undefined, configurable: true })
    const ifs = await getNetworkInterfaces()
    expect(ifs).toHaveLength(1)
  })
})

/* ---------- WebSocket 连通测试 ---------- */

class FakeWS {
  static instances: FakeWS[] = []
  static explode = false
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  onclose: ((ev: { reason?: string }) => void) | null = null
  closed = false
  constructor(public url: string) {
    FakeWS.instances.push(this)
    if (FakeWS.explode) throw new Error('bad url')
  }
  close(): void {
    this.closed = true
  }
}

describe('testWebSocketConnection', () => {
  beforeEach(() => {
    FakeWS.instances = []
    FakeWS.explode = false
    vi.stubGlobal('WebSocket', FakeWS)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('onopen → 成功+延迟+主动关闭', async () => {
    const p = testWebSocketConnection('ws://h:1/ws')
    const ws = FakeWS.instances[0]
    ws.onopen?.()
    const r = await p
    expect(r.success).toBe(true)
    expect(r.latency).toBeGreaterThanOrEqual(0)
    expect(ws.closed).toBe(true)
  })

  it('onerror → 失败「连接被拒绝」', async () => {
    const p = testWebSocketConnection('ws://h:1/ws')
    FakeWS.instances[0].onerror?.()
    const r = await p
    expect(r.success).toBe(false)
    expect(r.error).toBe('连接被拒绝')
  })

  it('onclose 带原因 → 透传原因', async () => {
    const p = testWebSocketConnection('ws://h:1/ws')
    FakeWS.instances[0].onclose?.({ reason: '服务重启' })
    const r = await p
    expect(r.success).toBe(false)
    expect(r.error).toBe('服务重启')
  })

  it('onclose 无原因 → 兜底文案', async () => {
    const p = testWebSocketConnection('ws://h:1/ws')
    FakeWS.instances[0].onclose?.({})
    expect((await p).error).toBe('连接已关闭')
  })

  it('超时 → 失败「连接超时」且 latency=timeoutMs', async () => {
    const r = await testWebSocketConnection('ws://h:1/ws', 30)
    expect(r.success).toBe(false)
    expect(r.error).toBe('连接超时')
    expect(r.latency).toBe(30)
  })

  it('构造即抛 → 失败「网络不可达」', async () => {
    FakeWS.explode = true
    const r = await testWebSocketConnection('ws://h:1/ws')
    expect(r.success).toBe(false)
    expect(r.error).toBe('bad url')
  })
})

/* ---------- HTTP 连通测试 ---------- */

describe('testHTTPConnection', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fetch 成功 → success+latency,且为 HEAD/no-cors/带 signal', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true })
    vi.stubGlobal('fetch', fetchMock)
    const r = await testHTTPConnection('http://h:2/health')
    expect(r.success).toBe(true)
    expect(r.error).toBeUndefined()
    const [url, opts] = fetchMock.mock.calls[0]
    expect(url).toBe('http://h:2/health')
    expect(opts.method).toBe('HEAD')
    expect(opts.mode).toBe('no-cors')
    expect(opts.signal).toBeInstanceOf(AbortSignal)
  })

  it('AbortError → 「连接超时」', async () => {
    const abortErr = new Error('aborted')
    abortErr.name = 'AbortError'
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abortErr))
    const r = await testHTTPConnection('http://h:2/health')
    expect(r.success).toBe(false)
    expect(r.error).toBe('连接超时')
  })

  it('普通网络错误 → 「网络不可达」', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')))
    const r = await testHTTPConnection('http://h:2/health')
    expect(r.success).toBe(false)
    expect(r.error).toBe('网络不可达')
  })
})
