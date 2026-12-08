import { ref } from 'vue'

/** 依總稱分組頁的展開狀態：存在 sessionStorage，只在同一個分頁內有效 */
export const FISH_GROUP_EXPANSION_KEY = 'fish-groups:open'

/** 「未分組」那一列的專用鍵（總稱用編號） */
export const UNGROUPED_KEY = 'ungrouped'

// 無痕模式或儲存空間滿時 sessionStorage 會丟例外：讀不到就當作全部收合，寫不進去就算了
function read() {
  try {
    const value = JSON.parse(sessionStorage.getItem(FISH_GROUP_EXPANSION_KEY))
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

// 寫不進去時丟掉舊紀錄：不然回來時會讀到過時的展開狀態，存不了就一律收合
function write(keys) {
  try {
    sessionStorage.setItem(FISH_GROUP_EXPANSION_KEY, JSON.stringify(keys))
  } catch {
    clearFishGroupExpansion()
  }
}

/** 從首頁「換看法」進入前呼叫：進來一律全部收合 */
export function clearFishGroupExpansion() {
  try {
    sessionStorage.removeItem(FISH_GROUP_EXPANSION_KEY)
  } catch {
    // 存不了的瀏覽器本來就沒有舊狀態
  }
}

/**
 * 載入時還原展開中的列；只保留這次頁面上還在的鍵（已刪除的總稱忽略）。
 * @param {Array<number|string>} existingKeys 頁面上所有列的鍵
 */
export function useFishGroupExpansion(existingKeys) {
  const open = ref(read().filter((key) => existingKeys.includes(key)))

  const isOpen = (key) => open.value.includes(key)

  const setOpen = (key, value) => {
    if (value === isOpen(key)) return
    open.value = value ? [...open.value, key] : open.value.filter((k) => k !== key)
    write(open.value)
  }

  return { isOpen, setOpen }
}
