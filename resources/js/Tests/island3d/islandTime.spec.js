import { describe, expect, it } from 'vitest'
import { fishingPeriod } from '@/island3d/islandTime'

// #297 AC 2：台灣時間 05:00:00～17:59:59 是白天，18:00:00～隔天 04:59:59 是晚上，不看裝置的時區

describe('fishingPeriod', () => {
  it.each([
    ['2026-12-02T04:59:59+08:00', 'night'],
    ['2026-12-02T05:00:00+08:00', 'day'],
    ['2026-12-02T12:00:00+08:00', 'day'],
    ['2026-12-02T17:59:59+08:00', 'day'],
    ['2026-12-02T18:00:00+08:00', 'night'],
    ['2026-12-02T23:59:59+08:00', 'night'],
    ['2026-12-03T00:00:00+08:00', 'night'],
  ])('台灣時間 %s 是 %s', (iso, period) => {
    expect(fishingPeriod(new Date(iso))).toBe(period)
  })

  it('用台灣時間判斷：同一刻寫成別的時區也一樣', () => {
    // 台灣 05:00＝UTC 前一天 21:00＝紐約前一天 16:00（裝置在那些時區時，當地時間是晚上／下午）
    expect(fishingPeriod(new Date('2026-12-01T21:00:00Z'))).toBe('day')
    expect(fishingPeriod(new Date('2026-12-01T16:00:00-05:00'))).toBe('day')
    // 台灣 18:00＝UTC 10:00（UTC 是上午）
    expect(fishingPeriod(new Date('2026-12-02T10:00:00Z'))).toBe('night')
    expect(fishingPeriod(new Date('2026-12-02T09:59:59Z'))).toBe('day')
  })
})
