import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createHermitCrabs } from '@/island3d/hermitCrabMeshes'
import { ISLAND_MAP } from '@/island3d/islandMap'

// #241 步驟 1：寄居蟹畫出來的規則（外觀靠部署分支實測）：顯示範圍內遠近都畫完整的寄居蟹（規格修訂 1）；
// 減少動態效果時不爬；畫質「低」時非釣點海岸不顯示；抓走的那一隻消失；旁邊那一隻頭上顯示名稱

const labelMaterial = () => new THREE.SpriteMaterial()
const SPOT_COUNT = ISLAND_MAP.fishingSpots.length
const spotGroup = (crabs, index) => crabs.group.children[index]
const figuresOf = (crabs, index) => spotGroup(crabs, index).children
const near = (index) => ({
  x: ISLAND_MAP.fishingSpots[index].x,
  z: ISLAND_MAP.fishingSpots[index].z,
})

describe('island3d/hermitCrabMeshes 寄居蟹', () => {
  it('顯示範圍內遠近都畫完整的寄居蟹，沒有小影子（AC 4，規格修訂 1）', () => {
    const crabs = createHermitCrabs({ labelMaterial })
    const [figure] = figuresOf(crabs, 0)
    const { position } = figure.userData.crab

    crabs.update(0, 0, { player: position, reducedMotion: true })
    expect(figure.userData.detail.visible).toBe(true)

    crabs.update(0, 0, { player: { x: position.x + 10, z: position.z }, reducedMotion: true })
    expect(spotGroup(crabs, 0).visible).toBe(true)
    expect(figure.userData.detail.visible).toBe(true)
    expect(figure.userData.shadow).toBeUndefined()
  })

  it('玩家看得到的釣點格到時間先不換，走遠後才換（AC 3，規格修訂 1）', () => {
    const crabs = createHermitCrabs({ labelMaterial })
    const ids = () => figuresOf(crabs, 0).map((figure) => figure.userData.crab.id)
    const before = ids()

    crabs.update(180, 0, { player: near(0), reducedMotion: true })
    expect(ids()).toEqual(before)

    crabs.update(181, 0, { player: { x: 100000, z: 100000 }, reducedMotion: true })
    expect(ids()).not.toEqual(before)
  })

  it('減少動態效果時不爬、停在原地（AC 4）', () => {
    const crabs = createHermitCrabs({ labelMaterial })
    const [figure] = figuresOf(crabs, 0)
    const before = { ...figure.userData.crab.position }

    for (let i = 1; i <= 100; i += 1) {
      crabs.update(i * 0.1, 0.1, { player: near(0), reducedMotion: true })
    }

    expect(figure.position.x).toBeCloseTo(before.x)
    expect(figure.position.z).toBeCloseTo(before.z)
  })

  it('沒有減少動態效果時會爬', () => {
    const crabs = createHermitCrabs({ labelMaterial })
    const starts = figuresOf(crabs, 0).map((figure) => ({ ...figure.userData.crab.position }))

    for (let i = 1; i <= 100; i += 1) {
      crabs.update(i * 0.1, 0.1, { player: near(0) })
    }

    const moved = figuresOf(crabs, 0).some(
      (figure, k) => figure.position.x !== starts[k].x || figure.position.z !== starts[k].z
    )
    expect(moved).toBe(true)
  })

  it('畫質「低」時非釣點海岸的寄居蟹不顯示，釣點格照常顯示', () => {
    const crabs = createHermitCrabs({ labelMaterial })
    // 玩家站在一段有寄居蟹的海岸旁（regionGroups 之後是名稱，不算）
    const shoreIndex = crabs.group.children.findIndex(
      (child, index) => index >= SPOT_COUNT && child.isGroup && child.children.length > 0
    )
    const shore = spotGroup(crabs, shoreIndex)
    const at = shore.children[0].userData.crab.position

    crabs.update(0, 0, { player: at, reducedMotion: true })
    expect(shore.visible).toBe(true)
    crabs.setQuality('low')
    crabs.update(0, 0, { player: at, reducedMotion: true })
    expect(shore.visible).toBe(false)

    crabs.update(0, 0, { player: near(0), reducedMotion: true })
    expect(spotGroup(crabs, 0).visible).toBe(true)
  })

  it('玩家離得遠時整區隱藏', () => {
    const crabs = createHermitCrabs({ labelMaterial })
    crabs.update(0, 0, { player: { x: 100000, z: 100000 }, reducedMotion: true })
    expect(spotGroup(crabs, 0).visible).toBe(false)
  })

  it('抓走的那一隻從沙灘消失（AC 5）', () => {
    const crabs = createHermitCrabs({ labelMaterial })
    const count = figuresOf(crabs, 0).length
    const { id } = figuresOf(crabs, 0)[0].userData.crab

    expect(crabs.grab(id)).toBe(true)
    expect(figuresOf(crabs, 0)).toHaveLength(count - 1)
    expect(crabs.grab(id)).toBe(false)
  })

  it('旁邊那一隻頭上顯示「寄居蟹」，沒有旁邊的就不顯示（AC 5）', () => {
    const crabs = createHermitCrabs({ labelMaterial })
    const { crab } = figuresOf(crabs, 0)[0].userData

    crabs.update(0, 0, { player: crab.position, reducedMotion: true, nearId: crab.id })
    expect(crabs.label.visible).toBe(true)
    expect(crabs.label.position.x).toBeCloseTo(crab.position.x)

    crabs.update(0, 0, { player: crab.position, reducedMotion: true, nearId: null })
    expect(crabs.label.visible).toBe(false)
  })
})
