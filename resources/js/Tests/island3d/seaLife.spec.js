import { describe, expect, it } from 'vitest'
import {
  FISH_PER_SPOT,
  FOAM_PER_SPOT,
  FOAM_PERIOD_SECONDS,
  fishSchool,
  fishShown,
  fishState,
  foamSegments,
  foamState,
  seaLifeVisible,
  spotCoast,
} from '@/island3d/seaLife'
import { coastDistance, isOnLand, landOutline } from '@/island3d/fishingSpots'
import { isInsideHex } from '@/island3d/hexBounds'
import { ISLAND_MAP } from '@/island3d/islandMap'

// #244 釣點的海浪與魚影：白浪沿格內真實海岸線、沒有規律地拍岸；魚影在海那一半游；
// 減少動態效果時不動；低畫質魚影減為 2 條；玩家附近才顯示

const SPOTS = ISLAND_MAP.fishingSpots
const RADIUS = ISLAND_MAP.hexRadius
// 量距離時的小數誤差
const EPSILON = 1e-6

const inHex = (point, spot) => isInsideHex(point, RADIUS, spot)
const atSea = (point) => !isOnLand(point, ISLAND_MAP.coast)
const fromCoast = (point) => coastDistance(point, ISLAND_MAP.coast)
/** 一拍（一圈）裡平均取 n 個時間點 */
const timesOver = (period, n = 40) => Array.from({ length: n }, (_, i) => (period * i) / n)
const endsOf = ({ from, to, center }) => [from, to, center]

describe('island3d/seaLife 格內海岸線', () => {
  it('每一段都在六角格內、在真實海岸線上', () => {
    SPOTS.forEach((spot) => {
      const pieces = spotCoast(spot, ISLAND_MAP)
      expect(pieces.length).toBeGreaterThan(0)
      pieces.forEach(({ from, to }) => {
        ;[from, to].forEach((p) => {
          expect(inHex(p, spot)).toBe(true)
          expect(fromCoast(p)).toBeLessThan(EPSILON)
        })
      })
    })
  })

  it('前提：有釣點格的陸地外框含六角格裁切邊（下面白浪的位置測試涵蓋這種格子）', () => {
    // 外框上有離海岸線很遠的點＝裁切邊
    const clipped = SPOTS.filter((spot) =>
      landOutline(spot, ISLAND_MAP).some((p) => fromCoast(p) > 1)
    )
    expect(clipped.length).toBeGreaterThan(0)
  })
})

describe('island3d/seaLife 白浪的位置（驗收條件 1）', () => {
  it('每個釣點格 12 段', () => {
    expect(FOAM_PER_SPOT).toBe(12)
    SPOTS.forEach((spot, index) => {
      expect(foamSegments(spot, ISLAND_MAP, index)).toHaveLength(12)
    })
  })

  it('岸邊位置（最靠岸時）在海那一側、離海岸線 0.6 以內、在六角格內', () => {
    SPOTS.forEach((spot, index) => {
      foamSegments(spot, ISLAND_MAP, index).forEach((segment) => {
        const rest = foamState(segment, 0, { reducedMotion: true })
        endsOf(rest).forEach((p) => {
          expect(inHex(p, spot)).toBe(true)
          expect(atSea(p)).toBe(true)
          expect(fromCoast(p)).toBeLessThanOrEqual(0.6 + EPSILON)
        })
      })
    })
  })

  it('任何時刻整段在六角格內；平常的拍在海那一側、離海岸線不超過 1.6；打上岸的拍到陸地上不超過 0.8（規格修訂 1）', () => {
    SPOTS.forEach((spot, index) => {
      foamSegments(spot, ISLAND_MAP, index).forEach((segment) => {
        // 前 30 拍：打上岸的拍取 10 個時間點，其他拍取 2 個（一拍開頭推得最遠、0.5 拍時在岸邊附近）
        const beatTimes = Array.from({ length: 30 }, (_, n) => n).flatMap((n) => {
          const start = n * segment.periodSeconds - segment.phaseSeconds
          const washing = foamState(segment, start + 0.6 * segment.periodSeconds).ashore
          return timesOver(segment.periodSeconds, washing ? 10 : 2).map((t) => start + t)
        })
        beatTimes.forEach((seconds) => {
          const state = foamState(segment, seconds)
          endsOf(state).forEach((p) => {
            expect(inHex(p, spot)).toBe(true)
            if (atSea(p)) {
              expect(fromCoast(p)).toBeLessThanOrEqual(1.6 + EPSILON)
            } else {
              expect(state.ashore).toBe(true)
              expect(fromCoast(p)).toBeLessThanOrEqual(0.8 + EPSILON)
            }
          })
        })
      })
    })
  })

  it('白浪貼著格內海岸線，不排到裁切邊：每段中心離真實海岸線都很近', () => {
    SPOTS.forEach((spot, index) => {
      foamSegments(spot, ISLAND_MAP, index).forEach((segment) => {
        expect(fromCoast(segment.rest)).toBeLessThanOrEqual(0.6 + EPSILON)
      })
    })
  })
})

