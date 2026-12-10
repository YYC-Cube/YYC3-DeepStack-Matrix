/**
 * @file: docs-deps-batch11.test.ts
 * @description: 批次 11 — DocsGenerator 五类文档生成/Markdown/HTML + DependencyScanner 扫描/漏洞/评分（21+17 分支）
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[docs],[deps],[coverage]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DocsGenerator } from '../lib/docs-generator'
import { DependencyScanner, createDependencyScanner, getDependencyScanner } from '../lib/dependency-scanner'

beforeEach(() => localStorage.clear())
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('DocsGenerator 五类文档', () => {
  it('API 文档：端点参数/响应段落按有无分支渲染', () => {
    const gen = new DocsGenerator()
    const doc = gen.generateAPIDocument({
      title: 'API 参考',
      version: '1.0.0',
      description: '接口说明',
      endpoints: [
        {
          path: '/users',
          method: 'GET',
          description: '列出用户',
          parameters: [{ name: 'page', type: 'number', required: true, description: '页码' }],
          responses: [{ code: 200, description: '成功' }],
        },
        { path: '/health', method: 'GET', description: '健康检查' },
      ],
    })
    expect(doc.type).toBe('api')
    expect(doc.sections).toHaveLength(3)
    expect(doc.toc.items.length).toBeGreaterThan(0)
    const full = doc.sections[1].content
    expect(full).toContain('| page | number | 是 | 页码 |')
    expect(full).toContain('**200**')
    expect(doc.sections[2].content).not.toContain('### 参数')
  })

  it('用户指南：特性步骤有/无分支', () => {
    const gen = new DocsGenerator()
    const doc = gen.generateUserGuide({
      title: '使用手册',
      version: '1.0.0',
      features: [
        { name: '登录', description: '账号登录', steps: ['输入账号', '点击登录'] },
        { name: '概览', description: '查看概览' },
      ],
    })
    expect(doc.type).toBe('user-guide')
    expect(doc.sections).toHaveLength(4)
    expect(doc.sections[2].content).toContain('1. 输入账号')
    expect(doc.sections[3].content).not.toContain('### 操作步骤')
  })

  it('开发者文档 / 架构文档 / 部署文档可生成', () => {
    const gen = new DocsGenerator()
    const dev = gen.generateDeveloperDocs({
      title: '开发者指南',
      version: '1.0.0',
      modules: [
        { name: 'core', description: '核心模块', functions: [{ name: 'run', signature: 'run(): void', description: '启动' }] },
        { name: 'utils', description: '工具模块' },
      ],
    })
    expect(dev.type).toBe('developer')
    expect(dev.sections[2].content).toContain('run(): void')

    const arch = gen.generateArchitectureDocs({
      title: '架构',
      version: '1.0.0',
      components: [
        { name: 'App', type: 'react', description: '根组件', dependencies: ['Router'] },
        { name: 'Store', type: 'store', description: '状态' },
      ],
    })
    expect(arch.type).toBe('architecture')
    expect(arch.sections.length).toBeGreaterThan(2)

    const deploy = gen.generateDeploymentDocs({
      title: '部署',
      version: '1.0.0',
      environments: [
        { name: '生产', description: '生产环境', steps: ['构建', '发布'] },
        { name: '预发', description: '预发环境', steps: [] },
      ],
    })
    expect(deploy.type).toBe('deployment')
    expect(deploy.sections.length).toBeGreaterThan(1)
  })

  it('toMarkdown 按 order 排序并含目录；toHTML 输出完整结构', () => {
    const gen = new DocsGenerator()
    const doc = gen.generateUserGuide({ title: '手册', version: '2.0.0', features: [] })
    const md = gen.toMarkdown(doc)
    expect(md).toContain('# 手册')
    expect(md).toContain('## 目录')
    expect(md.indexOf('## 简介')).toBeLessThan(md.indexOf('## 快速开始'))

    const html = gen.toHTML(doc)
    expect(html).toContain('<!DOCTYPE html>')
    expect(html).toContain('<title>手册</title>')
    expect(html).toContain('class="toc"')
    expect(html).toContain('</html>')
  })
})

describe('DependencyScanner 扫描', () => {
  it('无 packageJson → 空包列表、良好建议、满分', async () => {
    const scanner = new DependencyScanner()
    const result = await scanner.scan()
    expect(result.packages).toEqual([])
    expect(result.score).toBe(100)
    expect(result.recommendations).toEqual(['依赖状态良好，无需要立即处理的问题'])
    expect(scanner.getLastScanResult()).toEqual(result)
  })

  it('含漏洞/过时包 → 计数、告警建议与扣分', async () => {
    const scanner = new DependencyScanner()
    const result = await scanner.scan({
      dependencies: { lodash: '^4.17.20', axios: '0.21.0', safe: '^1.0.0' },
      devDependencies: { 'node-fetch': '2.6.6', vitest: '^5.0.0' },
    })
    expect(result.packages).toHaveLength(5)
    expect(result.summary.totalPackages).toBe(5)
    expect(result.summary.highVulnerabilities).toBe(3)
    expect(result.summary.outdatedPackages).toBe(3)
    expect(result.recommendations.some((r) => r.includes('[警告]'))).toBe(true)
    expect(result.score).toBeLessThan(100)
  })

  it('安全版本不告警；maxPackages 截断', async () => {
    const safe = new DependencyScanner()
    const safeResult = await safe.scan({ dependencies: { lodash: '^4.17.21', axios: '0.21.1' } })
    expect(safeResult.vulnerabilities).toEqual([])
    expect(safeResult.score).toBe(100)

    const capped = new DependencyScanner({ maxPackages: 1 })
    const cappedResult = await capped.scan({
      dependencies: { a: '1.0.0', b: '1.0.0' },
      devDependencies: { c: '1.0.0' },
    })
    expect(cappedResult.packages.length).toBeLessThanOrEqual(1)
  })

  it('checkPackage：已知漏洞包/未知包；getUpdateRecommendations 与命令生成', () => {
    const scanner = new DependencyScanner()
    const vuln = scanner.checkPackage('lodash', '4.17.20')!
    expect(vuln.outdated).toBe(true)
    expect(vuln.latestVersion).toBe('4.17.21')

    const unknown = scanner.checkPackage('mystery', '1.0.0')!
    expect(unknown.outdated).toBe(false)
    expect(unknown.latestVersion).toBe('1.0.0')

    const recs = scanner.getUpdateRecommendations([
      { ...vuln, deprecated: false },
      { ...unknown, outdated: true, deprecated: true },
    ])
    expect(recs.some((r) => r.includes('过时'))).toBe(true)
    expect(recs.some((r) => r.includes('已废弃'))).toBe(true)
    expect(scanner.getUpdateRecommendations([unknown])).toEqual([])

    const commands = scanner.generateUpdateCommands([vuln, unknown])
    expect(commands[0]).toBe('# 更新所有过时的依赖')
    expect(commands.some((c) => c.includes('pnpm update lodash'))).toBe(true)
    expect(scanner.generateUpdateCommands([unknown])).toEqual([])
    expect(scanner.generateAuditCommands()).toContain('pnpm audit')
  })

  it('持久化：扫描结果写盘并可恢复；坏 JSON 忽略', async () => {
    const scanner = new DependencyScanner()
    await scanner.scan({ dependencies: { lodash: '4.17.20' } })
    expect(localStorage.getItem('yyc3_dependency_scan')).toContain('lodash')

    const restored = new DependencyScanner()
    expect(restored.getLastScanResult()?.summary.totalPackages).toBe(1)

    localStorage.setItem('yyc3_dependency_scan', 'broken{')
    expect(new DependencyScanner().getLastScanResult()).toBeNull()
  })

  it('saveToStorage 异常被吞掉', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const scanner = new DependencyScanner()
    await expect(scanner.scan({ dependencies: { a: '1.0.0' } })).resolves.toBeDefined()
  })

  it('工厂函数：create 新实例、get 单例', () => {
    expect(createDependencyScanner()).not.toBe(createDependencyScanner())
    expect(getDependencyScanner()).toBe(getDependencyScanner())
  })
})
