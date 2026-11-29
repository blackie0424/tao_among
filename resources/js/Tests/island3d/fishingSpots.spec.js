import { describe, expect, it } from 'vitest'
import { closestOnSegment, hexVertices, isInsideHex } from '@/island3d/hexBounds'
import { householdObstacles } from '@/island3d/households'
import { ISLAND_DECOR, ISLAND_MAP, roadSegments, tribeHexes } from '@/island3d/islandMap'
import { LANDMARKS, footprintCorners, footprintsOverlap, isInPolygon } from '@/island3d/landmarks'
import { createRouter } from '@/island3d/route'
import { createWalkable } from '@/island3d/walkable'
import {
  UNCLE_TALK_DISTANCE,
  WATER_EDGE_DISTANCE,
  fishingLandings,
  fishingSpotAt,
  landOutline,
  seaDirection,
  tapDestination,
  uncleFishingSpots,
  uncleNearby,
  waterEdgeAt,
  waterEdgeTarget,
} from '@/island3d/fishingSpots'

// #233 港灣釣點：12 個釣點格（AC 1、2）、砂石小路與找路（AC 4）、只走得到水邊（AC 5）

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const { hexRadius, roadHalfWidth, fishingSpots } = ISLAND_MAP
const COAST = ISLAND_DECOR.coast
const COAST_SEGMENTS = COAST.map((from, i) => ({ from, to: COAST[(i + 1) % COAST.length] }))
const coastGap = (point) =>
  Math.min(
    ...COAST_SEGMENTS.map(({ from, to }) => distance(point, closestOnSegment(point, from, to)))
  )
const onLand = (point) => isInPolygon(point, COAST)
const fishingHex = (spot) => hexVertices(hexRadius, spot)
const tribeHexPolygons = ISLAND_MAP.tribes.flatMap(tribeHexes).map((c) => hexVertices(hexRadius, c))

/** 格子裡每 0.5 單位取一點，落在海岸線內的比例 */
function landShare(center) {
  let land = 0
  let all = 0
  for (let dx = -hexRadius; dx <= hexRadius; dx += 0.5) {
    for (let dz = -hexRadius; dz <= hexRadius; dz += 0.5) {
      const point = { x: center.x + dx, z: center.z + dz }
      if (!isInsideHex(point, hexRadius, center)) continue
      all += 1
      if (onLand(point)) land += 1
    }
  }
  return land / all
}

const walkable = createWalkable(ISLAND_MAP, householdObstacles())
const findRoute = createRouter(ISLAND_MAP, walkable)

describe('ISLAND_MAP.fishingSpots 釣點格（#233 驗收條件 1、2）', () => {
  it('12 個，座標照規格的表（規格修訂 1）', () => {
    expect(fishingSpots.map(({ tribe, x, z }) => [tribe, x, z])).toEqual([
      ['iraraley', -61.7, -141.5],
      ['iraraley', 53.1, -156.1],
      // 規格表是 68.4：和東清 2 重疊 0.05，挪 0.1（規格允許 0.5 內微調）
      ['iranmeilek', 68.5, -44.0],
      ['iranmeilek', 54.1, -27.2],
      ['ivalino', 67.8, 10.9],
      ['ivalino', 181.6, 99.7],
      ['imowrod', 12.2, 85.4],
      ['imowrod', 108.3, 159.5],
      ['iratay', -12.9, 75.8],
      ['iratay', -33.8, 82.2],
      ['yayo', -143.6, -26.5],
      ['yayo', -150.0, -47.7],
    ])
  })

  it('名稱：每個部落第 1 個（chung 給的第一組座標）是「vanwa」（規格修訂 4）、第 2 個是地名（規格修訂 5）', () => {
    expect(fishingSpots.map(({ name }) => name)).toEqual([
      'vanwa',
      '雙獅岩',
      'vanwa',
      '東清灣',
      'vanwa',
      '象鼻岩',
      'vanwa',
      '龍門港',
      'vanwa',
      '機場外礁',
      'vanwa',
      '開元港',
    ])
  })

  it('每格中心離海岸線不超過 0.5', () => {
    fishingSpots.forEach((spot) => expect(coastGap(spot)).toBeLessThanOrEqual(0.5))
  })

  it('每格陸地佔 40%～65%', () => {
    fishingSpots.forEach((spot) => {
      const share = landShare(spot)
      expect(share).toBeGreaterThanOrEqual(0.4)
      expect(share).toBeLessThanOrEqual(0.65)
    })
  })

  it('12 格互不重疊（只貼邊不算）', () => {
    fishingSpots.forEach((spot, i) =>
      fishingSpots
        .slice(i + 1)
        .forEach((other) =>
          expect(footprintsOverlap(fishingHex(spot), fishingHex(other))).toBe(false)
        )
    )
  })

  it('不和 18 個部落格子、6 個特色建築、14 處水田重疊', () => {
    const others = [
      ...tribeHexPolygons,
      ...LANDMARKS.map(footprintCorners),
      ...ISLAND_DECOR.paddies.map(footprintCorners),
    ]
    fishingSpots.forEach((spot) =>
      others.forEach((polygon) => expect(footprintsOverlap(fishingHex(spot), polygon)).toBe(false))
    )
  })
})

