import { renderToString } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { DEFAULT_FINANCE } from '../lib/finance'
import FinanceReport from './FinanceReport'

vi.mock('../store', () => ({ saveFinanceSettings: vi.fn() }))

it('没记账的月份提示「这个月还没有记账」', () => {
  const html = renderToString(<FinanceReport txs={[]} settings={DEFAULT_FINANCE} month="2026-11" today="2026-11-23" />)
  expect(html).toContain('这个月还没有记账')
})
