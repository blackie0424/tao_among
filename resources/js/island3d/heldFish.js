// #232 在海邊找到的魚：隨機挑一條（可能重複）。
// #243 起釣到的魚在玩家選擇之前只存在畫面上，這個模組只負責挑魚，不再存「手上的魚」
// #297 先依台灣時間挑出這個時段釣得到的魚，再偏向釣點部落有田調資料的魚
import { fishingPeriod } from '@/island3d/islandTime'

/** 釣到「這個部落有田調資料的魚」的合計機率（不是每一條各自的機率），實測後再調 */
export const FIELD_FISH_CHANCE = 0.7

const pickOne = (list, random) =>
  list[Math.min(Math.floor(random() * list.length), list.length - 1)]

/**
 * fish 頁面資料的 island_fish（每條有 id、day、night、field_tribes）；tribe 釣點的部落；
 * now 釣起來那一刻；random 亂數（0～1）。
 * 回傳挑到的魚編號；這個時段沒有釣得到的魚時回傳 null
 */
export function pickFish({ fish, tribe, now = new Date(), random = Math.random }) {
  const period = fishingPeriod(now)
  const catchable = fish.filter((one) => one[period])
  const field = catchable.filter((one) => one.field_tribes.includes(tribe))
  const others = catchable.filter((one) => !one.field_tribes.includes(tribe))
  if (catchable.length === 0) {
    return null
  }
  if (field.length === 0 || others.length === 0) {
    return pickOne(catchable, random).id
  }
  return pickOne(random() < FIELD_FISH_CHANCE ? field : others, random).id
}
