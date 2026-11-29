// 魚島 3D：釣點的海浪與魚影（#244）。每個釣點格沿著格內真實海岸線有 12 段白浪，各自的節奏不同（看不出規律）；
// 海那一半有 5 條小魚影各自繞一圈游。這裡只算位置、亮度、朝向，不依賴 three.js；畫出來在 seaLifeMeshes.js。
// 配置用固定種子的亂數排，同一格每次載入都一樣。
import { seededRandom } from './family'
import { coastDistance, isOnLand } from './fishingSpots'
import { hexVertices, isInsideHex } from './hexBounds'

export const FOAM_PER_SPOT = 12
/** 每段白浪拍一次岸的週期（秒） */
export const FOAM_PERIOD_SECONDS = { min: 1.6, max: 3.4 }
/** 岸邊位置（一拍裡最靠岸時）離海岸線最遠多少 */
export const FOAM_REST_MAX_DISTANCE = 0.6
/** 一拍開始時從岸邊位置往海推出多遠 */
export const FOAM_PUSH = 1
// 岸邊位置離海岸線多遠（在上限內隨機）、每段一半的長度（排不下時縮短，最短到 FOAM_MIN_HALF_LENGTH）
const FOAM_REST_OFFSET = { min: 0.2, max: 0.45 }
const FOAM_HALF_LENGTH = { min: 0.5, max: 0.8 }
const FOAM_MIN_HALF_LENGTH = 0.15
const FOAM_SHRINK = 0.8
// 每段沿海岸線的位置在平均分配的位置上前後偏移多少（佔一份的比例）
const FOAM_JITTER = 0.3
// 格內海岸線兩端各留多長不排白浪（推出去的距離＋最長的半段）
const FOAM_END_MARGIN = FOAM_PUSH + FOAM_HALF_LENGTH.max
// 排不下時沿海岸線往兩邊挪：每次挪多遠、最多挪幾次
const FOAM_SLIDE = 0.4
const FOAM_SLIDE_STEPS = 10
// 挪位置時長度、離岸距離都取範圍的中間值
const MIDDLE = () => 0.5
// 判斷哪一側是海：從海岸線往外試探多遠
const SEAWARD_PROBE = 0.05
// 一拍（0～1）：推到岸邊的時間點、最亮的時間點、最亮的亮度；減少動態效果時的固定亮度
const FOAM_ARRIVE = 0.6
const FOAM_PEAK = 0.4
const FOAM_MAX_OPACITY = 0.9
const FOAM_STILL_OPACITY = 0.7
/** 偶爾打上岸（規格修訂 1）：每一拍打上岸的機會、衝上陸地多遠（離海岸線） */
export const FOAM_WASH_CHANCE = 0.1
export const FOAM_WASH_DEPTH = { min: 0.4, max: 0.8 }
// 決定哪幾拍打上岸的亂數：每段一個種子，第幾拍再往後錯開
const WASH_SEED_RANGE = 2 ** 31
const WASH_BEAT_STEP = 104729

export const FISH_PER_SPOT = 5
/** 畫質降到「低」時每格只顯示幾條 */
export const FISH_SHOWN_LOW = 2
/** 魚影離海岸線至少多遠 */
export const FISH_MIN_COAST_DISTANCE = 1
// 魚影繞一圈的路線：橢圓長半徑、短半徑佔長半徑的比例、一圈幾秒
const FISH_RADIUS = { min: 1.2, max: 3 }
const FISH_FLATNESS = { min: 0.4, max: 0.8 }
const FISH_PERIOD_SECONDS = { min: 6, max: 10 }
// 挑路線時：路線中心在格子半徑幾成以內、檢查路線上幾個點、離格邊與海岸線多留的距離（點與點之間不會出界）、最多試幾次
const FISH_CENTER_REACH = 0.85
const FISH_ROUTE_SAMPLES = 72
const FISH_ROUTE_MARGIN = 0.4
const FISH_MAX_TRIES = 500

/** 玩家離釣點格中心幾個格子半徑以內才顯示 */
const VISIBLE_HEX_RADII = 3

// 不同釣點格、白浪與魚影各用不同的種子
const SEED_STEP = 7919
const FOAM_SEED = 101
const FISH_SEED = 202
const FULL_TURN = Math.PI * 2

