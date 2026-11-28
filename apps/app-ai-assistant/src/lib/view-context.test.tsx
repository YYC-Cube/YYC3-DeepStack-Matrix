/**
 * view-context 补测(此前 0%):Context 定义/默认值/Provider 传导
 * 规则:需要 ViewContext/WebSocketContext 的组件必须从本文件导入,不得从 Layout.tsx
 */
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { useContext } from 'react'
import { ViewContext, WebSocketContext } from './view-context'
import type { ViewState, WebSocketDataState } from '../types'

function makeWsState(): WebSocketDataState {
  return {
    connectionState: 'connected',
    reconnectCount: 0,
    lastSyncTime: '2026-11-29T00:00:00Z',
    liveQPS: 42,
    qpsTrend: 'up',
    liveLatency: 12,
    latencyTrend: 'stable',
    activeNodes: '3',
    gpuUtil: '55%',
    tokenThroughput: '1.2k/s',
    storageUsed: '40%',
    nodes: [],
    throughputHistory: [],
    alerts: [],
    manualReconnect: () => {},
    clearAlerts: () => {},
  }
}

const VIEW_FIXTURE: ViewState = {
  breakpoint: 'lg',
  isMobile: false,
  isTablet: false,
  isDesktop: true,
  width: 1280,
  isTouch: false,
}

function WsProbe(): React.ReactElement {
  const v = useContext(WebSocketContext)
  return <span>{v ? `qps:${v.liveQPS}` : 'no-ws'}</span>
}

function ViewProbe(): React.ReactElement {
  const v = useContext(ViewContext)
  return <span>{v ? `bp:${v.breakpoint}` : 'no-view'}</span>
}

describe('view-context', () => {
  it('未包 Provider 时默认 null(容错缺省)', () => {
    const ws = render(<WsProbe />)
    expect(ws.container.textContent).toBe('no-ws')
    const view = render(<ViewProbe />)
    expect(view.container.textContent).toBe('no-view')
  })

  it('WebSocketContext.Provider 值传导到 useContext 消费者', () => {
    const { container } = render(
      <WebSocketContext.Provider value={makeWsState()}>
        <WsProbe />
      </WebSocketContext.Provider>,
    )
    expect(container.textContent).toBe('qps:42')
  })

  it('ViewContext.Provider 值传导到 useContext 消费者', () => {
    const { container } = render(
      <ViewContext.Provider value={VIEW_FIXTURE}>
        <ViewProbe />
      </ViewContext.Provider>,
    )
    expect(container.textContent).toBe('bp:lg')
  })

  it('导出的两个都是合法 React Context 对象(带 Provider/Consumer)', () => {
    for (const ctx of [WebSocketContext, ViewContext]) {
      expect(ctx).toBeTruthy()
      expect(typeof ctx.Provider).toBe('object')
      expect(typeof ctx.Consumer).toBe('object')
    }
  })
})
