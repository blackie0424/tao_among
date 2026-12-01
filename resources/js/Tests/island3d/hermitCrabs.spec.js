import { describe, expect, it } from 'vitest'
import {
  CRAB_GRAB_DISTANCE,
  CRAB_REST_SECONDS,
  REDISTRIBUTE_SECONDS,
  SHELLS,
  SHORE_CRABS_MAX,
  createCrabField,
  crabCount,
  crabRegions,
  crabShell,
  crabsVisible,
  firstRedistribution,
  redistributionRound,
  stepCrab,
} from '@/island3d/hermitCrabs'
import { coastDistance, fishingSpotAt, isOnLand, waterEdgeAt } from '@/island3d/fishingSpots'
import { ISLAND_MAP } from '@/island3d/islandMap'

// #241 步驟 1：寄居蟹的分布、重新分配、附近哪一隻、抓走、在沙灘上爬

const SPOT_COUNT = ISLAND_MAP.fishingSpots.length
/** 依序回傳 values 的亂數（用完從頭再來） */
const sequence = (...values) => {
  let i = 0
  return () => values[i++ % values.length]
}

describe('island3d/hermitCrabs 一格幾隻（AC 1）', () => {
  it.each([
    [0, 1],
    [0.0999, 1],
    [0.1, 2],
    [0.2999, 2],
    [0.3, 3],
    [0.35, 3],
    [0.6999, 3],
    [0.7, 4],
    [0.8999, 4],
    [0.9, 5],
    [0.9999, 5],
  ])('亂數 %f → %i 隻（1 隻 10%、2 隻 20%、3 隻 40%、4 隻 20%、5 隻 10%）', (value, count) => {
    expect(crabCount(() => value)).toBe(count)
  })
})

describe('island3d/hermitCrabs 三種殼（AC 4）', () => {
  it('甲 小尖螺殼 50%、乙 圓胖蠑螺殼 35%、丙 大花紋殼 15%', () => {
    expect(SHELLS.map(({ kind, size }) => [kind, size])).toEqual([
      ['small', 0.25],
      ['round', 0.35],
      ['big', 0.5],
    ])
    expect(crabShell(sequence(0, 0.5)).kind).toBe('small')
    expect(crabShell(sequence(0.4999, 0.5)).kind).toBe('small')
    expect(crabShell(sequence(0.5, 0.5)).kind).toBe('round')
    expect(crabShell(sequence(0.8499, 0.5)).kind).toBe('round')
    expect(crabShell(sequence(0.85, 0.5)).kind).toBe('big')
  })

  it('大小隨機上下差 10%', () => {
    expect(crabShell(sequence(0, 0)).size).toBeCloseTo(0.25 * 0.9)
    expect(crabShell(sequence(0, 0.5)).size).toBeCloseTo(0.25)
    expect(crabShell(sequence(0.9, 1)).size).toBeCloseTo(0.5 * 1.1)
  })
})

describe('island3d/hermitCrabs 區域（AC 1、2、3）', () => {
  const regions = crabRegions(ISLAND_MAP)

  it('前 12 區是釣點格，照 ISLAND_MAP.fishingSpots 的順序；之後是非釣點海岸', () => {
    expect(regions.slice(0, SPOT_COUNT).map((region) => region.spot)).toEqual(
      ISLAND_MAP.fishingSpots.map((_, index) => index)
    )
    expect(regions.length).toBeGreaterThan(SPOT_COUNT)
    regions.slice(SPOT_COUNT).forEach((region) => expect(region.spot).toBeNull())
  })

  it('非釣點海岸的每一段都不在釣點格內', () => {
    regions.slice(SPOT_COUNT).forEach((region) => {
      region.pieces.forEach(({ from, to }) => {
        const middle = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 }
        expect(fishingSpotAt(middle, ISLAND_MAP)).toBeNull()
      })
    })
  })
})

