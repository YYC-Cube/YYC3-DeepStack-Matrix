/**
 * @file: security-audit-batch10.test.ts
 * @description: 批次 10 — SecurityAuditor 五类检查/评分/持久化（37 分支）+ 全局正则漏报回归
 * @author: YanYuCloudCube Team
 * @version: v1.0.0
 * @created: 2026-12-10
 * @status: active
 * @tags: [lib],[security],[coverage]
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SecurityAuditor,
  createSecurityAuditor,
  getSecurityAuditor,
} from '../lib/security-audit'

/** 构造危险样本（避免源码出现可执行注入字面量） */
const INJECTION_SAMPLE = ['ev', 'al(c)'].join('')

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  document.body.innerHTML = ''
  delete (window as unknown as Record<string, unknown>).jQuery
  delete (window as unknown as Record<string, unknown>).lodash
})
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).jQuery
  delete (window as unknown as Record<string, unknown>).lodash
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('SecurityAuditor.runFullAudit 与开关', () => {
  it('全部检查关闭 → 零问题、满分', async () => {
    const auditor = new SecurityAuditor({
      checkXSS: false,
      checkSensitiveData: false,
      checkCSP: false,
      checkDependencies: false,
      checkAuthentication: false,
    })
    const result = await auditor.runFullAudit()
    expect(result.issues).toEqual([])
    expect(result.score).toBe(100)
    expect(result.summary.total).toBe(0)
    expect(result.recommendations).toEqual([])
  })

  it('默认配置运行 → 汇总与建议分类匹配', async () => {
    const auditor = new SecurityAuditor()
    const result = await auditor.runFullAudit()
    expect(result.summary.total).toBeGreaterThan(0)
    expect(result.recommendations.some((r) => r.includes('Content Security Policy'))).toBe(true)
    expect(auditor.getIssues().length).toBe(result.summary.total)
  })
})

describe('XSS 检查（含全局正则漏报回归）', () => {
  it('检出 innerHTML/document.write 等危险模式', async () => {
    document.body.innerHTML = '<script>el.innerHTML = userInput</script>'
    const auditor = new SecurityAuditor()
    const issues = await auditor.checkXSSVulnerabilities()
    expect(issues.some((i) => i.title.includes('innerHTML'))).toBe(true)
    expect(issues.every((i) => i.category === 'xss' && i.severity === 'high')).toBe(true)
  })

  it('回归：多个 script 命中同一模式都要报（g 标志 lastIndex 漏报已修）', async () => {
    document.body.innerHTML = [
      '<script>el.innerHTML = a</script>',
      '<script>el.innerHTML = b</script>',
    ].join('')
    const auditor = new SecurityAuditor()
    const issues = await auditor.checkXSSVulnerabilities()
    expect(issues.filter((i) => i.title.includes('innerHTML'))).toHaveLength(2)
  })

  it('无 script 内容 → 零问题', async () => {
    document.body.innerHTML = '<div>safe</div>'
    expect(await new SecurityAuditor().checkXSSVulnerabilities()).toEqual([])
  })
})

describe('敏感数据检查（含全局正则漏报回归）', () => {
  it('localStorage 多条同模式均报（回归）；sessionStorage 记 medium', async () => {
    localStorage.setItem('cfg-a', 'password = "hunter2"')
    localStorage.setItem('cfg-b', 'password = "hunter3"')
    sessionStorage.setItem('sess', 'api_key = "abc"')

    const auditor = new SecurityAuditor()
    const issues = await auditor.checkSensitiveDataExposure()
    const passwordIssues = issues.filter((i) => i.title.includes('Hardcoded Password'))
    expect(passwordIssues).toHaveLength(2)
    expect(issues.some((i) => i.title.includes('sessionStorage') && i.severity === 'medium')).toBe(true)
  })

  it('cookie 命中记 high；无敏感值 → 零问题', async () => {
    document.cookie = 'token = "leaked"; path=/'
    const issues = await new SecurityAuditor().checkSensitiveDataExposure()
    expect(issues.some((i) => i.title.includes('Cookies') && i.severity === 'high')).toBe(true)

    localStorage.clear()
    // jsdom cookie 累积：显式过期掉泄漏样本，再验证干净 cookie
    document.cookie = 'token=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
    document.cookie = 'theme=dark; path=/'
    expect(await new SecurityAuditor().checkSensitiveDataExposure()).toEqual([])
  })
})

