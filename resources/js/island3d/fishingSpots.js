// #233 港灣釣點：每個釣點是一個和部落格子一樣大的六角格，中心在海岸線上（一半砂石、一半海）。
// 座標寫在 islandMap.js 的 ISLAND_MAP.fishingSpots；這裡是用到它的規則：在哪一格、在不在水邊、
// 點到海上要走去哪。地圖 map 要有 hexRadius、fishingSpots、coast（海岸線的頂點）。不依賴 three.js，
// 也不 import islandMap（islandMap 的找路點要用這裡算的水邊落點）。
import { closestOnSegment, hexVertices, isInsideHex } from './hexBounds'
import { isInPolygon } from './landmarks'

/** 離海岸線多近算「在水邊」（可以釣魚） */
export const WATER_EDGE_DISTANCE = 2
/** 點到海上時，目的地從海岸線往陸地內移多少 */
export const LANDING_INSET = 1

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const edgesOf = (polygon) =>
  polygon.map((from, i) => ({ from, to: polygon[(i + 1) % polygon.length] }))

/** 海岸線上離 point 最近的點，和那一段海岸線；等距時取頂點順序在前的那段 */
function nearestOnCoast(point, coast) {
  return edgesOf(coast)
    .map((edge) => ({ edge, at: closestOnSegment(point, edge.from, edge.to) }))
    .reduce((best, candidate) =>
      distance(candidate.at, point) < distance(best.at, point) ? candidate : best
    )
}

// 剛好在海岸線上的點因為小數誤差會差一點點，差在這個範圍內都算在海岸線上（和 walkable.js 的容許值相同）
const COAST_TOLERANCE = 1e-9

/** 點在陸地上：海岸線以內，或在海岸線上（容許 COAST_TOLERANCE）。可走範圍與水邊都用這一個判斷 */
export function isOnLand(point, coast) {
  return isInPolygon(point, coast) || coastDistance(point, coast) <= COAST_TOLERANCE
}

/** 點離海岸線多遠 */
export function coastDistance(point, coast) {
  return distance(point, nearestOnCoast(point, coast).at)
}

/** 這一點在第幾個釣點格裡（0 起算）；不在任何釣點格裡是 null */
export function fishingSpotAt(point, map) {
  const index = (map.fishingSpots ?? []).findIndex((spot) =>
    isInsideHex(point, map.hexRadius, spot)
  )
  return index === -1 ? null : index
}

/** 在水邊（在釣點格內、在陸地上、離海岸線 WATER_EDGE_DISTANCE 以內）時回傳第幾個釣點格，否則 null */
export function waterEdgeAt(point, map) {
  const index = fishingSpotAt(point, map)
  if (index === null || !isOnLand(point, map.coast)) {
    return null
  }
  return coastDistance(point, map.coast) <= WATER_EDGE_DISTANCE ? index : null
}

/**
 * 點擊海面時的目的地：點在某個釣點格的海那一側 → 海岸線上離點擊最近的點，再往陸地內移 LANDING_INSET
 * （沿著點擊位置到那一點的方向繼續走）；這樣算出的點不在那一格的陸地上時（規格修訂 2），改用那一格的
 * 固定水邊落點（fishingLandings）。其他情況（陸地上、釣點格外的海）是 null。釣點格裡沒有障礙物，
 * 在格內的陸地上就走得到
 */
export function waterEdgeTarget(tap, map) {
  const index = fishingSpotAt(tap, map)
  if (index === null || isOnLand(tap, map.coast)) {
    return null
  }
  const { at } = nearestOnCoast(tap, map.coast)
  const gap = distance(at, tap)
  const target = {
    x: at.x + ((at.x - tap.x) / gap) * LANDING_INSET,
    z: at.z + ((at.z - tap.z) / gap) * LANDING_INSET,
  }
  const usable =
    isInsideHex(target, map.hexRadius, map.fishingSpots[index]) && isOnLand(target, map.coast)
  return usable ? target : landingOf(map.fishingSpots[index], map.coast)
}

