import { describe, expect, it } from 'vitest'
import {
  BITE_CHANCE,
  BITE_SECONDS,
  HOOK_WINDOW_SECONDS,
  SWING_SECONDS,
  WAIT_SECONDS,
  advanceCast,
  cancelCast,
  createCast,
  facingWhileCasting,
  hookCast,
  startCast,
} from '@/island3d/fishingCast'

// #233 驗收條件 7、8（規格修訂 3）：甩竿 → 浮標浮動等 2～4 秒（隨機）→ 上鉤 1 秒 → 完成；
// 整段都算甩竿中，再按不重來；取消後不會完成

/** 亂數固定成 r：等待時間＝2 ＋ r × 2 */
const fixed = (r) => () => r
/** 依序回傳 values 的亂數（第一個抽等待時間、第二個抽有沒有魚來咬） */
const sequence =
  (...values) =>
  () =>
    values.shift()
/** 叔叔的甩竿（family.js 的寫法）：沒有 bites，一定上鉤 */
const uncleCast = (startedAt, waitSeconds) => ({ phase: 'casting', startedAt, waitSeconds })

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
      bites: true,
    })
    expect(startCast(createCast(), 10, fixed(0.5)).waitSeconds).toBe(3)
    expect(startCast(createCast(), 10, fixed(0.999)).waitSeconds).toBeCloseTo(3.998)
  })

  // #241 起玩家的甩竿不一定上鉤；叔叔的動畫（沒有 bites）照 #233 一定上鉤 1 秒
  it('叔叔的甩竿依序是甩竿（swing）→ 等待（wait）→ 上鉤（bite）→ 完成；等待 3 秒時共 4.7 秒', () => {
    const cast = uncleCast(0, 3)
    expect(advanceCast(cast, 0.69).stage).toBe('swing')
    expect(advanceCast(cast, 0.71).stage).toBe('wait')
    expect(advanceCast(cast, 3.69).stage).toBe('wait')
    expect(advanceCast(cast, 3.71).stage).toBe('bite')
    expect(advanceCast(cast, 4.69).phase).toBe('casting')
    expect(advanceCast(cast, 4.71).phase).toBe('done')
  })

  it('每一段的進度 0～1（畫動作用）', () => {
    const cast = uncleCast(10, 3)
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
    const done = advanceCast(uncleCast(10, 2), 20)
    expect(done.phase).toBe('done')
    expect(startCast(done, 20, fixed(1 / 4))).toEqual({
      phase: 'casting',
      startedAt: 20,
      waitSeconds: 2.5,
      bites: true,
    })
  })

  it('取消後回到沒在甩竿，時間到了也不會完成', () => {
    const cancelled = cancelCast(startCast(createCast(), 10, fixed(0)))
    expect(cancelled).toEqual({ phase: 'idle' })
    expect(advanceCast(cancelled, 30).phase).toBe('idle')
  })
})

// #241 AC 9、10、12（時間邊界）：浮標落水等 2～4 秒，70% 有魚來咬、30% 沒有；
// 有魚咬時 1.5 秒內（含剛好 1.5 秒）拉竿就進入拉線，沒拉到魚跑掉
describe('island3d/fishingCast 有咬／沒咬與拉竿（#241）', () => {
  // 亂數 0.5 → 等待 3 秒：甩竿 0.7 ＋ 等待 3 → 3.7 秒時浮標沉下
  const BITE_AT = 3.7

  it('有魚來咬的機率 70%、拉竿窗口 1.5 秒', () => {
    expect(BITE_CHANCE).toBe(0.7)
    expect(HOOK_WINDOW_SECONDS).toBe(1.5)
  })

  it('第二個亂數小於 0.7 有魚來咬，0.7 以上沒有', () => {
    expect(startCast(createCast(), 0, sequence(0.5, 0.69)).bites).toBe(true)
    expect(startCast(createCast(), 0, sequence(0.5, 0.7)).bites).toBe(false)
  })

  it('沒魚咬：等待結束就結束，結果是「沒魚咬」（nobite）', () => {
    const cast = startCast(createCast(), 0, sequence(0.5, 0.9))
    expect(advanceCast(cast, BITE_AT - 0.01).stage).toBe('wait')
    expect(advanceCast(cast, BITE_AT + 0.01)).toEqual({ phase: 'missed', reason: 'nobite' })
  })

  it('有魚咬：浮標沉下後 1.5 秒內是上鉤（bite），剛好 1.5 秒也還是', () => {
    const cast = startCast(createCast(), 0, sequence(0.5, 0))
    expect(advanceCast(cast, BITE_AT + 0.01).stage).toBe('bite')
    expect(advanceCast(cast, BITE_AT + 1.5).stage).toBe('bite')
    expect(advanceCast(cast, BITE_AT + 0.75).progress).toBeCloseTo(0.5)
  })

  it('超過 1.5 秒沒拉竿：結果是「太慢」（late）', () => {
    const cast = startCast(createCast(), 0, sequence(0.5, 0))
    expect(advanceCast(cast, BITE_AT + 1.51)).toEqual({ phase: 'missed', reason: 'late' })
  })

  it('1.5 秒內（含剛好 1.5 秒）拉竿：進入拉線（reel），之後一直是拉線直到結束或取消', () => {
    const cast = startCast(createCast(), 0, sequence(0.5, 0))
    const hooked = hookCast(advanceCast(cast, BITE_AT + 1.5), BITE_AT + 1.5)
    expect(hooked.hooked).toBe(true)
    expect(advanceCast(hooked, BITE_AT + 1.5).stage).toBe('reel')
    expect(advanceCast(hooked, BITE_AT + 60).stage).toBe('reel')
    expect(advanceCast(hooked, BITE_AT + 60).phase).toBe('casting')
    expect(cancelCast(hooked)).toEqual({ phase: 'idle' })
  })

  it('超過 1.5 秒才拉竿：拉不到（不變）', () => {
    const cast = startCast(createCast(), 0, sequence(0.5, 0))
    expect(hookCast(cast, BITE_AT + 1.51)).toBe(cast)
  })

  it('浮標還沒沉下就拉竿：拉不到（不變）', () => {
    const cast = startCast(createCast(), 0, sequence(0.5, 0))
    expect(hookCast(cast, BITE_AT - 0.01)).toBe(cast)
  })

  it('沒魚咬的甩竿、沒在甩竿時拉竿：不變', () => {
    const noBite = startCast(createCast(), 0, sequence(0.5, 0.9))
    expect(hookCast(noBite, BITE_AT + 0.5)).toBe(noBite)
    const idle = createCast()
    expect(hookCast(idle, 5)).toBe(idle)
  })

  it('結束（missed）後可以再甩一次', () => {
    const missed = advanceCast(startCast(createCast(), 0, sequence(0.5, 0.9)), 10)
    expect(startCast(missed, 10, sequence(0, 0)).phase).toBe('casting')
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
