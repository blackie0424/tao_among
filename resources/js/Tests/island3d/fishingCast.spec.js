import { describe, expect, it } from 'vitest'
import {
  BITE_SECONDS,
  SWING_SECONDS,
  WAIT_SECONDS,
  advanceCast,
  cancelCast,
  createCast,
  facingWhileCasting,
  startCast,
} from '@/island3d/fishingCast'

// #233 驗收條件 7、8（規格修訂 3）：甩竿 → 浮標浮動等 2～4 秒（隨機）→ 上鉤 1 秒 → 完成；
// 整段都算甩竿中，再按不重來；取消後不會完成

/** 亂數固定成 r：等待時間＝2 ＋ r × 2 */
const fixed = (r) => () => r

describe('island3d/fishingCast 甩竿到上鉤的節奏', () => {
  it('甩竿 0.7 秒、等待 2～4 秒、上鉤 1 秒', () => {
    expect(SWING_SECONDS).toBe(0.7)
    expect(WAIT_SECONDS).toEqual({ min: 2, max: 4 })
    expect(BITE_SECONDS).toBe(1)
  })

  it('一開始沒在甩竿', () => {
    expect(createCast()).toEqual({ phase: 'idle' })
  })

  it('開始時抽等待時間：亂數 0 → 2 秒、0.5 → 3 秒、接近 1 → 接近 4 秒', () => {
    expect(startCast(createCast(), 10, fixed(0))).toEqual({
      phase: 'casting',
      startedAt: 10,
      waitSeconds: 2,
    })
    expect(startCast(createCast(), 10, fixed(0.5)).waitSeconds).toBe(3)
    expect(startCast(createCast(), 10, fixed(0.999)).waitSeconds).toBeCloseTo(3.998)
  })

  it('依序是甩竿（swing）→ 等待（wait）→ 上鉤（bite）→ 完成；等待 3 秒時共 4.7 秒', () => {
    const cast = startCast(createCast(), 0, fixed(0.5))
    expect(advanceCast(cast, 0.69).stage).toBe('swing')
    expect(advanceCast(cast, 0.71).stage).toBe('wait')
    expect(advanceCast(cast, 3.69).stage).toBe('wait')
    expect(advanceCast(cast, 3.71).stage).toBe('bite')
    expect(advanceCast(cast, 4.69).phase).toBe('casting')
    expect(advanceCast(cast, 4.71).phase).toBe('done')
  })

  it('每一段的進度 0～1（畫動作用）', () => {
    const cast = startCast(createCast(), 10, fixed(0.5))
    expect(advanceCast(cast, 10.35).progress).toBeCloseTo(0.5)
    expect(advanceCast(cast, 12.2).progress).toBeCloseTo(0.5)
    expect(advanceCast(cast, 14.2).progress).toBeCloseTo(0.5)
  })

  it('等待中、上鉤中都算甩竿中：再按不重新計時', () => {
    const cast = startCast(createCast(), 10, fixed(0))
    const waiting = advanceCast(cast, 11)
    expect(startCast(waiting, 11, fixed(0.9))).toBe(waiting)
    const biting = advanceCast(cast, 13)
    expect(biting.stage).toBe('bite')
    expect(startCast(biting, 13, fixed(0.9))).toBe(biting)
  })

  it('完成後可以再甩一次，重新抽等待時間', () => {
    const done = advanceCast(startCast(createCast(), 10, fixed(0)), 20)
    expect(done.phase).toBe('done')
    expect(startCast(done, 20, fixed(1 / 4))).toEqual({
      phase: 'casting',
      startedAt: 20,
      waitSeconds: 2.5,
    })
  })

  it('取消後回到沒在甩竿，時間到了也不會完成', () => {
    const cancelled = cancelCast(startCast(createCast(), 10, fixed(0)))
    expect(cancelled).toEqual({ phase: 'idle' })
    expect(advanceCast(cancelled, 30).phase).toBe('idle')
  })
})

describe('island3d/fishingCast 甩竿中一直面海（宮城第 2 步審查 2）', () => {
  const seaward = { x: 0, z: 1 }
  const walking = { x: 1, z: 0 }

  it('甩竿中：就算在水邊範圍裡移動，也面向海', () => {
    const casting = startCast(createCast(), 0)
    expect(facingWhileCasting(casting, () => seaward, walking)).toBe(seaward)
  })

  it('沒在甩竿：照原本的方向（移動方向或面向家人）', () => {
    expect(facingWhileCasting(createCast(), () => seaward, walking)).toBe(walking)
    expect(facingWhileCasting(createCast(), () => seaward, null)).toBeNull()
  })

  it('沒在甩竿時不算面海方向', () => {
    let asked = 0
    facingWhileCasting(createCast(), () => (asked += 1), walking)
    expect(asked).toBe(0)
  })
})