/**
 * 每個釣點格的水邊落點（找路用的路線點）：海岸線上離格子中心最近的點，沿那一段海岸線朝陸地的法線
 * 往內移 LANDING_INSET。依 fishingSpots 的順序
 */
export function fishingLandings(map) {
  return (map.fishingSpots ?? []).map((spot) => landingOf(spot, map.coast))
}

/** 一段海岸線朝陸地那一側的法線（長度 1） */
function inwardNormal(edge, coast) {
  const turn = Math.sign(
    coast.reduce((sum, a, i) => {
      const b = coast[(i + 1) % coast.length]
      return sum + a.x * b.z - b.x * a.z
    }, 0)
  )
  const length = distance(edge.from, edge.to)
  return {
    x: (-(edge.to.z - edge.from.z) / length) * turn,
    z: ((edge.to.x - edge.from.x) / length) * turn,
  }
}

/** 一個釣點格的固定水邊落點（見 fishingLandings） */
function landingOf(spot, coast) {
  const { edge, at } = nearestOnCoast(spot, coast)
  const inward = inwardNormal(edge, coast)
  return { x: at.x + inward.x * LANDING_INSET, z: at.z + inward.z * LANDING_INSET }
}

/**
 * 釣點格裡陸地那一塊的外框（畫砂石用）：海岸線多邊形被六角格裁切（Sutherland–Hodgman，
 * 裁切用的六角格是凸的，海岸線可以是凹的）。頂點順序同海岸線
 */
export function landOutline(spot, map) {
  const hex = hexVertices(map.hexRadius, spot)
  return hex.reduce((subject, a, i) => {
    const b = hex[(i + 1) % hex.length]
    // 六角格頂點逆時針：點在 a→b 左側（或邊上）算在裡面
    const side = (p) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)
    const crossing = (p, q) => {
      const t = side(p) / (side(p) - side(q))
      return { x: p.x + (q.x - p.x) * t, z: p.z + (q.z - p.z) * t }
    }
    return subject.flatMap((p, k) => {
      const q = subject[(k + 1) % subject.length]
      const pIn = side(p) >= 0
      const qIn = side(q) >= 0
      if (pIn && qIn) return [q]
      if (pIn) return [crossing(p, q)]
      if (qIn) return [crossing(p, q), q]
      return []
    })
  }, map.coast)
}

/** 站在 point 時面海的方向（長度 1）：朝海岸線上最近的那一點；剛好站在海岸線上時朝那段海岸線的外側 */
export function seaDirection(point, map) {
  const { edge, at } = nearestOnCoast(point, map.coast)
  const gap = distance(at, point)
  if (gap > 0) {
    return { x: (at.x - point.x) / gap, z: (at.z - point.z) / gap }
  }
  const inward = inwardNormal(edge, map.coast)
  return { x: -inward.x, z: -inward.z }
}

/**
 * 點一下畫面要走去哪（#233 驗收條件 5）：ground 是點擊射線碰到地面（y = 0）的位置、sea 是碰到海面的位置
 * （鏡頭斜看時兩者水平位置不同）。射線從上往下，先碰到看得到的表面：地面那一點在陸地上 → 點到的是岸上，
 * 回傳 ground；否則看海面那一點，在某個釣點格的海上 → 那一點的水邊落點；其他情況 → ground
 */
export function tapDestination({ ground, sea }, map) {
  if (isOnLand(ground, map.coast) || !sea) {
    return ground
  }
  return waterEdgeTarget(sea, map) ?? ground
}

// ── #243 釣魚的叔叔 ──