const between = (low, high, random) => low + random() * (high - low)
const add = (p, v, k = 1) => ({ x: p.x + v.x * k, z: p.z + v.z * k })
const lengthOf = (v) => Math.hypot(v.x, v.z)
const unit = (v) => ({ x: v.x / lengthOf(v), z: v.z / lengthOf(v) })
const mod = (value, base) => ((value % base) + base) % base

/** 線段 from→to 被凸多邊形（頂點逆時針）裁切後留下的那一段；整段在外面時是 null（Cyrus–Beck） */
function clipToConvex(from, to, polygon) {
  let enter = 0
  let leave = 1
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    const side = (p) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)
    const start = side(from)
    const change = side(to) - start
    if (change === 0) {
      if (start < 0) return null
    } else if (change > 0) {
      enter = Math.max(enter, -start / change)
    } else {
      leave = Math.min(leave, -start / change)
    }
  }
  if (enter >= leave) return null
  const at = (t) => ({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t })
  return { from: at(enter), to: at(leave) }
}

/** 釣點格裡的真實海岸線：海岸線每一段落在六角格內的部分（不含六角格裁切出來的邊） */
export function spotCoast(spot, map) {
  const hex = hexVertices(map.hexRadius, spot)
  return map.coast
    .map((from, i) => clipToConvex(from, map.coast[(i + 1) % map.coast.length], hex))
    .filter(
      (piece) =>
        piece !== null &&
        lengthOf({ x: piece.to.x - piece.from.x, z: piece.to.z - piece.from.z }) > 0
    )
}

/** 沿著格內海岸線走 distance 的那一點與那一段的方向 */
function alongCoast(pieces, distance) {
  let left = distance
  for (const { from, to } of pieces) {
    const direction = { x: to.x - from.x, z: to.z - from.z }
    const length = lengthOf(direction)
    if (left <= length) {
      return { at: add(from, unit(direction), left), along: unit(direction) }
    }
    left -= length
  }
  const { from, to } = pieces[pieces.length - 1]
  return { at: to, along: unit({ x: to.x - from.x, z: to.z - from.z }) }
}

/** 垂直於海岸線、朝海的方向 */
function seaward(at, along, coast) {
  const normal = { x: -along.z, z: along.x }
  return isOnLand(add(at, normal, SEAWARD_PROBE), coast) ? { x: -normal.x, z: -normal.z } : normal
}

const segmentEnds = (center, along, halfLength) => [
  add(center, along, -halfLength),
  add(center, along, halfLength),
  center,
]

/**
 * 一段白浪在岸邊位置與推出去時，兩端與中心都在格內、在海上、離海岸線不超過上限；
 * 打上岸衝到最遠時都在格內，到了陸地上的點離海岸線不超過 FOAM_WASH_DEPTH.max
 */
function foamFits(segment, spot, map) {
  const { rest, along, seaward: out, halfLength, restOffset } = segment
  const washed = add(rest, out, -(restOffset + FOAM_WASH_DEPTH.max))
  const washFits = segmentEnds(washed, along, halfLength).every(
    (p) =>
      isInsideHex(p, map.hexRadius, spot) &&
      coastDistance(p, map.coast) <=
        (isOnLand(p, map.coast) ? FOAM_WASH_DEPTH.max : FOAM_REST_MAX_DISTANCE + FOAM_PUSH)
  )
  const fits = (center, maxDistance) =>
    segmentEnds(center, along, halfLength).every(
      (p) =>
        isInsideHex(p, map.hexRadius, spot) &&
        !isOnLand(p, map.coast) &&
        coastDistance(p, map.coast) <= maxDistance
    )
  return (
    washFits &&
    fits(rest, FOAM_REST_MAX_DISTANCE) &&
    fits(add(rest, out, FOAM_PUSH), FOAM_REST_MAX_DISTANCE + FOAM_PUSH)
  )
}

/** 排一段白浪：太長排不下就縮短 */
function placeFoam({ at, along }, spot, map, random) {
  const out = seaward(at, along, map.coast)
  const restOffset = between(FOAM_REST_OFFSET.min, FOAM_REST_OFFSET.max, random)
  const segment = {
    rest: add(at, out, restOffset),
    restOffset,
    along,
    seaward: out,
    halfLength: between(FOAM_HALF_LENGTH.min, FOAM_HALF_LENGTH.max, random),
  }
  while (!foamFits(segment, spot, map) && segment.halfLength > FOAM_MIN_HALF_LENGTH) {
    segment.halfLength *= FOAM_SHRINK
  }
  return segment
}

