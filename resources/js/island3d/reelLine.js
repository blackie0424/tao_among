// #241 拉線的力道（AC 11、12，含質疑 5 的時間邊界）：按住收線力道往緊走、放開往鬆走，魚不時猛拉讓力道突然變緊。
// 力道 0～100：小於 25 太鬆（黃）、25～70（含兩端）剛好（綠）、大於 70 太緊（紅）。
// 綠色累積滿 3 秒釣到（caught）；紅色連續滿 1 秒線斷（snapped）、黃色連續滿 2 秒脫鉤（slipped）。
// 每一幀先算力道，再依這一幀所在的區間累加，所以成功與失敗不會在同一幀同時成立。
// 不依賴 three.js 與畫面，時間與亂數由呼叫的人給。數值試玩後只改這裡的常數。

/** 區間的界線：小於 slack 太鬆、大於 tight 太緊，兩端都算剛好 */
export const TENSION_ZONES = { slack: 25, tight: 70 }
/** 綠色累積幾秒釣到 */
export const CATCH_SECONDS = 3
/** 紅色連續幾秒線斷 */
export const SNAP_SECONDS = 1
/** 黃色連續幾秒脫鉤 */
export const SLIP_SECONDS = 2
/** 一幀的時間最多算幾秒（分頁卡頓時不會一次跳過門檻） */
export const MAX_FRAME_SECONDS = 0.1
/** 一開始的力道（在綠色裡） */
export const START_TENSION = 45
/** 按住收線時力道每秒往緊走多少 */
export const REEL_IN_PER_SECOND = 25
/** 放開時力道每秒往鬆走多少 */
export const SLACKEN_PER_SECOND = 30
/** 魚平均每秒猛拉幾次 */
export const YANKS_PER_SECOND = 0.25
/** 魚猛拉一次力道變緊多少 */
export const YANK_TENSION = 15

const MIN_TENSION = 0
const MAX_TENSION = 100
// 秒數累加的浮點誤差（0.1 加十次是 0.9999999999999999，也要算滿 1 秒）
const TIME_EPSILON = 1e-9

/** 力道在哪個區間：slack 太鬆、good 剛好、tight 太緊 */
export function zoneOf(tension) {
  if (tension < TENSION_ZONES.slack) return 'slack'
  if (tension > TENSION_ZONES.tight) return 'tight'
  return 'good'
}

/** 剛開始拉線：力道 tension（預設在綠色）、各區間的秒數都是 0、還沒有結果 */
export function createReel(tension = START_TENSION) {
  return {
    tension,
    zone: zoneOf(tension),
    greenSeconds: 0,
    tightSeconds: 0,
    slackSeconds: 0,
    progress: 0,
    result: null,
  }
}

const reached = (seconds, limit) => seconds >= limit - TIME_EPSILON
const clampTension = (tension) => Math.min(MAX_TENSION, Math.max(MIN_TENSION, tension))

/** 這一幀之後的結果：綠色累積滿就釣到，紅色或黃色連續滿就失敗；都沒有為 null */
function resultOf({ greenSeconds, tightSeconds, slackSeconds }) {
  if (reached(greenSeconds, CATCH_SECONDS)) return 'caught'
  if (reached(tightSeconds, SNAP_SECONDS)) return 'snapped'
  if (reached(slackSeconds, SLIP_SECONDS)) return 'slipped'
  return null
}

/**
 * 走一幀：deltaSeconds 這一幀的秒數（最多算 0.1）、holding 有沒有按住收線、random（0～1）決定魚有沒有猛拉。
 * 回傳新的狀態（progress 是綠色累積秒數 ÷ 3，離開綠色時停住）；已經有結果就不變
 */
export function stepReel(reel, { deltaSeconds, holding, random = Math.random }) {
  if (reel.result !== null) {
    return reel
  }
  const seconds = Math.min(deltaSeconds, MAX_FRAME_SECONDS)
  const pull = holding ? REEL_IN_PER_SECOND : -SLACKEN_PER_SECOND
  const yanked = random() < YANKS_PER_SECOND * seconds
  const tension = clampTension(reel.tension + pull * seconds + (yanked ? YANK_TENSION : 0))
  const zone = zoneOf(tension)
  const greenSeconds = reel.greenSeconds + (zone === 'good' ? seconds : 0)
  const tightSeconds = zone === 'tight' ? reel.tightSeconds + seconds : 0
  const slackSeconds = zone === 'slack' ? reel.slackSeconds + seconds : 0
  const next = { tension, zone, greenSeconds, tightSeconds, slackSeconds }
  const result = resultOf(next)
  const progress = result === 'caught' ? 1 : Math.min(greenSeconds / CATCH_SECONDS, 1)
  return { ...next, progress, result }
}