describe('砂石小路（#233 驗收條件 4）', () => {
  const ringAndCross = roadSegments({ roads: ISLAND_MAP.roads })
  const roadThrough = (spot) =>
    ringAndCross.some(({ from, to }) =>
      isInsideHex(closestOnSegment(spot, from, to), hexRadius, spot)
    )

  it('公路沒穿過的釣點格各有一條小路，穿過的沒有', () => {
    fishingSpots.forEach((spot) => {
      const paths = ISLAND_MAP.paths.filter((path) => path.spot === fishingSpots.indexOf(spot))
      expect(paths).toHaveLength(roadThrough(spot) ? 0 : 1)
    })
  })

  it('小路一端在公路中線上、另一端在那一格裡的陸地上', () => {
    ISLAND_MAP.paths.forEach(({ spot, points }) => {
      const [start, end] = [points[0], points[points.length - 1]]
      const gap = Math.min(
        ...ringAndCross.map(({ from, to }) => distance(start, closestOnSegment(start, from, to)))
      )
      expect(gap).toBeLessThanOrEqual(0.1)
      expect(isInsideHex(end, hexRadius, fishingSpots[spot])).toBe(true)
      expect(onLand(end)).toBe(true)
    })
  })

  it('小路含路寬都在海岸線內，不壓家屋、特色建築、水田', () => {
    const scenery = [
      ...householdObstacles(),
      ...LANDMARKS.map(footprintCorners),
      ...ISLAND_DECOR.paddies.map(footprintCorners),
    ]
    roadSegments({ roads: ISLAND_MAP.paths }).forEach(({ from, to }) => {
      const length = distance(from, to)
      const side = {
        x: (-(to.z - from.z) / length) * roadHalfWidth,
        z: ((to.x - from.x) / length) * roadHalfWidth,
      }
      const corners = [
        { x: from.x - side.x, z: from.z - side.z },
        { x: to.x - side.x, z: to.z - side.z },
        { x: to.x + side.x, z: to.z + side.z },
        { x: from.x + side.x, z: from.z + side.z },
      ]
      corners.forEach((corner) => expect(onLand(corner)).toBe(true))
      scenery.forEach((polygon) => expect(footprintsOverlap(corners, polygon)).toBe(false))
    })
  })

  it('從 18 個部落格子的中心都找得到路走到 12 個釣點的水邊落點（216 組），每一段都整段可走', () => {
    const landings = fishingLandings(ISLAND_MAP)
    const failures = []
    ISLAND_MAP.tribes.flatMap(tribeHexes).forEach((from, i) =>
      landings.forEach((to, j) => {
        const route = findRoute(from, to)
        const legsOk =
          route !== null &&
          route.every((point, k) =>
            walkable.isStraightWalkable(k === 0 ? from : route[k - 1], point)
          )
        if (!legsOk) failures.push([i, j])
      })
    )
    expect(failures).toEqual([])
  })
})

