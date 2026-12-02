// #308 魚島的天色：天空、海、兩盞燈跟著台灣時間（Asia/Taipei）變，不看玩家裝置的時區設定。不依賴 three.js。
// 關鍵時間點之間依分鐘線性漸變；顏色在 sRGB 十六進位上逐色內插（不用 three.js 的 Color.lerp，它在線性色彩空間內插）

const MINUTES_PER_HOUR = 60
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR
const at = (hour, minute = 0) => hour * MINUTES_PER_HOUR + minute

/** 白天兩盞燈的強度（本案之前 scene.js 的值）；其他時段乘上亮度比例 */
export const SKY_LIGHT_INTENSITY = 1.6
export const SUN_INTENSITY = 1.8

// 各時段的樣子：sky 天空背景、sea 海（也是半球燈的地面色）、hemisphereSky 半球燈天空色、sun 方向光、
// brightness 亮度比例（兩盞燈的強度 ÷ 白天的強度）。白天是本案之前的值，不可改
export const DAYTIME = {
  sky: '#e6f6fa',
  sea: '#8fd0e6',
  hemisphereSky: '#ffffff',
  sun: '#ffffff',
  brightness: 1,
}
const GOLDEN_HOUR = {
  sky: '#f9d79a',
  sea: '#6fa9bd',
  hemisphereSky: '#ffe2b0',
  sun: '#ffd08a',
  brightness: 0.85,
}
const DUSK = {
  sky: '#9d6467',
  sea: '#3d5f7f',
  hemisphereSky: '#c89ab0',
  sun: '#ff9a5a',
  brightness: 0.6,
}
const NIGHT = {
  sky: '#142245',
  sea: '#14304f',
  hemisphereSky: '#8090c0',
  sun: '#c8d4f0',
  brightness: 0.4,
}

// 關鍵時間點（由早到晚）；最後一個到隔天第一個之間（18:00～05:00）都是夜晚
const KEYFRAMES = [
  { minute: at(5), look: NIGHT },
  { minute: at(6), look: DAYTIME },
  { minute: at(16), look: DAYTIME },
  { minute: at(17, 30), look: GOLDEN_HOUR },
  { minute: at(17, 45), look: DUSK },
  { minute: at(18), look: NIGHT },
]

const COLOR_KEYS = ['sky', 'sea', 'hemisphereSky', 'sun']

/** 多久重算一次天色 */
const DAYLIGHT_INTERVAL_MS = 60_000

const taipeiClock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Taipei',
  hour: 'numeric',
  minute: 'numeric',
  hourCycle: 'h23',
})

/** now 這一刻是台灣時間當天的第幾分鐘（0～1439，秒數不計） */
export function taipeiMinuteOfDay(now) {
  const parts = Object.fromEntries(
    taipeiClock.formatToParts(now).map(({ type, value }) => [type, value])
  )
  return at(Number(parts.hour), Number(parts.minute))
}

const hexChannels = (hex) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16))
const channelHex = (value) => value.toString(16).padStart(2, '0')
const lerp = (from, to, t) => from + (to - from) * t

/** sRGB 十六進位色逐色線性內插，四捨五入成整數 */
function mixColor(from, to, t) {
  const target = hexChannels(to)
  return `#${hexChannels(from)
    .map((channel, index) => channelHex(Math.round(lerp(channel, target[index], t))))
    .join('')}`
}

/** minute 落在哪兩個關鍵點之間，以及走到第幾成（跨午夜時繞回前一天的最後一個關鍵點） */
function segmentAt(minute) {
  const nextIndex = KEYFRAMES.findIndex((keyframe) => keyframe.minute > minute)
  const next = KEYFRAMES[nextIndex === -1 ? 0 : nextIndex]
  const previous = KEYFRAMES.at(nextIndex <= 0 ? -1 : nextIndex - 1)
  const length = (next.minute - previous.minute + MINUTES_PER_DAY) % MINUTES_PER_DAY
  const passed = (minute - previous.minute + MINUTES_PER_DAY) % MINUTES_PER_DAY
  return { from: previous.look, to: next.look, t: passed / length }
}

/**
 * now 這一刻的天色：{ sky, sea, hemisphereSky, hemisphereGround, sun（十六進位色）,
 * brightness 亮度比例, skyLightIntensity 半球燈強度, sunIntensity 方向光強度 }
 */
export function daylightAt(now) {
  const { from, to, t } = segmentAt(taipeiMinuteOfDay(now))
  const colors = Object.fromEntries(COLOR_KEYS.map((key) => [key, mixColor(from[key], to[key], t)]))
  const brightness = lerp(from.brightness, to.brightness, t)
  return {
    ...colors,
    hemisphereGround: colors.sea,
    brightness,
    skyLightIntensity: SKY_LIGHT_INTENSITY * brightness,
    sunIntensity: SUN_INTENSITY * brightness,
  }
}

/** 回傳 due(now 毫秒)：第一次與距離上次滿 1 分鐘時回傳 true（該重算天色了） */
export function createDaylightTicker() {
  let last = null
  return (now) => {
    if (last !== null && now - last < DAYLIGHT_INTERVAL_MS) {
      return false
    }
    last = now
    return true
  }
}
