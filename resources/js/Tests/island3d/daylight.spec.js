import { describe, expect, it } from 'vitest'
import { createDaylightTicker, daylightAt, taipeiMinuteOfDay } from '@/island3d/daylight'

// #308：場景的天色跟著台灣時間（Asia/Taipei）。關鍵時間點之間依分鐘線性漸變（驗收條件 1）；
// 白天和本案之前寫死的值相同（驗收條件 2）；每分鐘重算（驗收條件 3）；亮度比例不低於 0.40（驗收條件 4）

const taipei = (time, date = '2026-12-02') => new Date(`${date}T${time}+08:00`)

// 本案之前 scene.js、terrain.js 寫死的值
const BEFORE = {
  sky: '#e6f6fa',
  sea: '#8fd0e6',
  hemisphereSky: '#ffffff',
  hemisphereGround: '#8fd0e6',
  sun: '#ffffff',
  skyLightIntensity: 1.6,
  sunIntensity: 1.8,
}

const NIGHT = {
  sky: '#142245',
  sea: '#14304f',
  hemisphereSky: '#8090c0',
  hemisphereGround: '#14304f',
  sun: '#c8d4f0',
  brightness: 0.4,
}

function expectLook(look, expected) {
  const { brightness, skyLightIntensity, sunIntensity, ...colors } = expected
  expect(look).toMatchObject(colors)
  if (brightness !== undefined) {
    expect(look.brightness).toBeCloseTo(brightness, 6)
    expect(look.skyLightIntensity).toBeCloseTo(BEFORE.skyLightIntensity * brightness, 6)
    expect(look.sunIntensity).toBeCloseTo(BEFORE.sunIntensity * brightness, 6)
  }
  if (skyLightIntensity !== undefined) {
    expect(look.skyLightIntensity).toBeCloseTo(skyLightIntensity, 6)
    expect(look.sunIntensity).toBeCloseTo(sunIntensity, 6)
  }
}

describe('taipeiMinuteOfDay 台灣時間的第幾分鐘', () => {
  it.each([
    ['00:00:00', 0],
    ['05:00:59', 300],
    ['17:45:30', 1065],
    ['23:59:59', 1439],
  ])('台灣 %s 是第 %i 分鐘（秒數不計）', (time, minute) => {
    expect(taipeiMinuteOfDay(taipei(time))).toBe(minute)
  })

  it('同一刻寫成別的時區也一樣', () => {
    // 台灣 05:00＝UTC 前一天 21:00＝紐約前一天 16:00
    expect(taipeiMinuteOfDay(new Date('2026-12-01T21:00:00Z'))).toBe(300)
    expect(taipeiMinuteOfDay(new Date('2026-12-01T16:00:00-05:00'))).toBe(300)
  })
})

describe('daylightAt 關鍵時間點', () => {
  it.each(['06:00:00', '12:00:00', '16:00:00'])('白天（台灣 %s）和本案之前完全相同', (time) => {
    expectLook(daylightAt(taipei(time)), { ...BEFORE, brightness: 1 })
  })

  it.each(['18:00:00', '23:59:59', '00:00:00', '04:59:59', '05:00:00'])(
    '夜晚（台灣 %s）：深藍、亮度 0.40',
    (time) => {
      expectLook(daylightAt(taipei(time)), NIGHT)
    }
  )

  it('17:30 黃昏金黃，亮度 0.85', () => {
    expectLook(daylightAt(taipei('17:30:00')), {
      sky: '#f9d79a',
      sea: '#6fa9bd',
      hemisphereSky: '#ffe2b0',
      hemisphereGround: '#6fa9bd',
      sun: '#ffd08a',
      brightness: 0.85,
    })
  })

  it('17:45 傍晚橘紫，亮度 0.60', () => {
    expectLook(daylightAt(taipei('17:45:00')), {
      sky: '#9d6467',
      sea: '#3d5f7f',
      hemisphereSky: '#c89ab0',
      hemisphereGround: '#3d5f7f',
      sun: '#ff9a5a',
      brightness: 0.6,
    })
  })
})

describe('daylightAt 關鍵點之間線性漸變（sRGB 逐色內插、四捨五入）', () => {
  it('05:30 是夜晚與白天的正中間', () => {
    expectLook(daylightAt(taipei('05:30:00')), {
      sky: '#7d8ca0',
      sea: '#52809b',
      hemisphereSky: '#c0c8e0',
      hemisphereGround: '#52809b',
      sun: '#e4eaf8',
      brightness: 0.7,
    })
  })

  it('16:45 是白天與黃昏金黃的正中間', () => {
    expectLook(daylightAt(taipei('16:45:00')), {
      sky: '#f0e7ca',
      sea: '#7fbdd2',
      hemisphereSky: '#fff1d8',
      hemisphereGround: '#7fbdd2',
      sun: '#ffe8c5',
      brightness: 0.925,
    })
  })

  it('同一分鐘裡秒數不影響結果', () => {
    expect(daylightAt(taipei('05:30:59'))).toEqual(daylightAt(taipei('05:30:00')))
  })

  it('照台灣時間算：裝置在別的時區也一樣', () => {
    // 台灣 05:30＝UTC 前一天 21:30
    expect(daylightAt(new Date('2026-12-01T21:30:00Z'))).toEqual(daylightAt(taipei('05:30:00')))
  })

  it('一整天每分鐘的亮度比例都在 0.40～1.00 之間', () => {
    const start = taipei('00:00:00').getTime()
    for (let minute = 0; minute < 24 * 60; minute += 1) {
      const { brightness } = daylightAt(new Date(start + minute * 60_000))
      expect(brightness).toBeGreaterThanOrEqual(0.4)
      expect(brightness).toBeLessThanOrEqual(1)
    }
  })
})

describe('createDaylightTicker 每分鐘重算一次', () => {
  it('第一次就要算（打開頁面就是當下的樣子），之後滿 1 分鐘才再算', () => {
    const due = createDaylightTicker()
    expect(due(1000)).toBe(true)
    expect(due(1000 + 59_999)).toBe(false)
    expect(due(1000 + 60_000)).toBe(true)
    expect(due(1000 + 60_001)).toBe(false)
  })

  it('從背景回來（隔了很久）下一次就重算', () => {
    const due = createDaylightTicker()
    due(0)
    expect(due(10 * 60_000)).toBe(true)
  })
})