describe('水邊（#233 驗收條件 5）', () => {
  const spot = fishingSpots[0]
  const [landing] = fishingLandings(ISLAND_MAP)
  /** 沿著從水邊落點往海的方向走 */
  const seaward = (step) => {
    const nearest = COAST_SEGMENTS.map(({ from, to }) =>
      closestOnSegment(landing, from, to)
    ).reduce((best, p) => (distance(p, landing) < distance(best, landing) ? p : best))
    const unit = {
      x: (nearest.x - landing.x) / distance(nearest, landing),
      z: (nearest.z - landing.z) / distance(nearest, landing),
    }
    return { x: nearest.x + unit.x * step, z: nearest.z + unit.z * step }
  }

  it('水邊落點在那一格的陸地上、離海岸線 0.9～1（從海岸線往內 1，轉角處會近一點）', () => {
    fishingLandings(ISLAND_MAP).forEach((point, i) => {
      expect(isInsideHex(point, hexRadius, fishingSpots[i])).toBe(true)
      expect(onLand(point)).toBe(true)
      expect(coastGap(point)).toBeGreaterThanOrEqual(0.9)
      expect(coastGap(point)).toBeLessThanOrEqual(1 + 1e-9)
      expect(walkable.isWalkable(point)).toBe(true)
    })
  })

  it('釣點格裡海岸線外的點不能走；從陸地往海直走，最遠停在海岸線上', () => {
    const sea = seaward(3)
    expect(isInsideHex(sea, hexRadius, spot)).toBe(true)
    expect(walkable.isWalkable(sea)).toBe(false)
    expect(walkable.isStraightWalkable(landing, sea)).toBe(false)
    const reach = walkable.reachToward(landing, sea)
    expect(coastGap(reach)).toBeLessThanOrEqual(0.01)
  })

  it('站在釣點格裡不屬於任何部落', () => {
    expect(walkable.tribeAt(landing)).toBeNull()
    expect(fishingSpotAt(landing, ISLAND_MAP)).toBe(0)
    expect(fishingSpotAt(tribeHexes(ISLAND_MAP.tribes[0])[0], ISLAND_MAP)).toBeNull()
  })

  it('在水邊＝在釣點格內、在陸地上、離海岸線 2 以內', () => {
    expect(WATER_EDGE_DISTANCE).toBe(2)
    expect(waterEdgeAt(landing, ISLAND_MAP)).toBe(0)
    const nearest = seaward(0)
    const length = distance(landing, nearest)
    const inland = (gap) => ({
      x: nearest.x + ((landing.x - nearest.x) / length) * gap,
      z: nearest.z + ((landing.z - nearest.z) / length) * gap,
    })
    expect(waterEdgeAt(inland(1.9), ISLAND_MAP)).toBe(0)
    expect(waterEdgeAt(inland(2.2), ISLAND_MAP)).toBeNull()
    expect(waterEdgeAt(seaward(1), ISLAND_MAP)).toBeNull()
    expect(waterEdgeAt(tribeHexes(ISLAND_MAP.tribes[0])[0], ISLAND_MAP)).toBeNull()
  })

  it('點釣點格的海：目的地改成海岸線上離點擊最近的點、再往陸地內 1；從別的部落找得到路', () => {
    const tap = seaward(3)
    const target = waterEdgeTarget(tap, ISLAND_MAP)
    expect(target).not.toBeNull()
    expect(coastGap(target)).toBeGreaterThanOrEqual(0.9)
    expect(coastGap(target)).toBeLessThanOrEqual(1 + 1e-9)
    expect(isInsideHex(target, hexRadius, spot)).toBe(true)
    expect(walkable.isWalkable(target)).toBe(true)
    const farTribe = tribeHexes(ISLAND_MAP.tribes[3])[0]
    expect(findRoute(farTribe, target)).not.toBeNull()
  })

  it('站在海岸線上（例：朗島 1 格內的海岸頂點）可走、算在水邊；點它不轉換、不會算出 NaN', () => {
    const vertex = { x: -71.4, z: -142.65 }
    expect(COAST.some((p) => distance(p, vertex) < 1e-9)).toBe(true)
    expect(fishingSpotAt(vertex, ISLAND_MAP)).toBe(0)
    expect(walkable.isWalkable(vertex)).toBe(true)
    expect(waterEdgeAt(vertex, ISLAND_MAP)).toBe(0)
    expect(waterEdgeTarget(vertex, ISLAND_MAP)).toBeNull()
    const midEdge = { x: (COAST[50].x + COAST[51].x) / 2, z: (COAST[50].z + COAST[51].z) / 2 }
    expect(walkable.isWalkable(midEdge) || fishingSpotAt(midEdge, ISLAND_MAP) === null).toBe(true)
    expect(waterEdgeTarget(midEdge, ISLAND_MAP)).toBeNull()
  })

  it('照規則算出的落點在格外時，改用那一格的固定水邊落點（規格修訂 2，例：朗島 2 格內的海面）', () => {
    const tap = { x: 58.1, z: -166.35 }
    expect(fishingSpotAt(tap, ISLAND_MAP)).toBe(1)
    const target = waterEdgeTarget(tap, ISLAND_MAP)
    expect(target).toEqual(fishingLandings(ISLAND_MAP)[1])
    expect(waterEdgeAt(target, ISLAND_MAP)).toBe(1)
  })

  it('12 格裡任一個海面點，落點都在那一格的陸地上、可走、算在水邊', () => {
    fishingSpots.forEach((spot, index) => {
      for (let dx = -11; dx <= 11; dx += 1) {
        for (let dz = -11; dz <= 11; dz += 1) {
          const tap = { x: spot.x + dx, z: spot.z + dz }
          if (fishingSpotAt(tap, ISLAND_MAP) !== index || onLand(tap)) continue
          const target = waterEdgeTarget(tap, ISLAND_MAP)
          expect(isInsideHex(target, hexRadius, spot)).toBe(true)
          expect(walkable.isWalkable(target)).toBe(true)
          expect(waterEdgeAt(target, ISLAND_MAP)).toBe(index)
        }
      }
    })
  })

  it('點釣點格以外的海、或點在陸地上：沒有轉換（null）', () => {
    const [boat] = ISLAND_DECOR.boats
    expect(waterEdgeTarget(boat, ISLAND_MAP)).toBeNull()
    expect(waterEdgeTarget(landing, ISLAND_MAP)).toBeNull()
  })
})

