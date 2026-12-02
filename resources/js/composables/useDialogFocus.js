import { onUnmounted } from 'vue'

// #296 規格修訂 1：魚島全畫面視窗（記錄、網袋、圖鑑、說明）的鍵盤焦點。
// Tab 在視窗裡循環（最後一個回第一個、第一個 Shift+Tab 到最後一個），不跑到後面被遮住的按鈕；
// 關掉後焦點回到打開前所在的按鈕（那個按鈕已經不在畫面上時不移動）。
const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')
// v-show 藏起來的區塊（例如圖鑑看細節時的格子）裡的按鈕不算
const HIDDEN = '[style*="display: none"], [hidden], [inert]'

const tabStops = (root) => [...root.querySelectorAll(FOCUSABLE)].filter((el) => !el.closest(HIDDEN))

/** 視窗最外層的 keydown：Tab 到頭尾時繞回視窗裡 */
export function trapTab(event) {
  if (event.key !== 'Tab') return
  const root = event.currentTarget
  const stops = tabStops(root)
  const active = document.activeElement
  const inside = root.contains(active)
  const precedes = (el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING
  const follows = (el) => active.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING
  if (event.shiftKey) {
    if (inside && stops.some(precedes)) return
    event.preventDefault()
    stops.at(-1)?.focus()
  } else {
    if (inside && stops.some(follows)) return
    event.preventDefault()
    stops[0]?.focus()
  }
}

/** 記下打開前的焦點；回傳還原用的函式（按鈕不在畫面上時不動） */
export function rememberFocus() {
  const opener = document.activeElement
  return () => {
    if (opener?.isConnected && opener !== document.body) opener.focus()
  }
}

/** 元件就是視窗時用：打開（setup）時記下焦點、關掉（卸載）後還原 */
export function useDialogFocus() {
  onUnmounted(rememberFocus())
  return { trapTab }
}
