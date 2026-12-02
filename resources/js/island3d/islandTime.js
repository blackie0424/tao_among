// #297 魚島的白天與晚上：跟著台灣時間（Asia/Taipei），不看玩家裝置的時區設定。
// #308 場景亮度也用同一個判斷

/** 台灣時間幾點起是白天（含） */
export const DAY_START_HOUR = 5
/** 台灣時間幾點起是晚上（含），到隔天 DAY_START_HOUR 前 */
export const NIGHT_START_HOUR = 18

const taipeiHour = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Taipei',
  hour: 'numeric',
  hourCycle: 'h23',
})

/** now 這一刻在台灣是白天（'day'）還是晚上（'night'） */
export function fishingPeriod(now) {
  const hour = Number(taipeiHour.format(now))
  return hour >= DAY_START_HOUR && hour < NIGHT_START_HOUR ? 'day' : 'night'
}