/**
 * 在沿海岸線 distance 的地方排一段白浪；那裡排不下（例如海岸線出格又進格的轉角）就往兩邊挪著找。
 * 亂數只在第一次抽，挪位置時沿用，同一格每次排出來一樣
 */
function placeFoamNear(pieces, distance, total, spot, map, random) {
  const first = placeFoam(alongCoast(pieces, distance), spot, map, random)
  for (let step = 1; !foamFits(first, spot, map) && step <= FOAM_SLIDE_STEPS; step += 1) {
    for (const sign of [1, -1]) {
      const along = Math.min(total, Math.max(0, distance + sign * step * FOAM_SLIDE))
      const moved = placeFoam(alongCoast(pieces, along), spot, map, MIDDLE)
      if (foamFits(moved, spot, map)) {
        return moved
      }
    }
  }
  return first
}

/**
 * 第 index 個釣點格的 12 段白浪：沿格內海岸線大致平均排開（位置有小偏移）。
 * 每段 { rest 岸邊位置的中心, restOffset 岸邊位置離海岸線多遠, along 沿海岸的方向, seaward 朝海的方向, halfLength,
 *   periodSeconds, phaseSeconds, washSeed 決定哪幾拍打上岸 }
 */
export function foamSegments(spot, map, index) {
  const random = seededRandom(index * SEED_STEP + FOAM_SEED)
  const pieces = spotCoast(spot, map)
  const total = pieces.reduce(
    (sum, { from, to }) => sum + lengthOf({ x: to.x - from.x, z: to.z - from.z }),
    0
  )
  // 格內海岸線兩端靠近格邊，推出去會出格：兩端各留一段不排
  const margin = Math.min(FOAM_END_MARGIN, total / 4)
  return Array.from({ length: FOAM_PER_SPOT }, (_, k) => {
    const share = (k + 0.5 + between(-FOAM_JITTER, FOAM_JITTER, random)) / FOAM_PER_SPOT
    const distance = margin + share * (total - 2 * margin)
    const segment = placeFoamNear(pieces, distance, total, spot, map, random)
    const periodSeconds = between(FOAM_PERIOD_SECONDS.min, FOAM_PERIOD_SECONDS.max, random)
    const phaseSeconds = random() * periodSeconds
    return {
      ...segment,
      periodSeconds,
      phaseSeconds,
      washSeed: Math.floor(random() * WASH_SEED_RANGE),
    }
  })
}

/** 一拍的進度 progress（0～1）時的亮度：0 → 最亮 → 淡掉 */
function foamOpacity(progress) {
  if (progress < FOAM_PEAK) {
    return FOAM_MAX_OPACITY * (progress / FOAM_PEAK)
  }
  return FOAM_MAX_OPACITY * (1 - (progress - FOAM_PEAK) / (1 - FOAM_PEAK))
}

/** 這段白浪第 beat 拍打不打上岸：打上岸時回傳衝上陸地多遠，否則 null（固定種子，同一拍每次結果一樣） */
function washDepth(segment, beat) {
  const random = seededRandom(segment.washSeed + beat * WASH_BEAT_STEP)
  if (random() >= FOAM_WASH_CHANCE) {
    return null
  }
  return between(FOAM_WASH_DEPTH.min, FOAM_WASH_DEPTH.max, random)
}

/**
 * 一拍的進度 progress 時離岸邊位置多遠（朝海為正）：從推出 FOAM_PUSH 的地方減速推到 target，之後淡掉。
 * 平常 target 是 0（停在岸邊位置）；打上岸時 target 在陸地上，推到之後退回海岸線
 */
function foamOffset(progress, target, retreatTo) {
  const arrived = Math.min(progress / FOAM_ARRIVE, 1)
  if (arrived < 1) {
    return target + (FOAM_PUSH - target) * (1 - arrived) ** 2
  }
  return target + (retreatTo - target) * ((progress - FOAM_ARRIVE) / (1 - FOAM_ARRIVE))
}

/**
 * 這段白浪在 seconds 時的 { center, from, to, opacity, ashore 這一拍打上岸 }；
 * 減少動態效果時固定在岸邊位置、固定亮度、不打上岸
 */
