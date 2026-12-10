/**
 * @file: bridge-client-batch8.test.ts
 * @description: 批次 8 — bridge-client 全客户端双模式：Electron 桥接委托 + Web 降级（45 分支）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[bridge],[coverage]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  appControlClient,
  databaseClient,
  dialogClient,
  fileSystemClient,
  getBridgeAPI,
  isElectron,
  notificationClient,
  shellClient,
  systemMonitorClient,
} from '../lib/bridge-client'

function makeBridge() {
  return {
    fileSystem: {
      readFile: vi.fn(async () => 'content'),
      writeFile: vi.fn(async () => {}),
      deleteFile: vi.fn(async () => {}),
      exists: vi.fn(async () => true),
      listDirectory: vi.fn(async () => [{ name: 'a' }]),
      getFileInfo: vi.fn(async () => ({ size: 1 })),
      createDirectory: vi.fn(async () => {}),
      copyFile: vi.fn(async () => {}),
      moveFile: vi.fn(async () => {}),
    },
    database: {
      execute: vi.fn(async () => ({ rowsAffected: 1 })),
      query: vi.fn(async () => ({ rows: [] })),
      backup: vi.fn(async () => {}),
      restore: vi.fn(async () => {}),
      migrate: vi.fn(async () => {}),
    },
    systemMonitor: {
      getCPUInfo: vi.fn(async () => ({ model: 'M4', speed: 3, usage: 10, cores: 10, loadAverage: [0, 0, 0] })),
      getMemoryInfo: vi.fn(async () => ({ total: 1, free: 1, used: 0, usage: 0 })),
      getDiskInfo: vi.fn(async () => [{ fs: '/', size: 1 }]),
      getNetworkInfo: vi.fn(async () => [{ name: 'en0' }]),
      getProcesses: vi.fn(async () => [{ pid: 1 }]),
    },
    appControl: {
      getVersion: vi.fn(async () => '9.9.9'),
      getPath: vi.fn(async () => '/app'),
      getConfig: vi.fn(async () => ({ name: 'desktop' })),
      restart: vi.fn(async () => {}),
      quit: vi.fn(async () => {}),
    },
    dialog: {
      showOpenDialog: vi.fn(async () => ['/p']),
      showSaveDialog: vi.fn(async () => '/s'),
      showMessage: vi.fn(async () => 1),
    },
    shell: {
      openExternal: vi.fn(async () => {}),
      openPath: vi.fn(async () => {}),
      execute: vi.fn(async () => 'out'),
    },
    notification: {
      show: vi.fn(async () => 'sent'),
      getPermission: vi.fn(async () => 'granted'),
      requestPermission: vi.fn(async () => 'granted'),
    },
  }
}

type Bridge = ReturnType<typeof makeBridge>

function installBridge(bridge?: Bridge): void {
  ;(window as unknown as Record<string, unknown>).yyc3 = bridge ?? makeBridge()
}

function removeBridge(): void {
  delete (window as unknown as Record<string, unknown>).yyc3
}

beforeEach(() => removeBridge())
afterEach(() => {
  removeBridge()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('isElectron / getBridgeAPI', () => {
  it('无桥接：isElectron false，getBridgeAPI 返回 null 并告警', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(isElectron()).toBe(false)
    expect(getBridgeAPI()).toBeNull()
    expect(warn).toHaveBeenCalled()
  })

  it('有桥接：isElectron true，getBridgeAPI 返回同一对象', () => {
    const bridge = makeBridge()
    installBridge(bridge)
    expect(isElectron()).toBe(true)
    expect(getBridgeAPI()).toBe(bridge)
  })
})

describe('Web 降级模式（无桥接）', () => {
  it('文件系统：读写删抛错，exists=false，list=[]', async () => {
    await expect(fileSystemClient.readFile('/x')).rejects.toThrow('File system not available')
    await expect(fileSystemClient.writeFile('/x', 'd')).rejects.toThrow('File system not available')
    await expect(fileSystemClient.deleteFile('/x')).rejects.toThrow('File system not available')
    await expect(fileSystemClient.createDirectory('/x')).rejects.toThrow('File system not available')
    await expect(fileSystemClient.copyFile('/a', '/b')).rejects.toThrow('File system not available')
    await expect(fileSystemClient.moveFile('/a', '/b')).rejects.toThrow('File system not available')
    await expect(fileSystemClient.getFileInfo('/x')).rejects.toThrow('File system not available')
    expect(await fileSystemClient.exists('/x')).toBe(false)
    expect(await fileSystemClient.listDirectory('/x')).toEqual([])
  })

  it('数据库：全部操作抛错', async () => {
    await expect(databaseClient.execute('select 1')).rejects.toThrow('Database not available')
    await expect(databaseClient.query('select 1')).rejects.toThrow('Database not available')
    await expect(databaseClient.backup('/b')).rejects.toThrow('Database not available')
    await expect(databaseClient.restore('/b')).rejects.toThrow('Database not available')
    await expect(databaseClient.migrate()).rejects.toThrow('Database not available')
  })

  it('系统监控：返回零值形状', async () => {
    expect(await systemMonitorClient.getCPUInfo()).toMatchObject({ model: 'Unknown', cores: 0 })
    expect(await systemMonitorClient.getMemoryInfo()).toMatchObject({ total: 0, used: 0 })
    expect(await systemMonitorClient.getDiskInfo()).toEqual([])
    expect(await systemMonitorClient.getNetworkInfo()).toEqual([])
    expect(await systemMonitorClient.getProcesses()).toEqual([])
  })

  it('应用控制：版本 web、路径空、默认配置；restart/quit 走浏览器动作', async () => {
    expect(await appControlClient.getVersion()).toBe('web')
    expect(await appControlClient.getPath('userData')).toBe('')
    expect(await appControlClient.getConfig()).toMatchObject({ version: 'web', isPackaged: false })

    const reload = vi.fn()
    vi.stubGlobal('window', { ...window, location: { reload }, close: vi.fn() })
    await appControlClient.restart()
    expect(reload).toHaveBeenCalled()
  })

  it('对话框：打开/保存抛错；消息对话框 alert 并返回 0', async () => {
    await expect(dialogClient.showOpenDialog({} as never)).rejects.toThrow('Dialog not available')
    await expect(dialogClient.showSaveDialog({} as never)).rejects.toThrow('Dialog not available')
    const alertSpy = vi.fn()
    vi.stubGlobal('alert', alertSpy)
    expect(await dialogClient.showMessage({ message: 'hi' } as never)).toBe(0)
    expect(alertSpy).toHaveBeenCalledWith('hi')
  })

  it('Shell：openExternal 走 window.open；openPath/execute 抛错', async () => {
    const open = vi.fn()
    vi.stubGlobal('window', { ...window, location: { reload: vi.fn() }, open, close: vi.fn() })
    await shellClient.openExternal('https://example.com')
    expect(open).toHaveBeenCalledWith('https://example.com', '_blank')
    await expect(shellClient.openPath('/p')).rejects.toThrow('Shell not available')
    await expect(shellClient.execute('ls')).rejects.toThrow('Shell not available')
  })

  it('通知：无 Notification 权限拒绝/不支持；有权限发送成功；构造抛错返回 failed', async () => {
    vi.stubGlobal('Notification', undefined)
    expect(await notificationClient.show({ title: 't' })).toBe('denied')
    expect(await notificationClient.getPermission()).toBe('unsupported')
    expect(await notificationClient.requestPermission()).toBe('unsupported')

    const ctor = vi.fn()
    class FakeNotification {
      static permission = 'granted'
      static requestPermission = vi.fn(async () => 'granted')
      constructor(...args: unknown[]) {
        ctor(...args)
      }
    }
    vi.stubGlobal('Notification', FakeNotification)
    expect(await notificationClient.show({ title: 't', body: 'b' })).toBe('sent')
    expect(ctor).toHaveBeenCalled()
    expect(await notificationClient.getPermission()).toBe('granted')
    expect(await notificationClient.requestPermission()).toBe('granted')

    class ThrowingNotification {
      static permission = 'granted'
      static requestPermission = vi.fn(async () => 'granted')
      constructor() {
        throw new Error('boom')
      }
    }
    vi.stubGlobal('Notification', ThrowingNotification)
    expect(await notificationClient.show({ title: 't' })).toBe('failed')
  })
})

describe('Electron 桥接模式（有桥接）', () => {
  it('全部客户端委托到桥接并透传参数', async () => {
    const bridge = makeBridge()
    installBridge(bridge)

    expect(await fileSystemClient.readFile('/x', 'utf-8')).toBe('content')
    expect(bridge.fileSystem.readFile).toHaveBeenCalledWith('/x', { encoding: 'utf-8' })
    await fileSystemClient.writeFile('/x', 'data')
    await fileSystemClient.deleteFile('/x')
    expect(await fileSystemClient.exists('/x')).toBe(true)
    expect(await fileSystemClient.listDirectory('/x', true)).toEqual([{ name: 'a' }])
    expect(bridge.fileSystem.listDirectory).toHaveBeenCalledWith('/x', { recursive: true })
    expect(await fileSystemClient.getFileInfo('/x')).toEqual({ size: 1 })
    await fileSystemClient.createDirectory('/x')
    await fileSystemClient.copyFile('/a', '/b')
    await fileSystemClient.moveFile('/a', '/b')

    expect(await databaseClient.execute('sql', [1])).toEqual({ rowsAffected: 1 })
    expect(await databaseClient.query('sql')).toEqual({ rows: [] })
    await databaseClient.backup('/b')
    await databaseClient.restore('/b')
    await databaseClient.migrate()

    expect((await systemMonitorClient.getCPUInfo()).model).toBe('M4')
    expect((await systemMonitorClient.getMemoryInfo()).total).toBe(1)
    expect(await systemMonitorClient.getDiskInfo()).toHaveLength(1)
    expect(await systemMonitorClient.getNetworkInfo()).toHaveLength(1)
    expect(await systemMonitorClient.getProcesses()).toHaveLength(1)

    expect(await appControlClient.getVersion()).toBe('9.9.9')
    expect(await appControlClient.getPath('userData')).toBe('/app')
    expect(await appControlClient.getConfig()).toEqual({ name: 'desktop' })
    await appControlClient.restart()
    await appControlClient.quit()

    expect(await dialogClient.showOpenDialog({} as never)).toEqual(['/p'])
    expect(await dialogClient.showSaveDialog({} as never)).toBe('/s')
    expect(await dialogClient.showMessage({ message: 'm' } as never)).toBe(1)

    await shellClient.openExternal('https://x')
    await shellClient.openPath('/p')
    expect(await shellClient.execute('ls', ['-a'])).toBe('out')
    expect(bridge.shell.execute).toHaveBeenCalledWith('ls', ['-a'])

    expect(await notificationClient.show({ title: 't' })).toBe('sent')
    expect(await notificationClient.getPermission()).toBe('granted')
    expect(await notificationClient.requestPermission()).toBe('granted')
  })
})