describe('island3d/hermitCrabs 重新分配的時間（AC 3）', () => {
  it('第 0 區在 180 秒、第 i 區在 i × 180 ÷ N 秒第一次重新分配', () => {
    expect(firstRedistribution(0, 20)).toBe(180)
    expect(firstRedistribution(1, 20)).toBe(9)
    expect(firstRedistribution(10, 20)).toBe(90)
  })

  it('一開始是第 0 次；到第一次重新分配的那一刻（含）變第 1 次，之後每 180 秒加一', () => {
    expect(REDISTRIBUTE_SECONDS).toBe(180)
    expect(redistributionRound(10, 20, 0)).toBe(0)
    expect(redistributionRound(10, 20, 89.9)).toBe(0)
    expect(redistributionRound(10, 20, 90)).toBe(1)
    expect(redistributionRound(10, 20, 269.9)).toBe(1)
    expect(redistributionRound(10, 20, 270)).toBe(2)
    expect(redistributionRound(0, 20, 179.9)).toBe(0)
    expect(redistributionRound(0, 20, 180)).toBe(1)
    expect(redistributionRound(0, 20, 360)).toBe(2)
  })

  it('全部區域（含釣點與非釣點海岸）在一個 180 秒週期內的重新分配時間互不相同', () => {
    const count = crabRegions(ISLAND_MAP).length
    const phases = Array.from(
      { length: count },
      (_, i) => firstRedistribution(i, count) % REDISTRIBUTE_SECONDS
    )
    expect(new Set(phases).size).toBe(count)
  })
})