export function foamState(segment, seconds, { reducedMotion = false } = {}) {
  const { rest, restOffset, along, seaward: out, halfLength, periodSeconds, phaseSeconds } = segment
  if (reducedMotion) {
    const [from, to] = segmentEnds(rest, along, halfLength)
    return { center: rest, from, to, opacity: FOAM_STILL_OPACITY, ashore: false }
  }
  const beats = (seconds + phaseSeconds) / periodSeconds
  const progress = mod(beats, 1)
  const depth = washDepth(segment, Math.floor(beats))
  const offset =
    depth === null
      ? foamOffset(progress, 0, 0)
      : foamOffset(progress, -(restOffset + depth), -restOffset)
  const center = add(rest, out, offset)
  const [from, to] = segmentEnds(center, along, halfLength)
  return { center, from, to, opacity: foamOpacity(progress), ashore: depth !== null }
}

/** 橢圓路線上角度 angle 的點 */
function routePoint({ center, radius, flatness, rotation }, angle) {
  const local = { x: radius * Math.cos(angle), z: radius * flatness * Math.sin(angle) }
  return {
    x: center.x + local.x * Math.cos(rotation) - local.z * Math.sin(rotation),
    z: center.z + local.x * Math.sin(rotation) + local.z * Math.cos(rotation),
  }
}

/** 整圈路線都在格內（離格邊留一點）、海上、離海岸線夠遠 */
function routeFits(route, spot, map) {
  return Array.from({ length: FISH_ROUTE_SAMPLES }, (_, i) =>
    routePoint(route, (FULL_TURN * i) / FISH_ROUTE_SAMPLES)
  ).every(
    (p) =>
      isInsideHex(p, map.hexRadius - FISH_ROUTE_MARGIN, spot) &&
      !isOnLand(p, map.coast) &&
      coastDistance(p, map.coast) >= FISH_MIN_COAST_DISTANCE + FISH_ROUTE_MARGIN
  )
}

function randomRoute(spot, map, random) {
  const reach = map.hexRadius * FISH_CENTER_REACH * Math.sqrt(random())
  const angle = random() * FULL_TURN
  const periodSeconds = between(FISH_PERIOD_SECONDS.min, FISH_PERIOD_SECONDS.max, random)
  return {
    center: { x: spot.x + reach * Math.cos(angle), z: spot.z + reach * Math.sin(angle) },
    radius: between(FISH_RADIUS.min, FISH_RADIUS.max, random),
    flatness: between(FISH_FLATNESS.min, FISH_FLATNESS.max, random),
    rotation: random() * Math.PI,
    direction: random() < 0.5 ? 1 : -1,
    periodSeconds,
    phaseSeconds: random() * periodSeconds,
  }
}

/**
 * 第 index 個釣點格的 5 條魚影，每條一圈橢圓路線：
 * { center, radius, flatness, rotation, direction 1 逆時針／-1 順時針, periodSeconds 一圈幾秒, phaseSeconds }
 */
export function fishSchool(spot, map, index) {
  const random = seededRandom(index * SEED_STEP + FISH_SEED)
  return Array.from({ length: FISH_PER_SPOT }, () => {
    for (let tries = 0; tries < FISH_MAX_TRIES; tries += 1) {
      const route = randomRoute(spot, map, random)
      if (routeFits(route, spot, map)) {
        return route
      }
    }
    throw new Error(`釣點格 ${index} 排不出魚影路線`)
  })
}

/** 這條魚影在 seconds 時的 { position, heading 頭朝的方向（長度 1） }；減少動態效果時停在路線起點 */
export function fishState(fish, seconds, { reducedMotion = false } = {}) {
  const { radius, flatness, rotation, direction, periodSeconds, phaseSeconds } = fish
  const angle = reducedMotion
    ? 0
    : (direction * FULL_TURN * (seconds + phaseSeconds)) / periodSeconds
  // 沿路線前進的方向：角度對時間的變化（direction 決定順逆時針）
  const tangent = {
    x: -radius * Math.sin(angle) * direction,
    z: radius * flatness * Math.cos(angle) * direction,
  }
  return {
    position: routePoint(fish, angle),
    heading: unit({
      x: tangent.x * Math.cos(rotation) - tangent.z * Math.sin(rotation),
      z: tangent.x * Math.sin(rotation) + tangent.z * Math.cos(rotation),
    }),
  }
}

/** 這個畫質每格顯示幾條魚影 */
export function fishShown(level) {
  return level === 'low' ? FISH_SHOWN_LOW : FISH_PER_SPOT
}

/** 玩家在 player 時，這個釣點格的白浪與魚影要不要顯示 */
export function seaLifeVisible(player, spot, hexRadius) {
  return Math.hypot(player.x - spot.x, player.z - spot.z) <= hexRadius * VISIBLE_HEX_RADII
}