describe('釣點格的砂石與面海方向（#233 驗收條件 6、7 的畫面）', () => {
  const polygonArea = (polygon) =>
    Math.abs(
      polygon.reduce((sum, a, i) => {
        const b = polygon[(i + 1) % polygon.length]
        return sum + a.x * b.z - b.x * a.z
      }, 0)
    ) / 2
  const hexArea = (3 * Math.sqrt(3) * hexRadius * hexRadius) / 2

  it('砂石的形狀＝格子和海岸線以內的交集：每個頂點在格子裡、在陸地上，面積和陸地比例相差 5% 內', () => {
    fishingSpots.forEach((spot) => {
      const outline = landOutline(spot, ISLAND_MAP)
      expect(outline.length).toBeGreaterThanOrEqual(3)
      outline.forEach((p) => {
        expect(isInsideHex(p, hexRadius + 1e-6, spot)).toBe(true)
        expect(onLand(p) || coastGap(p) < 1e-6).toBe(true)
      })
      expect(Math.abs(polygonArea(outline) / hexArea - landShare(spot))).toBeLessThan(0.05)
    })
  })

  it('面海方向：從水邊落點朝最近的海岸點，長度 1；往那個方向 3 單位是海', () => {
    fishingLandings(ISLAND_MAP).forEach((landing) => {
      const toward = seaDirection(landing, ISLAND_MAP)
      expect(Math.hypot(toward.x, toward.z)).toBeCloseTo(1, 9)
      expect(onLand({ x: landing.x + toward.x * 3, z: landing.z + toward.z * 3 })).toBe(false)
    })
  })
})

describe('tapDestination 點擊用畫面上看到的海面判斷（#233 驗收條件 5，宮城第 2 步審查 1）', () => {
  // 鏡頭斜看時，射線碰到海面（y = -0.35）和碰到地面（y = 0）的水平位置不同：海用海面那一點判斷
  const spot = fishingSpots[0]
  const [landing] = fishingLandings(ISLAND_MAP)
  const toward = seaDirection(landing, ISLAND_MAP)
  const at = (gap) => ({ x: landing.x + toward.x * gap, z: landing.z + toward.z * gap })

  it('海面那一點在釣點格的海上：照它算水邊落點（就算地面那一點在格外）', () => {
    // 地面那一點也在海上（射線先經過 y = 0 才到海面），只是落在格外
    const sea = at(4)
    const ground = at(15)
    expect(fishingSpotAt(ground, ISLAND_MAP)).toBeNull()
    expect(onLand(ground)).toBe(false)
    expect(tapDestination({ ground, sea }, ISLAND_MAP)).toEqual(waterEdgeTarget(sea, ISLAND_MAP))
  })

  it('海面那一點在釣點格外：不轉換，回傳地面那一點（就算地面那一點在格內的海上）', () => {
    const ground = at(4)
    const sea = { x: spot.x + 40, z: spot.z }
    expect(tapDestination({ ground, sea }, ISLAND_MAP)).toBe(ground)
  })

  it('射線先碰到岸上（地面那一點在陸地上），就算延伸到海面落在釣點格的海上，也當成點陸地（宮城第 2 步再審）', () => {
    const ground = { x: landing.x - toward.x * 0.5, z: landing.z - toward.z * 0.5 }
    const sea = at(4)
    expect(onLand(ground)).toBe(true)
    expect(waterEdgeTarget(sea, ISLAND_MAP)).not.toBeNull()
    expect(tapDestination({ ground, sea }, ISLAND_MAP)).toBe(ground)
  })

  it('點在陸地上：回傳地面那一點', () => {
    expect(tapDestination({ ground: landing, sea: at(0.5) }, ISLAND_MAP)).toBe(landing)
  })

  it('海面沒對到（null）：回傳地面那一點', () => {
    expect(tapDestination({ ground: landing, sea: null }, ISLAND_MAP)).toBe(landing)
  })
})

