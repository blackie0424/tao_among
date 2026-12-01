// 魚島：部落的中文名（chung 確認的對照）。畫面上先寫族語，中文用括號附在後面。
const TRIBE_CHINESE_NAMES = {
  iraraley: '朗島',
  yayo: '椰油',
  iratay: '漁人',
  imowrod: '紅頭',
  ivalino: '野銀',
  iranmeilek: '東清',
}

// #283 使用聲明（建角色頁與「？」說明視窗共用，chung 於 #282 確認原文）
export const ISLAND_USAGE_NOTICE =
  '魚島裡的魚類知識屬於各部落，只供認識與學習，請勿用於研究、出版或商業用途。'

// #238 地圖右下一直顯示的來源小字（OpenStreetMap 授權要求地圖上看得到來源；完整來源在「？」）
export const OSM_CREDIT = '© OpenStreetMap contributors'

/** 例如 yayo → 「椰油」；不在對照表裡的代碼回傳 null（#238 左上的部落分兩行寫） */
export function islandTribeChinese(tribe) {
  return TRIBE_CHINESE_NAMES[tribe] ?? null
}

/** 例如 yayo → 「yayo（椰油）」；不在對照表裡的代碼原樣顯示 */
export function islandTribeLabel(tribe) {
  const chinese = islandTribeChinese(tribe)
  return chinese ? `${tribe}（${chinese}）` : tribe
}

// 魚卡結果長條（#183）：選項依設定順序對應顏色（已用色盲檢查工具驗過相鄰色可分辨）。
// 淺色段對白底對比不足 3:1，所以文字一律寫在長條外（標籤、圖例），不寫在色塊裡。
const RESULT_COLORS = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4']
// 「我不知道」固定灰色，只給它用
export const UNKNOWN_RESULT_COLOR = '#94a3a8'

/** 選項的長條顏色：「我不知道」灰色，其他依它在選項清單的位置 */
export function islandResultColor(options, value, unknownValue) {
  if (value === unknownValue) return UNKNOWN_RESULT_COLOR
  return RESULT_COLORS[options.indexOf(value)] ?? UNKNOWN_RESULT_COLOR
}

// 家屋四個地點（#189）的代表色：只用在 NPC 頭像與卡片左邊色條（裝飾，文字一律深色寫在白底上）
const SPOT_COLORS = {
  'main-house': '#f2a7a0',
  'backrest-stone': '#f4c27a',
  'drying-yard': '#a7c7e7',
  pavilion: '#b9e0a5',
}

/** 地點代表色；不在對照表裡的代碼用島嶼綠 */
export function islandSpotColor(code) {
  return SPOT_COLORS[code] ?? '#8fd19e'
}

// #290 換個角色重來
export const LEAVE_URL = '/island/character/leave'
export const LEAVE_CONFIRM_TEXT = '舊角色會留在島上，但你回不來了。確定要換嗎？'
export const LEAVE_FAILED_TEXT = '沒換成功，你還是原來的角色。可以再試一次，或先不要。'
export const LEAVE_UNKNOWN_TEXT = '不確定有沒有換成功。請按『重新確認』看目前是哪個角色。'
