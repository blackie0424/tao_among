// 魚島 3D：哪裡可以走（#200 驗收條件 3）。可走範圍＝所有部落格子 ∪ 釣點格（#233）∪ 所有公路（中線加路寬），
// 地圖有海岸線（map.coast）時再和海岸線以內取交集（#233：釣點格的海那一半、伸出海岸的路面都不能走）。
// 不依賴 three.js。地圖資料的格式見 islandMap.js。
//
// 「直線整段可走」不用取樣：每個格子、每段公路都是凸的形狀，一條直線和它重疊的部分
// 是連續的一段。把每個形狀重疊的那一段算出來，看它們接起來有沒有蓋滿整條直線。
// 直線上的位置用 0～1 表示（0 是起點、1 是終點），一段寫成 [開始, 結束]。
import { clampToHex, closestOnSegment, hexVertices, isInsideHex } from './hexBounds'
import { isOnLand } from './fishingSpots'
import { roadSegments, tribeHexes } from './islandMap'
import { isInPolygon } from './landmarks'

// 剛好在邊上的點因為小數誤差會差一點點，差在這個範圍內都算在邊上
const EDGE_TOLERANCE = 1e-9
// 算直線和形狀重疊的那一段時用一半的容許值：算出來的端點一定被 isWalkable 認定可走
const SPAN_TOLERANCE = EDGE_TOLERANCE / 2
// 直線和邊幾乎平行時不算交點
const PARALLEL_LIMIT = 1e-12
// 擋路的東西往內縮這麼多才算擋住：剛好在邊上的點可以站，也可以沿著邊、往外走（#201）
const OBSTACLE_SHRINK = -EDGE_TOLERANCE

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const copy = (point) => ({ x: point.x, z: point.z })
const pointAt = (from, to, t) => ({
  x: from.x + (to.x - from.x) * t,
  z: from.z + (to.z - from.z) * t,
})

/**
 * 直線 from–to 和凸多邊形重疊的那一段；沒有重疊是 null。vertices 的順序和 hexVertices 相同。
 * tolerance 是邊往外放寬多少（負的是往內縮）
 */
export function spanInPolygon(from, to, vertices, tolerance = SPAN_TOLERANCE) {
  let start = 0
  let end = 1
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i]
    const b = vertices[(i + 1) % vertices.length]
    const edgeX = b.x - a.x
    const edgeZ = b.z - a.z
    // 點在這條邊的內側 ⇔ side + t × slope >= 0
    const side = edgeX * (from.z - a.z) - edgeZ * (from.x - a.x)
    const slope = edgeX * (to.z - from.z) - edgeZ * (to.x - from.x)
    if (Math.abs(slope) < PARALLEL_LIMIT) {
      if (side < -tolerance) {
        return null
      }
      continue
    }
    const crossing = (-tolerance - side) / slope
    if (slope > 0) {
      start = Math.max(start, crossing)
    } else {
      end = Math.min(end, crossing)
    }
  }
  return start <= end ? [start, end] : null
}

/** 直線 from–to 和圓重疊的那一段；沒有重疊是 null */
function spanInDisc(from, to, center, radius) {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const a = dx * dx + dz * dz
  const b = 2 * (dx * (from.x - center.x) + dz * (from.z - center.z))
  const c = (from.x - center.x) ** 2 + (from.z - center.z) ** 2 - (radius + SPAN_TOLERANCE) ** 2
  const discriminant = b * b - 4 * a * c
  if (discriminant < 0) {
    return null
  }
  const root = Math.sqrt(discriminant)
  const start = Math.max(0, (-b - root) / (2 * a))
  const end = Math.min(1, (-b + root) / (2 * a))
  return start <= end ? [start, end] : null
}

/** 一段公路（中線 from–to 加路寬）的長方形部分的四個角，順序和 hexVertices 相同 */
function roadCorners({ from, to }, halfWidth) {
  const length = distance(from, to)
  const sideX = (-(to.z - from.z) / length) * halfWidth
  const sideZ = ((to.x - from.x) / length) * halfWidth
  return [
    { x: from.x - sideX, z: from.z - sideZ },
    { x: to.x - sideX, z: to.z - sideZ },
    { x: to.x + sideX, z: to.z + sideZ },
    { x: from.x + sideX, z: from.z + sideZ },
  ]
}

/**
 * 直線 from–to 和一段公路重疊的那一段。公路＝長方形加兩端的半圓，整個是凸的，
 * 所以重疊的部分是三塊各自重疊的那一段合起來的最外圍。
 */
function spanInRoad(from, to, road, halfWidth) {
  const spans = [
    spanInPolygon(from, to, road.corners),
    spanInDisc(from, to, road.from, halfWidth),
    spanInDisc(from, to, road.to, halfWidth),
  ].filter(Boolean)
  return spans.length === 0
    ? null
    : [Math.min(...spans.map(([start]) => start)), Math.max(...spans.map(([, end]) => end))]
}