describe('island3d/hermitCrabs 分配（AC 1、2、3）', () => {
  it('每個釣點格 1～5 隻，都在格內沙灘（陸地、離海岸線 2 以內）', () => {
    const field = createCrabField(ISLAND_MAP)
    ISLAND_MAP.fishingSpots.forEach((_, index) => {
      const crabs = field.crabsOf(index)
      expect(crabs.length).toBeGreaterThanOrEqual(1)
      expect(crabs.length).toBeLessThanOrEqual(5)
      crabs.forEach((crab) => expect(waterEdgeAt(crab.position, ISLAND_MAP)).toBe(index))
    })
  })

  it('非釣點海岸每一段 0～3 隻，都在陸地、離海岸線 2 以內、不在釣點格內', () => {
    const field = createCrabField(ISLAND_MAP)
    field.regions.slice(SPOT_COUNT).forEach((region) => {
      const crabs = field.crabsOf(region.index)
      expect(crabs.length).toBeLessThanOrEqual(SHORE_CRABS_MAX)
      crabs.forEach(({ position }) => {
        expect(isOnLand(position, ISLAND_MAP.coast)).toBe(true)
        expect(coastDistance(position, ISLAND_MAP.coast)).toBeLessThanOrEqual(2)
        expect(fishingSpotAt(position, ISLAND_MAP)).toBeNull()
      })
    })
  })

  it('同一區同一次分配每次都一樣（固定種子）；每隻的編號不重複', () => {
    const a = createCrabField(ISLAND_MAP)
    const b = createCrabField(ISLAND_MAP)
    expect(a.crabsOf(3)).toEqual(b.crabsOf(3))
    const ids = a.regions.flatMap((region) => a.crabsOf(region.index).map((crab) => crab.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('到了那一區的重新分配時間，整區一起換掉，別區不變', () => {
    const field = createCrabField(ISLAND_MAP)
    const count = field.regions.length
    field.update(firstRedistribution(4, count))
    const before = field.regions.map((region) => field.crabsOf(region.index))
    const at = firstRedistribution(5, count)

    const changed = field.update(at)

    expect(changed).toEqual([5])
    expect(field.crabsOf(5).map((crab) => crab.id)).not.toEqual(before[5].map((crab) => crab.id))
    expect(field.crabsOf(4)).toEqual(before[4])
    expect(field.crabsOf(6)).toEqual(before[6])
  })

  it('很久沒更新（例如切到背景 3 分鐘以上）再更新：照經過的時間換到該有的那一次，每區只換一次', () => {
    const field = createCrabField(ISLAND_MAP)
    const count = field.regions.length
    const before = field.regions.map((region) => field.crabsOf(region.index).map((c) => c.id))

    const changed = field.update(REDISTRIBUTE_SECONDS * 2 + 1)

    expect(changed).toEqual(field.regions.map((region) => region.index))
    expect(field.crabsOf(5).map((c) => c.id)).not.toEqual(before[5])
    const round = redistributionRound(5, count, REDISTRIBUTE_SECONDS * 2 + 1)
    expect(field.crabsOf(5).every((crab) => crab.id.startsWith(`5:${round}:`))).toBe(true)
  })

  it('還沒到時間不換；同一刻再呼叫不重複換', () => {
    const field = createCrabField(ISLAND_MAP)
    const at = firstRedistribution(5, field.regions.length)
    field.update(firstRedistribution(4, field.regions.length))
    expect(field.update(at - 0.01)).toEqual([])
    field.update(at)
    expect(field.update(at)).toEqual([])
  })
})

describe('island3d/hermitCrabs 玩家看得到時延後重新分配（AC 3，規格修訂 1）', () => {
  const far = { x: 100000, z: 100000 }

  it('玩家在那一區的顯示範圍內：到時間先不換，別區照常換', () => {
    const field = createCrabField(ISLAND_MAP)
    const count = field.regions.length
    const before = field.crabsOf(5)
    const at = firstRedistribution(5, count)

    const changed = field.update(at, field.regions[5].center)

    expect(changed).not.toContain(5)
    expect(changed).toContain(4)
    expect(field.crabsOf(5)).toEqual(before)
  })

  it('玩家離開顯示範圍時才換，換成當下該輪的分配', () => {
    const field = createCrabField(ISLAND_MAP)
    const count = field.regions.length
    const later = firstRedistribution(5, count) + REDISTRIBUTE_SECONDS + 1
    field.update(firstRedistribution(5, count), field.regions[5].center)
    field.update(later, field.regions[5].center)
    expect(field.crabsOf(5).every((crab) => crab.id.startsWith('5:0:'))).toBe(true)

    const changed = field.update(later, far)

    expect(changed).toContain(5)
    const round = redistributionRound(5, count, later)
    expect(round).toBe(2)
    expect(field.crabsOf(5).every((crab) => crab.id.startsWith('5:2:'))).toBe(true)
  })
})

describe('island3d/hermitCrabs 附近哪一隻、抓走（AC 5、8，邊界情況）', () => {
  const firstCrab = (field, index = 0) => field.crabsOf(index)[0]

  it('離玩家 2 以內的釣點格寄居蟹；取最近那一隻；超過 2 是 null', () => {
    const field = createCrabField(ISLAND_MAP)
    const crab = firstCrab(field)
    const near = { x: crab.position.x + CRAB_GRAB_DISTANCE, z: crab.position.z }
    const far = { x: crab.position.x + CRAB_GRAB_DISTANCE + 0.01, z: crab.position.z }

    expect(field.nearest(crab.position).id).toBe(crab.id)
    const found = field.nearest(near)
    expect(
      found === null || Math.hypot(found.position.x - near.x, found.position.z - near.z) <= 2
    ).toBe(true)
    const others = field
      .crabsOf(0)
      .filter((other) => Math.hypot(other.position.x - far.x, other.position.z - far.z) <= 2)
    expect(field.nearest(far) === null).toBe(others.length === 0)
  })

  it('只算玩家所在那一格的寄居蟹：人在格外，格內 2 以內的寄居蟹也不算在旁邊（AC 5、8）', () => {
    const field = createCrabField(ISLAND_MAP)
    const spot = ISLAND_MAP.fishingSpots[0]
    // 把一隻寄居蟹擺到格邊（陸地上、仍在格內），玩家站在格外 1 的地方
    const crab = firstCrab(field)
    const outward = { x: crab.position.x - spot.x, z: crab.position.z - spot.z }
    const length = Math.hypot(outward.x, outward.z)
    const unit = { x: outward.x / length, z: outward.z / length }
    let inside = crab.position
    for (let step = 0; step < 400; step += 1) {
      const next = { x: inside.x + unit.x * 0.05, z: inside.z + unit.z * 0.05 }
      if (fishingSpotAt(next, ISLAND_MAP) !== 0) break
      inside = next
    }
    crab.position = inside
    const outside = { x: inside.x + unit.x, z: inside.z + unit.z }
    expect(fishingSpotAt(outside, ISLAND_MAP)).not.toBe(0)

    expect(field.nearest(inside)?.id).toBe(crab.id)
    expect(field.nearest(outside)).toBeNull()
  })

  it('非釣點海岸的寄居蟹抓不到：走近也不算在旁邊（AC 2）', () => {
    const field = createCrabField(ISLAND_MAP)
    const shore = field.regions
      .slice(SPOT_COUNT)
      .find((region) => field.crabsOf(region.index).length)
    const crab = field.crabsOf(shore.index)[0]

    expect(field.nearest(crab.position)).toBeNull()
    expect(field.grab(crab.id)).toBe(false)
  })

  it('抓走的那一隻從沙灘消失、下一次分配前不補；抓過的編號再抓是 false', () => {
    const field = createCrabField(ISLAND_MAP)
    const before = field.crabsOf(0).length
    const crab = firstCrab(field)

    expect(field.grab(crab.id)).toBe(true)
    expect(field.crabsOf(0).length).toBe(before - 1)
    expect(field.crabsOf(0).some((other) => other.id === crab.id)).toBe(false)
    expect(field.grab(crab.id)).toBe(false)
    field.update(1)
    expect(field.crabsOf(0).length).toBe(before - 1)
  })

  it('重新分配後，舊的那一隻編號抓不到（邊界情況：正要抓時剛好換掉）', () => {
    const field = createCrabField(ISLAND_MAP)
    const crab = firstCrab(field, 1)
    field.update(firstRedistribution(1, field.regions.length))

    expect(field.grab(crab.id)).toBe(false)
  })
})

describe('island3d/hermitCrabs 在沙灘上爬（AC 4）', () => {
  const field = createCrabField(ISLAND_MAP)
  const crab = field.crabsOf(0)[0]
  const fits = (point) => waterEdgeAt(point, ISLAND_MAP) === 0

  it('停著時時間到了換方向開始走；走一小段後停 1～3 秒', () => {
    const resting = { ...crab, mode: 'rest', left: 0.1 }
    const walking = stepCrab(resting, 0.2, sequence(0.25, 0.5), fits)
    expect(walking.mode).toBe('walk')
    expect(walking.heading.x).toBeCloseTo(0)
    expect(walking.heading.z).toBeCloseTo(1)

    const stopped = stepCrab({ ...walking, left: 0.01 }, 0.02, () => 0.5, fits)
    expect(stopped.mode).toBe('rest')
    expect(stopped.left).toBeCloseTo((CRAB_REST_SECONDS.min + CRAB_REST_SECONDS.max) / 2)
  })

  it('長時間爬也不出所在的格、不進海裡、離海岸線 2 以內', () => {
    let current = crab
    let random = 0.137
    const next = () => (random = (random * 9301 + 0.4927) % 1)
    let moved = false
    for (let i = 0; i < 3000; i += 1) {
      const after = stepCrab(current, 0.05, next, fits)
      moved ||= after.position.x !== crab.position.x || after.position.z !== crab.position.z
      current = after
      expect(fits(current.position)).toBe(true)
    }
    expect(moved).toBe(true)
  })

  it('前面出界時不走過去，改成停下（下次換方向）', () => {
    const walking = { ...crab, mode: 'walk', left: 5, heading: { x: 1, z: 0 } }
    const after = stepCrab(
      walking,
      0.1,
      () => 0.5,
      () => false
    )
    expect(after.position).toEqual(crab.position)
    expect(after.mode).toBe('rest')
  })
})

describe('island3d/hermitCrabs 玩家附近才顯示', () => {
  it('釣點格：玩家離格子中心 36 以內才顯示', () => {
    const [region] = crabRegions(ISLAND_MAP)
    const spot = ISLAND_MAP.fishingSpots[0]
    expect(crabsVisible({ x: spot.x + 36, z: spot.z }, region)).toBe(true)
    expect(crabsVisible({ x: spot.x + 36.1, z: spot.z }, region)).toBe(false)
  })
})
