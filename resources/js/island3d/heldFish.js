// #232 在海邊找到的魚：從所有魚裡完全隨機挑一條（可能重複）。
// #243 起釣到的魚在玩家選擇之前只存在畫面上，這個模組只負責挑魚，不再存「手上的魚」

/**
 * fishIds 目前所有未軟刪除的魚編號；random 亂數（0～1）。
 * 回傳挑到的魚編號；沒有任何魚時回傳 null
 */
export function pickFish({ fishIds, random = Math.random }) {
  if (fishIds.length === 0) {
    return null
  }
  return fishIds[Math.min(Math.floor(random() * fishIds.length), fishIds.length - 1)]
}