describe('island3d/seaLife 白浪沒有規律（驗收條件 2）', () => {
  it('週期在 1.6～3.4 秒之間，同一格 12 段的週期兩兩不同、起點兩兩不同', () => {
    expect(FOAM_PERIOD_SECONDS).toEqual({ min: 1.6, max: 3.4 })
    SPOTS.forEach((spot, index) => {
      const segments = foamSegments(spot, ISLAND_MAP, index)
      segments.forEach(({ periodSeconds }) => {
        expect(periodSeconds).toBeGreaterThanOrEqual(1.6)
        expect(periodSeconds).toBeLessThanOrEqual(3.4)
      })
      expect(new Set(segments.map((s) => s.periodSeconds)).size).toBe(12)
      expect(new Set(segments.map((s) => s.phaseSeconds)).size).toBe(12)
    })
  })

  it('一拍：從海上往岸邊推近、變亮，再淡掉', () => {
    const segment = foamSegments(SPOTS[0], ISLAND_MAP, 0)[0]
    const at = (fraction) =>
      foamState(segment, fraction * segment.periodSeconds - segment.phaseSeconds)
    const start = at(0)
    const bright = at(0.4)
    const end = at(0.999)
    expect(start.opacity).toBeCloseTo(0)
    expect(bright.opacity).toBeGreaterThan(0.8)
    expect(end.opacity).toBeLessThan(0.05)
    // 開頭離岸較遠（往海推出 1），之後回到岸邊位置
    expect(fromCoast(start.center)).toBeGreaterThan(fromCoast(segment.rest) + 0.9)
    expect(fromCoast(at(0.7).center)).toBeCloseTo(fromCoast(segment.rest))
  })

  it('同一個時刻，同一格裡的白浪亮度不會每段都一樣', () => {
    SPOTS.forEach((spot, index) => {
      const segments = foamSegments(spot, ISLAND_MAP, index)
      ;[0, 1.3, 5, 12.7].forEach((seconds) => {
        const opacities = segments.map((s) => foamState(s, seconds).opacity.toFixed(3))
        expect(new Set(opacities).size).toBeGreaterThan(1)
      })
    })
  })

  it('同一格每次排出來都一樣（固定種子），不同格不一樣', () => {
    expect(foamSegments(SPOTS[0], ISLAND_MAP, 0)).toEqual(foamSegments(SPOTS[0], ISLAND_MAP, 0))
    const periods = (index) =>
      foamSegments(SPOTS[index], ISLAND_MAP, index).map((s) => s.periodSeconds)
    expect(periods(0)).not.toEqual(periods(1))
  })
})

