import { describe, expect, it } from 'vitest'
import { pickFish } from '@/island3d/heldFish'

// #232 AC 4：從所有魚完全隨機抽，可能重複。
// #243 AC 3、4：釣到的魚在玩家選擇之前只存在畫面上，這個模組只負責挑魚、不存任何東西

const sequence = (...values) => {
  let i = 0
  return () => values[i++ % values.length]
}

describe('pickFish', () => {
  const fishIds = [10, 20, 30]

  it('依亂數從所有魚裡挑一條', () => {
    expect(pickFish({ fishIds, random: () => 0.5 })).toBe(20)
  })

  it('亂數 0 挑第一條、接近 1 挑最後一條', () => {
    expect(pickFish({ fishIds, random: () => 0 })).toBe(10)
    expect(pickFish({ fishIds, random: () => 0.99 })).toBe(30)
  })

  it('亂數剛好是 1 也不會超出清單', () => {
    expect(pickFish({ fishIds, random: () => 1 })).toBe(30)
  })

  it('完全隨機：同一條可以再抽到', () => {
    const random = sequence(0, 0)

    expect(pickFish({ fishIds, random })).toBe(10)
    expect(pickFish({ fishIds, random })).toBe(10)
  })

  it('沒有任何魚：回傳 null', () => {
    expect(pickFish({ fishIds: [], random: () => 0 })).toBeNull()
  })
})
