import { describe, expect, it } from 'vitest'
import {
  CAST_SECONDS,
  advanceCast,
  cancelCast,
  createCast,
  startCast,
} from '@/island3d/fishingCast'

// #233 驗收條件 7、8：按「釣魚」後甩竿，2 秒後完成；甩竿中再按不重來；取消後不會完成

describe('island3d/fishingCast 甩竿的計時', () => {
  it('甩竿 2 秒', () => {
    expect(CAST_SECONDS).toBe(2)
  })

  it('一開始沒在甩竿', () => {
    expect(createCast()).toEqual({ phase: 'idle' })
  })

  it('開始後 2 秒內是甩竿中，滿 2 秒完成', () => {
    const cast = startCast(createCast(), 10)
    expect(cast).toEqual({ phase: 'casting', startedAt: 10 })
    expect(advanceCast(cast, 11.99).phase).toBe('casting')
    expect(advanceCast(cast, 12).phase).toBe('done')
  })

  it('甩竿中再按：不重新計時', () => {
    const cast = startCast(createCast(), 10)
    const again = startCast(cast, 11.5)
    expect(again).toBe(cast)
    expect(advanceCast(again, 12).phase).toBe('done')
  })

  it('完成後可以再甩一次，重新計時', () => {
    const done = advanceCast(startCast(createCast(), 10), 12)
    expect(startCast(done, 20)).toEqual({ phase: 'casting', startedAt: 20 })
  })

  it('取消後回到沒在甩竿，時間到了也不會完成', () => {
    const cancelled = cancelCast(startCast(createCast(), 10))
    expect(cancelled).toEqual({ phase: 'idle' })
    expect(advanceCast(cancelled, 30).phase).toBe('idle')
  })

  it('甩竿進度 0～1（畫動作用）', () => {
    const cast = startCast(createCast(), 10)
    expect(advanceCast(cast, 11).progress).toBeCloseTo(0.5)
    expect(advanceCast(cast, 13).progress).toBe(1)
    expect(createCast().progress).toBeUndefined()
  })
})