describe('island3d/seaLife 白浪偶爾打上岸（驗收條件 2，規格修訂 1）', () => {
  // 每段第 n 拍推到最遠（一拍的 0.6）的時刻
  const arriveAt = (segment, n) => (n + 0.6) * segment.periodSeconds - segment.phaseSeconds
  const BEATS = 400
  const washBeats = (segment) =>
    Array.from({ length: BEATS }, (_, n) => n).filter(
      (n) => foamState(segment, arriveAt(segment, n)).ashore
    )

  it('每拍約 1/10 的機會打上岸', () => {
    SPOTS.forEach((spot, index) => {
      const segments = foamSegments(spot, ISLAND_MAP, index)
      const total = segments.reduce((sum, s) => sum + washBeats(s).length, 0)
      const rate = total / (segments.length * BEATS)
      expect(rate).toBeGreaterThan(0.07)
      expect(rate).toBeLessThan(0.13)
    })
  })

  it('不是固定每第幾拍：同一段打上岸的間隔不全相同', () => {
    const segment = foamSegments(SPOTS[0], ISLAND_MAP, 0)[0]
    const beats = washBeats(segment)
    const gaps = beats.slice(1).map((n, i) => n - beats[i])
    expect(new Set(gaps).size).toBeGreaterThan(1)
  })

  it('整格平均約每 2 秒有一段打上岸', () => {
    SPOTS.forEach((spot, index) => {
      const segments = foamSegments(spot, ISLAND_MAP, index)
      const seconds = 600
      const washes = segments.reduce(
        (sum, s) =>
          sum + washBeats(s).filter((n) => arriveAt(s, n) >= 0 && arriveAt(s, n) < seconds).length,
        0
      )
      const everySeconds = seconds / washes
      expect(everySeconds).toBeGreaterThan(1.3)
      expect(everySeconds).toBeLessThan(3)
    })
  })

  it('打上岸時越過海岸線、衝上陸地 0.4～0.8', () => {
    SPOTS.forEach((spot, index) => {
      foamSegments(spot, ISLAND_MAP, index).forEach((segment) => {
        // 這段白浪對著的海岸線上那一點；衝上多遠＝從那一點往陸地（朝海的反方向）走了多遠
        const coastPoint = {
          x: segment.rest.x - segment.seaward.x * segment.restOffset,
          z: segment.rest.z - segment.seaward.z * segment.restOffset,
        }
        washBeats(segment).forEach((n) => {
          const { center } = foamState(segment, arriveAt(segment, n))
          const inland =
            -(center.x - coastPoint.x) * segment.seaward.x -
            (center.z - coastPoint.z) * segment.seaward.z
          expect(atSea(center)).toBe(false)
          expect(inland).toBeGreaterThanOrEqual(0.4 - EPSILON)
          expect(inland).toBeLessThanOrEqual(0.8 + EPSILON)
          expect(fromCoast(center)).toBeLessThanOrEqual(0.8 + EPSILON)
        })
      })
    })
  })

  it('不會每段同時打上岸', () => {
    SPOTS.forEach((spot, index) => {
      const segments = foamSegments(spot, ISLAND_MAP, index)
      timesOver(120, 400).forEach((seconds) => {
        const ashore = segments.filter((s) => foamState(s, seconds).ashore).length
        expect(ashore).toBeLessThan(segments.length)
      })
    })
  })
})

describe('island3d/seaLife 魚影的位置（驗收條件 3）', () => {
  it('每個釣點格 5 條', () => {
    expect(FISH_PER_SPOT).toBe(5)
    SPOTS.forEach((spot, index) => {
      expect(fishSchool(spot, ISLAND_MAP, index)).toHaveLength(5)
    })
  })

  it('任何時刻都在六角格內、海岸線外、離海岸線至少 1', () => {
    SPOTS.forEach((spot, index) => {
      fishSchool(spot, ISLAND_MAP, index).forEach((fish) => {
        timesOver(fish.periodSeconds, 120).forEach((seconds) => {
          const { position } = fishState(fish, seconds)
          expect(inHex(position, spot)).toBe(true)
          expect(atSea(position)).toBe(true)
          expect(fromCoast(position)).toBeGreaterThanOrEqual(1)
        })
      })
    })
  })
})

