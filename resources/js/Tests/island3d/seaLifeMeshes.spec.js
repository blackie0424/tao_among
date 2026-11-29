import { describe, expect, it } from 'vitest'
import { createSeaLife } from '@/island3d/seaLifeMeshes'
import { GRAVEL_LEVEL, SEA_LEVEL } from '@/island3d/terrain'
import { foamState } from '@/island3d/seaLife'
import { ISLAND_MAP } from '@/island3d/islandMap'

// #244：每個釣點格建出 12 段白浪、5 條魚影；畫在海面之上、半透明（驗收條件 3）；
// 降到「低」只顯示 2 條（驗收條件 6）；玩家離得遠時整格隱藏（實作決定）

const SPOTS = ISLAND_MAP.fishingSpots
const near = (index) => ({ x: SPOTS[index].x, z: SPOTS[index].z })
const visibleFish = (spotGroup) => spotGroup.userData.fish.filter((mesh) => mesh.visible)

describe('island3d/seaLifeMeshes 白浪與魚影', () => {
  it('每個釣點格一組：12 段白浪、5 條魚影', () => {
    const seaLife = createSeaLife()
    expect(seaLife.group.children).toHaveLength(SPOTS.length)
    seaLife.group.children.forEach((spotGroup) => {
      expect(spotGroup.userData.foam).toHaveLength(12)
      expect(spotGroup.userData.fish).toHaveLength(5)
    })
  })

  it('白浪與魚影畫在海面之上、用半透明材質（不被不透明的海面擋住）', () => {
    const seaLife = createSeaLife()
    seaLife.update(1, { player: near(0) })
    const [spotGroup] = seaLife.group.children
    ;[...spotGroup.userData.foam, ...spotGroup.userData.fish].forEach((mesh) => {
      expect(mesh.position.y).toBeGreaterThan(SEA_LEVEL)
      expect(mesh.material.transparent).toBe(true)
    })
    spotGroup.userData.fish.forEach((mesh) => {
      expect(mesh.material.opacity).toBeGreaterThan(0)
      expect(mesh.material.opacity).toBeLessThan(1)
    })
  })

  it('玩家在附近才顯示那一格，離得遠就隱藏', () => {
    const seaLife = createSeaLife()
    seaLife.update(1, { player: near(0) })
    const groups = seaLife.group.children
    expect(groups[0].visible).toBe(true)
    const far = groups.filter(
      (_, i) => Math.hypot(SPOTS[i].x - SPOTS[0].x, SPOTS[i].z - SPOTS[0].z) > 36
    )
    expect(far.length).toBeGreaterThan(0)
    far.forEach((spotGroup) => expect(spotGroup.visible).toBe(false))
  })

  it('白浪亮度跟著時間變：同一段在不同時刻亮度不同', () => {
    const seaLife = createSeaLife()
    const [spotGroup] = seaLife.group.children
    seaLife.update(1, { player: near(0) })
    const before = spotGroup.userData.foam.map((mesh) => mesh.material.opacity)
    seaLife.update(1.5, { player: near(0) })
    const after = spotGroup.userData.foam.map((mesh) => mesh.material.opacity)
    expect(after).not.toEqual(before)
  })

  it('打上岸的白浪畫在砂石之上（規格修訂 1）', () => {
    const seaLife = createSeaLife()
    const [spotGroup] = seaLife.group.children
    const { segments, foam } = spotGroup.userData
    // 找一段在某拍打上岸的時刻
    const found = segments
      .flatMap((segment, i) =>
        Array.from({ length: 60 }, (_, n) => ({
          i,
          seconds: (n + 0.6) * segment.periodSeconds - segment.phaseSeconds,
        }))
      )
      .find(({ i, seconds }) => foamState(segments[i], seconds).ashore)
    expect(found).toBeDefined()
    seaLife.update(found.seconds, { player: near(0) })
    expect(foam[found.i].position.y).toBeGreaterThan(GRAVEL_LEVEL)
  })

  it('降到「低」：每格只顯示 2 條魚影；「中」5 條', () => {
    const seaLife = createSeaLife()
    seaLife.update(1, { player: near(0) })
    const [spotGroup] = seaLife.group.children
    expect(visibleFish(spotGroup)).toHaveLength(5)
    seaLife.setQuality('low')
    seaLife.update(1.1, { player: near(0) })
    expect(visibleFish(spotGroup)).toHaveLength(2)
  })
})
