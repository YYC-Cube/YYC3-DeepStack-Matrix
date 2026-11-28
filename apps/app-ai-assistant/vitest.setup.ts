/**
 * 测试全局装配
 * - fake-indexeddb:yyc3-storage 的 IndexedDB 链在 jsdom 缺失,自动 polyfill
 * - 每用例前清空 localStorage/sessionStorage,保证用例独立
 */
import 'fake-indexeddb/auto'
import { beforeEach } from 'vitest'

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
})

// jsdom 无 SpeechSynthesis:提供极简 polyfill(VoiceProfileManager 降级链依赖)
if (typeof globalThis.speechSynthesis === 'undefined') {
  (globalThis as Record<string, unknown>).speechSynthesis = {
    getVoices: () => [],
    speak: () => {},
    cancel: () => {},
    pause: () => {},
    resume: () => {},
    speaking: false,
    pending: false,
    paused: false,
    onvoiceschanged: null,
    addEventListener: () => {},
    removeEventListener: () => {},
  }
}
if (typeof globalThis.speechSynthesis === 'undefined') {
  (globalThis as Record<string, unknown>).speechSynthesis = {
    getVoices: () => [],
    speak: (u?: { onend?: (() => void) | null }) => {
      // 同步触发 onend,避免 synthesize Promise 挂起超时
      if (u?.onend) setTimeout(() => u.onend?.(), 0)
    },
    cancel: () => {},
    pause: () => {},
    resume: () => {},
    speaking: false,
    pending: false,
    paused: false,
    onvoiceschanged: null,
    addEventListener: () => {},
    removeEventListener: () => {},
  }
}
if (typeof globalThis.SpeechSynthesisUtterance === 'undefined') {
  class SpeechSynthesisUtterance {
    text = ''
    lang = ''
    voice: unknown = null
    volume = 1
    rate = 1
    pitch = 1
    onstart: (() => void) | null = null
    onend: (() => void) | null = null
    onerror: (() => void) | null = null
    constructor(text = '') {
      this.text = text
    }
  }
  // @ts-expect-error 测试环境 polyfill
  globalThis.SpeechSynthesisUtterance = SpeechSynthesisUtterance
}