/** 公路外的點拉回這一段公路最近的路邊 */
function clampToRoad(point, { from, to }, halfWidth) {
  const onCenterLine = closestOnSegment(point, from, to)
  const ratio = halfWidth / distance(point, onCenterLine)
  return {
    x: onCenterLine.x + (point.x - onCenterLine.x) * ratio,
    z: onCenterLine.z + (point.z - onCenterLine.z) * ratio,
  }
}

/** 從直線的起點出發，沿著一段接一段可走的部分，最遠能到哪（0～1）；起點就不可走是 null */
function reachAlong(spans, slack) {
  let reach = null
  for (const [start, end] of [...spans].sort((a, b) => a[0] - b[0])) {
    if (start > (reach ?? 0) + slack) {
      break
    }
    reach = Math.max(reach ?? 0, end)
  }
  return reach
}

/** 不可走的點拉回最近的可走位置：每個格子、每段公路各自最近的邊上那一點裡，取最近的 */
function nearestEdgePoint(point, { hexRadius, roadHalfWidth, tribes, fishingSpots = [] }, roads) {
  const candidates = [
    ...[...tribes.flatMap(tribeHexes), ...fishingSpots].map((center) =>
      clampToHex(point, hexRadius, center)
    ),
    ...roads.map((road) => clampToRoad(point, road, roadHalfWidth)),
  ]
  return candidates.reduce((best, candidate) =>
    distance(candidate, point) < distance(best, point) ? candidate : best
  )
}

/** 半徑 radius 的六角格頂點：center → hexVertices */
const hexOf = (radius) => (center) => hexVertices(radius, center)

/** 不可走的點拉回格子或路邊；拉回後還在海上（釣點格的海那一半）時再拉到海岸線上 */
function clampToEdge(point, map, roads, shore, isWalkable) {
  const edge = nearestEdgePoint(point, map, roads)
  if (isWalkable(edge)) {
    return edge
  }
  const ashore = shore.ashore(edge)
  return isWalkable(ashore) ? ashore : edge
}

/** 點是否在凸多邊形的裡面（不含邊上） */
function isInsideObstacle(point, vertices) {
  return vertices.every((a, i) => {
    const b = vertices[(i + 1) % vertices.length]
    return (b.x - a.x) * (point.z - a.z) - (b.z - a.z) * (point.x - a.x) > -OBSTACLE_SHRINK
  })
}

/** 擋路的東西裡的點推到它最近的邊上 */
function pushOutOfObstacle(point, vertices) {
  return vertices
    .map((a, i) => closestOnSegment(point, a, vertices[(i + 1) % vertices.length]))
    .reduce((best, candidate) =>
      distance(candidate, point) < distance(best, point) ? candidate : best
    )
}

/** 直線從起點往終點走，最早在哪裡（0～1）撞到擋路的東西；不會撞到是 1。只擦過邊、長度是 0 的不算 */
function firstBlock(from, to, obstacles, slack) {
  return obstacles
    .map((vertices) => spanInPolygon(from, to, vertices, OBSTACLE_SHRINK))
    .filter((span) => span !== null && span[1] - span[0] > slack)
    .reduce((first, [start]) => Math.min(first, start), 1)
}

/** 直線 from–to 和每個格子、每段公路重疊的那一段（沒有重疊的不列） */
function walkableSpans(from, to, hexes, roads, roadHalfWidth) {
  return [
    ...hexes.map((vertices) => spanInPolygon(from, to, vertices)),
    ...roads.map((road) => spanInRoad(from, to, road, roadHalfWidth)),
  ].filter(Boolean)
}

/** 直線 from–to 和海岸線每一條邊的交點位置（0～1），由小到大 */
function coastCrossings(from, to, coast) {
  const crossings = []
  coast.forEach((a, i) => {
    const b = coast[(i + 1) % coast.length]
    const denominator = (to.x - from.x) * (b.z - a.z) - (to.z - from.z) * (b.x - a.x)
    if (Math.abs(denominator) < PARALLEL_LIMIT) {
      return
    }
    const t = ((a.x - from.x) * (b.z - a.z) - (a.z - from.z) * (b.x - a.x)) / denominator
    const u = ((a.x - from.x) * (to.z - from.z) - (a.z - from.z) * (to.x - from.x)) / denominator
    if (t > 0 && t < 1 && u >= 0 && u <= 1) {
      crossings.push(t)
    }
  })
  return crossings.sort((p, q) => p - q)
}

/** 直線 from–to 在海岸線以內的幾段 [[開始, 結束]] */
function spansInsideCoast(from, to, coast) {
  const cuts = [0, ...coastCrossings(from, to, coast), 1]
  return cuts
    .slice(1)
    .map((end, i) => [cuts[i], end])
    .filter(([start, end]) => isInPolygon(pointAt(from, to, (start + end) / 2), coast))
}

/** 每一段可走的部分再和海岸線以內的部分取交集 */
function clipSpans(spans, insides) {
  return spans.flatMap(([start, end]) =>
    insides
      .map(([inStart, inEnd]) => [Math.max(start, inStart), Math.min(end, inEnd)])
      .filter(([clippedStart, clippedEnd]) => clippedStart <= clippedEnd)
  )
}