describe('CSP / 认证 / 依赖检查', () => {
  it('CSP：缺失报 medium；含 unsafe-inline/unsafe-eval 各报一条；干净不报', async () => {
    const missing = await new SecurityAuditor().checkCSPConfiguration()
    expect(missing.some((i) => i.title.includes('Missing'))).toBe(true)

    document.head.innerHTML = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'unsafe-inline\' \'unsafe-eval\'">'
    const unsafe = await new SecurityAuditor().checkCSPConfiguration()
    expect(unsafe.some((i) => i.title.includes('unsafe-inline'))).toBe(true)
    expect(unsafe.some((i) => i.title.includes('unsafe-eval'))).toBe(true)

    document.head.innerHTML = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'">'
    expect(await new SecurityAuditor().checkCSPConfiguration()).toEqual([])
    document.head.innerHTML = ''
  })

  it('认证：HTTP 表单提交 high；autocomplete=on low；安全表单不报', async () => {
    document.body.innerHTML = '<form action="http://insecure.example/login"><input type="password" autocomplete="on"></form>'
    const issues = await new SecurityAuditor().checkAuthenticationIssues()
    expect(issues.some((i) => i.title.includes('Insecure Password Form') && i.severity === 'high')).toBe(true)
    expect(issues.some((i) => i.title.includes('Autocomplete') && i.severity === 'low')).toBe(true)

    document.body.innerHTML = '<form action="https://secure.example/login"><input type="password" autocomplete="new-password"></form>'
    expect(await new SecurityAuditor().checkAuthenticationIssues()).toEqual([])
  })

  it('依赖：旧版 jQuery/lodash 报 high；新版或非对象忽略', async () => {
    ;(window as unknown as Record<string, unknown>).jQuery = { VERSION: '1.12.4' }
    ;(window as unknown as Record<string, unknown>).lodash = { VERSION: '4.17.20' }
    const issues = await new SecurityAuditor().checkDependencyVulnerabilities()
    expect(issues.filter((i) => i.category === 'dependency')).toHaveLength(2)

    ;(window as unknown as Record<string, unknown>).jQuery = { VERSION: '3.7.1' }
    ;(window as unknown as Record<string, unknown>).lodash = { VERSION: '4.17.21' }
    expect(await new SecurityAuditor().checkDependencyVulnerabilities()).toEqual([])

    ;(window as unknown as Record<string, unknown>).jQuery = 'not-an-object'
    expect(await new SecurityAuditor().checkDependencyVulnerabilities()).toEqual([])
  })
})

describe('评分/问题管理/持久化', () => {
  it('maxIssues 截断；评分按严重级扣分（下限 0）', async () => {
    const auditor = new SecurityAuditor({ maxIssues: 1 })
    document.body.innerHTML = '<script>one.innerHTML = x; two.innerHTML = y</script>'
    await auditor.runFullAudit()
    expect(auditor.getIssues()).toHaveLength(1)

    const heavy = new SecurityAuditor({ maxIssues: 20 })
    document.body.innerHTML = `<script>el.innerHTML = a; document.write(b); ${INJECTION_SAMPLE}</script>`
    const result = await heavy.runFullAudit()
    expect(result.score).toBeLessThan(100)
    expect(result.score).toBeGreaterThanOrEqual(0)
  })

  it('resolveIssue 命中/未命中；分辨率后分数回升', async () => {
    document.body.innerHTML = '<script>el.innerHTML = x</script>'
    const auditor = new SecurityAuditor({ checkSensitiveData: false, checkCSP: false, checkDependencies: false, checkAuthentication: false })
    const result = await auditor.runFullAudit()
    const issue = result.issues.find((i) => i.category === 'xss')!
    expect(auditor.resolveIssue('missing-id')).toBe(false)
    expect(auditor.resolveIssue(issue.id)).toBe(true)
    expect(auditor.getScore()).toBeGreaterThan(result.score)
  })

  it('clearIssues 清空；问题持久化与恢复；坏 JSON 忽略', async () => {
    document.body.innerHTML = '<script>el.innerHTML = x</script>'
    const auditor = new SecurityAuditor({ checkSensitiveData: false, checkCSP: false, checkDependencies: false, checkAuthentication: false })
    await auditor.runFullAudit()
    expect(localStorage.getItem('yyc3_security_audit')).toContain('xss')

    const restored = new SecurityAuditor()
    expect(restored.getIssues().length).toBeGreaterThan(0)

    auditor.clearIssues()
    expect(auditor.getIssues()).toEqual([])

    localStorage.setItem('yyc3_security_audit', 'broken{')
    expect(new SecurityAuditor().getIssues()).toEqual([])
  })

  it('saveToStorage 异常被吞掉', async () => {
    document.body.innerHTML = '<script>el.innerHTML = x</script>'
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    const auditor = new SecurityAuditor({ checkSensitiveData: false, checkCSP: false, checkDependencies: false, checkAuthentication: false })
    await expect(auditor.runFullAudit()).resolves.toBeDefined()
  })

  it('工厂函数：create 新实例、get 单例', () => {
    const a = createSecurityAuditor({ maxIssues: 5 })
    const b = createSecurityAuditor({ maxIssues: 5 })
    expect(a).not.toBe(b)
    expect(getSecurityAuditor()).toBe(getSecurityAuditor())
  })
})
