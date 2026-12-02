import { describe, expect, it } from 'vitest'
import { pickFish } from '@/island3d/heldFish'

// #232 AC 4：隨機抽，可能重複。
// #243 AC 3、4：釣到的魚在玩家選擇之前只存在畫面上，這個模組只負責挑魚、不存任何東西
// #297 AC 2、3：先依台灣時間的白天／晚上挑出釣得到的魚，再七成從這個部落有田調資料的魚、三成從其他魚平均抽

const sequence = (...values) => {
  let i = 0
  return () => values[i++ % values.length]
}

const DAY = new Date('2026-12-02T10:00:00+08:00')
const NIGHT = new Date('2026-12-02T22:00:00+08:00')

const fishOf = (id, { day = true, night = true, field_tribes = [] } = {}) => ({
  id,
  day,
  night,
  field_tribes,
})

describe('pickFish', () => {
  const plain = [fishOf(10), fishOf(20), fishOf(30)]

  it('依亂數從釣得到的魚裡挑一條', () => {
    expect(pickFish({ fish: plain, tribe: 'iratay', now: DAY, random: () => 0.5 })).toBe(20)
  })

  it('亂數 0 挑第一條、接近 1 挑最後一條', () => {
    expect(pickFish({ fish: plain, tribe: 'iratay', now: DAY, random: () => 0 })).toBe(10)
    expect(pickFish({ fish: plain, tribe: 'iratay', now: DAY, random: () => 0.99 })).toBe(30)
  })

  it('亂數剛好是 1 也不會超出清單', () => {
    expect(pickFish({ fish: plain, tribe: 'iratay', now: DAY, random: () => 1 })).toBe(30)
  })

  it('同一條可以再抽到', () => {
    const random = sequence(0, 0)

    expect(pickFish({ fish: plain, tribe: 'iratay', now: DAY, random })).toBe(10)
    expect(pickFish({ fish: plain, tribe: 'iratay', now: DAY, random })).toBe(10)
  })

  it('沒有任何魚：回傳 null', () => {
    expect(pickFish({ fish: [], tribe: 'iratay', now: DAY, random: () => 0 })).toBeNull()
  })

  describe('#297 AC 2 白天與晚上', () => {
    const fish = [
      fishOf(1, { day: true, night: false }),
      fishOf(2, { day: false, night: true }),
      fishOf(3, { day: true, night: true }),
      fishOf(4, { day: false, night: false }),
    ]
    const allPicks = (now) =>
      [0, 0.5, 0.99].map((value) => pickFish({ fish, tribe: 'iratay', now, random: () => value }))

    it('白天只釣到白天釣得到的魚（兩種都有的也在）', () => {
      expect(allPicks(DAY)).toEqual([1, 3, 3])
    })

    it('晚上只釣到晚上釣得到的魚（兩種都有的也在）', () => {
      expect(allPicks(NIGHT)).toEqual([2, 3, 3])
    })

    it('台灣時間 17:59:59 是白天、18:00:00 是晚上', () => {
      const at = (iso) => pickFish({ fish, tribe: 'iratay', now: new Date(iso), random: () => 0 })

      expect(at('2026-12-02T17:59:59+08:00')).toBe(1)
      expect(at('2026-12-02T18:00:00+08:00')).toBe(2)
      expect(at('2026-12-02T04:59:59+08:00')).toBe(2)
      expect(at('2026-12-02T05:00:00+08:00')).toBe(1)
    })

    it('這個時段沒有釣得到的魚：回傳 null', () => {
      const dayOnly = [fishOf(1, { night: false }), fishOf(4, { day: false, night: false })]

      expect(pickFish({ fish: dayOnly, tribe: 'iratay', now: NIGHT, random: () => 0 })).toBeNull()
    })
  })

  describe('#297 AC 3 七成從這個部落有田調資料的魚抽', () => {
    // 第一組 7 條（iratay 有田調）、第二組 1 條：七成是第一組的合計機率
    const field = [1, 2, 3, 4, 5, 6, 7].map((id) =>
      fishOf(id, { field_tribes: ['iratay', 'yayo'] })
    )
    const fish = [...field, fishOf(8, { field_tribes: ['yayo'] })]
    const pick = (...values) =>
      pickFish({ fish, tribe: 'iratay', now: DAY, random: sequence(...values) })

    it('第一個亂數小於 0.7：從第一組平均抽', () => {
      expect(pick(0, 0)).toBe(1)
      expect(pick(0.69, 0.5)).toBe(4)
      expect(pick(0.3, 0.99)).toBe(7)
    })

    it('第一個亂數剛好 0.7 以上：從第二組抽（別的部落有田調不算）', () => {
      expect(pick(0.7, 0)).toBe(8)
      expect(pick(0.99, 0.99)).toBe(8)
    })

    it('先分時段再分組：這個時段釣不到的魚不算在任何一組', () => {
      const mixed = [fishOf(1, { field_tribes: ['iratay'], day: false }), fishOf(2), fishOf(3)]

      expect(pickFish({ fish: mixed, tribe: 'iratay', now: DAY, random: sequence(0, 0) })).toBe(2)
    })

    it('第一組沒有魚：全部從第二組平均抽', () => {
      const others = [fishOf(1), fishOf(2, { field_tribes: ['yayo'] })]

      expect(pickFish({ fish: others, tribe: 'iratay', now: DAY, random: () => 0 })).toBe(1)
      expect(pickFish({ fish: others, tribe: 'iratay', now: DAY, random: () => 0.99 })).toBe(2)
    })

    it('第二組沒有魚：全部從第一組平均抽', () => {
      expect(pickFish({ fish: field, tribe: 'iratay', now: DAY, random: () => 0 })).toBe(1)
      expect(pickFish({ fish: field, tribe: 'iratay', now: DAY, random: () => 0.99 })).toBe(7)
    })
  })
})