/** 海上的點拉回海岸線上最近的點（再往陸地內挪一點點，確定在岸上） */
function pullAshore(point, coast) {
  const ashore = coast
    .map((from, i) => closestOnSegment(point, from, coast[(i + 1) % coast.length]))
    .reduce((best, candidate) =>
      distance(candidate, point) < distance(best, point) ? candidate : best
    )
  const gap = distance(ashore, point)
  const nudge = gap === 0 ? 0 : EDGE_TOLERANCE / 2 / gap
  return { x: ashore.x + (ashore.x - point.x) * nudge, z: ashore.z + (ashore.z - point.z) * nudge }
}

/**
 * 海岸線的規則（#233）：onLand 點在不在陸地上、clip 把直線上可走的幾段再和海岸線以內取交集、
 * ashore 把海上的點拉回岸上。地圖沒有海岸線時都不裁切
 */
function coastRules(coast) {
  if (!coast) {
    return { onLand: () => true, clip: (from, to, spans) => spans, ashore: (point) => point }
  }
  return {
    onLand: (point) => isOnLand(point, coast),
    clip: (from, to, spans) => clipSpans(spans, spansInsideCoast(from, to, coast)),
    ashore: (point) => pullAshore(point, coast),
  }
}

/** 回傳 tribeAt(point)：這一點在哪個部落格子裡（代碼）；不在任何格子裡是 null */
function tribeLocator(tribes, hexRadius) {
  return (point) =>
    tribes.find((tribe) =>
      tribeHexes(tribe).some((center) => isInsideHex(point, hexRadius, center))
    )?.code ?? null
}

/** 點是否在任何一段公路上（中線加路寬） */
function isOnAnyRoad(point, roads, roadHalfWidth) {
  return roads.some(
    ({ from, to }) =>
      distance(point, closestOnSegment(point, from, to)) <= roadHalfWidth + EDGE_TOLERANCE
  )
}

/**
 * 回傳這張地圖的可走範圍判斷。obstacles 是擋路的東西（凸多邊形的頂點，順序和 hexVertices 相同；#201 的家屋四件），
 * 裡面不能走、邊上可以：
 * - isWalkable(point) 這一點能不能走
 * - clampToWalkable(point) 可走的點原樣回傳；不可走的點拉回最近的可走位置
 * - tribeAt(point) 這一點在哪個部落格子裡（代碼）；不在任何格子裡是 null
 * - isStraightWalkable(from, to) 兩點之間的直線是否整段可走
 * - reachToward(from, to) 從 from 往 to 直走，最遠走得到的那一點（整段可走就是 to）
 */
export function createWalkable(map, obstacles = []) {
  const { hexRadius, roadHalfWidth, tribes, coast } = map
  const fishingCenters = map.fishingSpots ?? []
  const hexes = [...tribes.flatMap(tribeHexes), ...fishingCenters].map(hexOf(hexRadius))
  const shore = coastRules(coast)
  const roads = roadSegments(map).map((segment) => ({
    ...segment,
    corners: roadCorners(segment, roadHalfWidth),
  }))

  const tribeAt = tribeLocator(tribes, hexRadius)
  const isOnRoad = (point) => isOnAnyRoad(point, roads, roadHalfWidth)
  const blockingAt = (point) => obstacles.find((vertices) => isInsideObstacle(point, vertices))

  const inFishingSpot = (point) =>
    fishingCenters.some((center) => isInsideHex(point, hexRadius, center))
  const isWalkable = (point) =>
    (tribeAt(point) !== null || isOnRoad(point) || inFishingSpot(point)) &&
    shore.onLand(point) &&
    blockingAt(point) === undefined

  const clampToWalkable = (point) => {
    if (isWalkable(point)) {
      return copy(point)
    }
    const obstacle = blockingAt(point)
    const pushed = obstacle && pushOutOfObstacle(point, obstacle)
    return pushed && isWalkable(pushed) ? pushed : clampToEdge(point, map, roads, shore, isWalkable)
  }

  /** 從 from 往 to 直走最遠能到直線的哪裡（0～1）；from 不可走是 null */
  const reachFraction = (from, to) => {
    const length = distance(from, to)
    if (length === 0) {
      return isWalkable(from) ? 1 : null
    }
    const slack = SPAN_TOLERANCE / length
    const spans = shore.clip(from, to, walkableSpans(from, to, hexes, roads, roadHalfWidth))
    const reach = reachAlong(spans, slack)
    return reach === null ? null : Math.min(reach, firstBlock(from, to, obstacles, slack))
  }

  const isStraightWalkable = (from, to) => (reachFraction(from, to) ?? 0) >= 1

  const reachToward = (from, to) => {
    const reach = reachFraction(from, to) ?? 0
    return reach >= 1 ? copy(to) : pointAt(from, to, reach)
  }

  return { isWalkable, clampToWalkable, tribeAt, isStraightWalkable, reachToward }
}
