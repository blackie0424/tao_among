import { describe, expect, it } from 'vitest'
import {
  CATCH_SECONDS,
  MAX_FRAME_SECONDS,
  REEL_IN_PER_SECOND,
  SLACKEN_PER_SECOND,
  SLIP_SECONDS,
  SNAP_SECONDS,
  START_TENSION,
  TENSION_ZONES,
  YANK_TENSION,
  YANKS_PER_SECOND,
  createReel,
  stepReel,
  zoneOf,
} from '@/island3d/reelLine'

// #241 AC 11、12（含質疑 5 的時間邊界）：拉線的力道 0～100，小於 25 太鬆（黃）、25～70 剛好（綠）、大於 70 太緊（紅）；
// 綠色累積滿 3 秒釣到，紅色連續滿 1 秒線斷、黃色連續滿 2 秒脫鉤；一幀最多算 0.1 秒

/** 魚不猛拉的亂數 */
const calm = () => 0.99
/** 一定猛拉的亂數 */
const yank = () => 0

/** 照 frames 的順序（每幀 { holding, deltaSeconds?, random? }）走完，回傳每一幀之後的狀態 */
function run(reel, frames) {
  const states = []
  let current = reel
  for (const frame of frames) {
    current = stepReel(current, { deltaSeconds: 0.1, random: calm, ...frame })
    states.push(current)
  }
  return states
}
const repeat = (count, frame) => Array.from({ length: count }, () => frame)
/** 一按一放（每幀 0.1 秒）：收線 +2.5、放開 -3，力道慢慢往下；從 45 開始 30 幀內仍停在綠色裡 */
const alternate = (count) => Array.from({ length: count }, (_, i) => ({ holding: i % 2 === 0 }))

describe('island3d/reelLine 拉線的力道', () => {
  it('數值：綠色 25～70、釣到 3 秒、線斷 1 秒、脫鉤 2 秒、一幀最多 0.1 秒', () => {
    expect(TENSION_ZONES).toEqual({ slack: 25, tight: 70 })
    expect(CATCH_SECONDS).toBe(3)
    expect(SNAP_SECONDS).toBe(1)
    expect(SLIP_SECONDS).toBe(2)
    expect(MAX_FRAME_SECONDS).toBe(0.1)
  })

  it('手感（chung 部署實測後調整）：猛拉一次 +15、平均每 4 秒一次、按住每秒 +25', () => {
    expect(YANK_TENSION).toBe(15)
    expect(YANKS_PER_SECOND).toBe(0.25)
    expect(REEL_IN_PER_SECOND).toBe(25)
  })

  it('在綠色中間（47.5）按住時被魚猛拉一下，仍停在綠色、不會直接進紅色', () => {
    const [pulled] = run(createReel(47.5), [{ holding: true, random: yank }])
    expect(pulled.zone).toBe('good')
  })

  it('區間：小於 25 太鬆、25～70（含兩端）剛好、大於 70 太緊', () => {
    expect(zoneOf(24.9)).toBe('slack')
    expect(zoneOf(25)).toBe('good')
    expect(zoneOf(70)).toBe('good')
    expect(zoneOf(70.1)).toBe('tight')
  })

  it('一開始在綠色、沒有進度、還沒有結果', () => {
    expect(createReel()).toEqual({
      tension: START_TENSION,
      zone: 'good',
      greenSeconds: 0,
      tightSeconds: 0,
      slackSeconds: 0,
      progress: 0,
      result: null,
    })
    expect(zoneOf(START_TENSION)).toBe('good')
  })

  it('按住收線力道往緊走、放開往鬆走', () => {
    const [held] = run(createReel(45), [{ holding: true }])
    expect(held.tension).toBeCloseTo(45 + REEL_IN_PER_SECOND * 0.1)
    const [released] = run(createReel(45), [{ holding: false }])
    expect(released.tension).toBeCloseTo(45 - SLACKEN_PER_SECOND * 0.1)
  })

  it('力道停在 0～100 之間', () => {
    expect(run(createReel(1), [{ holding: false }])[0].tension).toBe(0)
    expect(run(createReel(99), [{ holding: true }])[0].tension).toBe(100)
  })

  it('魚猛拉：亂數小於「每秒猛拉次數 × 這一幀秒數」時力道突然變緊', () => {
    const [pulled] = run(createReel(30), [{ holding: false, random: yank }])
    expect(pulled.tension).toBeCloseTo(30 - SLACKEN_PER_SECOND * 0.1 + YANK_TENSION)
    const edge = () => YANKS_PER_SECOND * 0.1
    const [calmFrame] = run(createReel(30), [{ holding: false, random: edge }])
    expect(calmFrame.tension).toBeCloseTo(30 - SLACKEN_PER_SECOND * 0.1)
  })

  it('綠色累積到 2.9 秒還沒釣到，滿 3 秒（含等於）釣到', () => {
    const states = run(createReel(45), alternate(30))
    expect(states.every((state) => state.zone === 'good')).toBe(true)
    expect(states[28].result).toBeNull()
    expect(states[29].result).toBe('caught')
    expect(states[29].progress).toBe(1)
  })

  it('釣起進度＝綠色累積秒數 ÷ 3；離開綠色時停住不歸零', () => {
    const states = run(createReel(45), [...alternate(15), ...repeat(15, { holding: true })])
    expect(states[14].progress).toBeCloseTo(0.5)
    const tight = states.find((state) => state.zone === 'tight')
    expect(tight.progress).toBeCloseTo(states[states.indexOf(tight) - 1].progress)
  })

  it('紅色連續 0.9 秒還沒斷，滿 1 秒（含等於）線斷', () => {
    const states = run(createReel(80), repeat(10, { holding: true }))
    expect(states[8].result).toBeNull()
    expect(states[9].result).toBe('snapped')
  })

  it('黃色連續 1.9 秒還沒脫鉤，滿 2 秒（含等於）脫鉤', () => {
    const states = run(createReel(10), repeat(20, { holding: false }))
    expect(states[18].result).toBeNull()
    expect(states[19].result).toBe('slipped')
  })

  it('紅色、黃色是「連續」：離開後重新算', () => {
    // 紅 0.9 秒 → 放開回到綠 → 再紅 0.9 秒：沒斷
    const toTight = run(createReel(80), repeat(9, { holding: true })).at(-1)
    const back = run({ ...toTight, tension: 72 }, repeat(1, { holding: false })).at(-1)
    expect(back.zone).toBe('good')
    expect(back.tightSeconds).toBe(0)
    const again = run({ ...back, tension: 80 }, repeat(9, { holding: true })).at(-1)
    expect(again.result).toBeNull()
  })

  it('每一幀先算力道再看區間：26 放開一幀變 23，算黃色不算綠色', () => {
    const [state] = run(createReel(26), [{ holding: false }])
    expect(state.zone).toBe('slack')
    expect(state.slackSeconds).toBeCloseTo(0.1)
    expect(state.greenSeconds).toBe(0)
  })

  it('一幀的時間最多算 0.1 秒（分頁卡頓時不會一次跳過門檻）', () => {
    const [state] = run(createReel(45), [{ holding: false, deltaSeconds: 5 }])
    expect(state.tension).toBeCloseTo(45 - SLACKEN_PER_SECOND * 0.1)
    expect(state.greenSeconds).toBeCloseTo(0.1)
    expect(state.result).toBeNull()
  })

  it('有結果之後不再變', () => {
    const snapped = run(createReel(80), repeat(10, { holding: true })).at(-1)
    expect(stepReel(snapped, { deltaSeconds: 0.1, holding: false, random: calm })).toBe(snapped)
  })
})