describe('uncleFishingSpots 釣魚的叔叔在哪裡釣（#243 驗收條件 10，規格修訂 2）', () => {
  const uncles = uncleFishingSpots(ISLAND_MAP)
  const landings = fishingLandings(ISLAND_MAP)
  /** 從 from 走到 to 的直線上每 0.25 取一點 */
  const along = (from, to) => {
    const steps = Math.max(1, Math.ceil(distance(from, to) / 0.25))
    return Array.from({ length: steps + 1 }, (_, k) => ({
      x: from.x + ((to.x - from.x) * k) / steps,
      z: from.z + ((to.z - from.z) * k) / steps,
    }))
  }

  it('每個釣點格 2～3 個釣魚位置', () => {
    expect(uncles).toHaveLength(fishingSpots.length)
    uncles.forEach((spots) => {
      expect(spots.length).toBeGreaterThanOrEqual(2)
      expect(spots.length).toBeLessThanOrEqual(3)
    })
  })

  it('每個釣魚位置在那一格的水邊：格內、可走的陸地上、離海岸線 2 單位以內', () => {
    uncles.forEach((spots, i) =>
      spots.forEach((spot) => {
        expect(fishingSpotAt(spot, ISLAND_MAP)).toBe(i)
        expect(onLand(spot)).toBe(true)
        expect(walkable.isWalkable(spot)).toBe(true)
        expect(coastGap(spot)).toBeLessThanOrEqual(WATER_EDGE_DISTANCE)
        expect(waterEdgeAt(spot, ISLAND_MAP)).toBe(i)
      })
    )
  })

  it('不擋住水邊落點：每個釣魚位置離那一格的水邊落點至少 1.5 單位', () => {
    uncles.forEach((spots, i) =>
      spots.forEach((spot) => expect(distance(spot, landings[i])).toBeGreaterThanOrEqual(1.5))
    )
  })

  it('依序走到下一個位置（最後一個走回第一個）的直線不出那一格、不下海', () => {
    uncles.forEach((spots, i) =>
      spots.forEach((from, k) =>
        along(from, spots[(k + 1) % spots.length]).forEach((point) => {
          expect(fishingSpotAt(point, ISLAND_MAP)).toBe(i)
          expect(onLand(point)).toBe(true)
        })
      )
    )
  })
})

describe('uncleNearby 在叔叔旁邊（#243 驗收條件 11，規格修訂 2）', () => {
  // 叔叔現在的位置（手建）：第 0 格在 (0, 0)、第 1 格在 (50, 0)
  const positions = [
    { x: 0, z: 0 },
    { x: 50, z: 0 },
  ]

  it('叔叔 3 單位內：回傳那一位是第幾格的叔叔', () => {
    expect(UNCLE_TALK_DISTANCE).toBe(3)
    expect(uncleNearby({ x: 0, z: 2.9 }, positions)).toBe(0)
    expect(uncleNearby({ x: 52, z: 0 }, positions)).toBe(1)
  })

  it('離每一位叔叔都超過 3 單位：null', () => {
    expect(uncleNearby({ x: 0, z: 3.1 }, positions)).toBeNull()
  })

  it('在水邊也算在叔叔旁邊（點叔叔可以聊；空白鍵由畫面決定照 #233 甩竿）', () => {
    const [spot] = uncleFishingSpots(ISLAND_MAP)[0]
    expect(waterEdgeAt(spot, ISLAND_MAP)).toBe(0)
    expect(uncleNearby(spot, [spot])).toBe(0)
  })
})
