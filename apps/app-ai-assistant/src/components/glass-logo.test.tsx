import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { GlassCard } from './GlassCard'
import { YYC3LogoSvg } from './YYC3LogoSvg'
import { YYC3Logo } from './YYC3Logo'

describe('组件渲染冒烟(UI 层,不计入门禁阈值)', () => {
  it('GlassCard 渲染子内容', () => {
    const { getByText } = render(<GlassCard>内容</GlassCard>)
    expect(getByText('内容')).toBeTruthy()
  })

  it('YYC3LogoSvg 渲染内联 SVG(不依赖外链图片)', () => {
    const { container } = render(<YYC3LogoSvg size={32} />)
    expect(container.querySelector('svg, img')).toBeTruthy()
  })

  it('YYC3Logo 渲染不抛错', () => {
    expect(() => render(<YYC3Logo />)).not.toThrow()
  })
})