/** 玩家離叔叔多近可以找他聊、叔叔會停下來 */
export const UNCLE_TALK_DISTANCE = 3
// 叔叔的釣魚位置：在格子裡每隔 UNCLE_GRID 取一點，離海岸線在 UNCLE_COAST_GAP 範圍裡（水邊裡、不貼著海），
// 從離海岸線最近點（格子中心算）近的開始挑，兩個位置至少隔 UNCLE_SPREAD，最多取 UNCLE_MAX_SPOTS 個
const UNCLE_GRID = 0.5
const UNCLE_COAST_GAP = { min: 0.6, max: 1.6 }
const UNCLE_SPREAD = 2.5
const UNCLE_MAX_SPOTS = 3
// 離水邊落點至少多遠（不擋住玩家站的地方）；檢查走動路線時每隔多遠看一點
const UNCLE_LANDING_GAP = 1.5
const UNCLE_PATH_STEP = 0.25
/** 叔叔可以在 point 釣魚：在那一格的陸地上、在水邊裡、不擋住水邊落點 */
function uncleCanFish(point, spot, landing, map) {
  const gap = coastDistance(point, map.coast)
  return (
    isInsideHex(point, map.hexRadius, spot) &&
    isOnLand(point, map.coast) &&
    gap >= UNCLE_COAST_GAP.min &&
    gap <= UNCLE_COAST_GAP.max &&
    distance(point, landing) >= UNCLE_LANDING_GAP
  )
}

/** 格子範圍裡每隔 UNCLE_GRID 的點（先 x 再 z，順序固定） */
function gridPoints(spot, radius) {
  const count = Math.floor(radius / UNCLE_GRID)
  const offsets = Array.from({ length: count * 2 + 1 }, (_, k) => (k - count) * UNCLE_GRID)
  return offsets.flatMap((dx) => offsets.map((dz) => ({ x: spot.x + dx, z: spot.z + dz })))
}

/** 從 from 直走到 to 都在那一格的陸地上 */
function uncleCanWalk(from, to, spot, map) {
  const steps = Math.max(1, Math.ceil(distance(from, to) / UNCLE_PATH_STEP))
  return Array.from({ length: steps + 1 }, (_, k) => ({
    x: from.x + ((to.x - from.x) * k) / steps,
    z: from.z + ((to.z - from.z) * k) / steps,
  })).every((point) => isInsideHex(point, map.hexRadius, spot) && isOnLand(point, map.coast))
}

/** 釣魚位置依序走一圈（最後一個走回第一個）的每一段都走得到 */
const walkableLoop = (points, spot, map) =>
  points.every((from, k) => uncleCanWalk(from, points[(k + 1) % points.length], spot, map))

/**
 * 一個釣點格叔叔的釣魚位置：水邊裡站得了的點，從離「海岸線上離格子中心最近的點」近的開始挑；
 * 跟已挑的都隔 UNCLE_SPREAD 以上、加進去之後一圈都走得到才收，最多 UNCLE_MAX_SPOTS 個
 */
function uncleSpotsOf(spot, map) {
  const { at } = nearestOnCoast(spot, map.coast)
  const landing = landingOf(spot, map.coast)
  return gridPoints(spot, map.hexRadius)
    .filter((point) => uncleCanFish(point, spot, landing, map))
    .sort((a, b) => distance(a, at) - distance(b, at))
    .reduce((chosen, point) => {
      if (chosen.length >= UNCLE_MAX_SPOTS) return chosen
      if (chosen.some((other) => distance(other, point) < UNCLE_SPREAD)) return chosen
      const next = [...chosen, point]
      return walkableLoop(next, spot, map) ? next : chosen
    }, [])
}

/** 每個釣點格叔叔的釣魚位置（2～3 個），依 fishingSpots 的順序 */
export function uncleFishingSpots(map) {
  return (map.fishingSpots ?? []).map((spot) => uncleSpotsOf(spot, map))
}

/**
 * 在第幾格的叔叔旁邊（UNCLE_TALK_DISTANCE 以內）；都不是時 null。positions 是每位叔叔現在的位置。
 * 在水邊也算（點叔叔可以聊；空白鍵在水邊照 #233 甩竿，由畫面決定）
 */
export function uncleNearby(point, positions) {
  const index = positions.findIndex((uncle) => distance(uncle, point) <= UNCLE_TALK_DISTANCE)
  return index === -1 ? null : index
}