describe('island3d/seaLife 魚影會游（驗收條件 4）', () => {
  const school = fishSchool(SPOTS[3], ISLAND_MAP, 3)

  it('相隔 1 秒位置不同', () => {
    school.forEach((fish) => {
      ;[0, 2.5, 7].forEach((seconds) => {
        const a = fishState(fish, seconds).position
        const b = fishState(fish, seconds + 1).position
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.1)
      })
    })
  })

  it('一圈游完回到原處（沿自己的一圈路線不停地游）', () => {
    school.forEach((fish) => {
      const a = fishState(fish, 1).position
      const b = fishState(fish, 1 + fish.periodSeconds).position
      expect(b.x).toBeCloseTo(a.x)
      expect(b.z).toBeCloseTo(a.z)
    })
  })

  it('頭朝前進的方向', () => {
    school.forEach((fish) => {
      const step = 0.01
      const { position, heading } = fishState(fish, 3)
      const next = fishState(fish, 3 + step).position
      const move = { x: next.x - position.x, z: next.z - position.z }
      const length = Math.hypot(move.x, move.z)
      expect(Math.hypot(heading.x, heading.z)).toBeCloseTo(1)
      expect((heading.x * move.x + heading.z * move.z) / length).toBeGreaterThan(0.99)
    })
  })

  it('5 條的路線與速度各不相同', () => {
    expect(new Set(school.map((f) => f.periodSeconds)).size).toBe(5)
    expect(new Set(school.map((f) => `${f.center.x},${f.center.z}`)).size).toBe(5)
  })
})

describe('island3d/seaLife 減少動態效果（驗收條件 5）', () => {
  it('白浪每段固定在一個亮度、不推移', () => {
    const segment = foamSegments(SPOTS[0], ISLAND_MAP, 0)[2]
    const a = foamState(segment, 0.3, { reducedMotion: true })
    const b = foamState(segment, 2.1, { reducedMotion: true })
    expect(a).toEqual(b)
    expect(a.opacity).toBeGreaterThan(0)
    expect(a.center).toEqual(segment.rest)
  })

  it('白浪不打上岸（規格修訂 1）', () => {
    foamSegments(SPOTS[0], ISLAND_MAP, 0).forEach((segment) => {
      timesOver(segment.periodSeconds * 30, 120).forEach((seconds) => {
        expect(foamState(segment, seconds, { reducedMotion: true }).ashore).toBe(false)
      })
    })
  })

  it('魚影停在路線起點不動，頭朝路線方向', () => {
    const fish = fishSchool(SPOTS[0], ISLAND_MAP, 0)[1]
    const a = fishState(fish, 0.3, { reducedMotion: true })
    const b = fishState(fish, 4.4, { reducedMotion: true })
    expect(a).toEqual(b)
    expect(a).toEqual(fishState(fish, -fish.phaseSeconds))
  })
})

describe('island3d/seaLife 畫質與顯示範圍（驗收條件 6、實作決定）', () => {
  it('「低」每格 2 條，「高」「中」5 條', () => {
    expect(fishShown('low')).toBe(2)
    expect(fishShown('medium')).toBe(5)
    expect(fishShown('high')).toBe(5)
  })

  it('玩家離釣點格中心 36 以內才顯示', () => {
    const spot = SPOTS[0]
    expect(seaLifeVisible({ x: spot.x + 36, z: spot.z }, spot, RADIUS)).toBe(true)
    expect(seaLifeVisible({ x: spot.x + 36.01, z: spot.z }, spot, RADIUS)).toBe(false)
  })
})
