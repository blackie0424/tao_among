// 魚島 3D：釣竿與浮標（#233 驗收條件 6–8）。釣竿掛在玩家身上（跟著玩家轉向），浮標落在面前的海上。
// 甩竿的時間規則在 fishingCast.js；這裡只照狀態畫。
import * as THREE from 'three'

const ROD = { length: 1.8, radius: 0.03, color: '#7c4a21' }
// 握竿的位置（玩家身上、玩家面向 +z）
const HAND = { x: 0.28, y: 0.95, z: 0.15 }
// 竿子往前傾的角度（弧度，0 是直立）：平常拿著、甩竿往後拉到最後面、甩出去之後
const TILT = { rest: 0.45, back: -0.9, out: 1.1 }
// 甩竿動作的分段（甩竿進度 0～1）：往後拉、甩出去；甩出去之後浮標落水
const SWING = { back: 0.2, out: 0.35 }
const BOBBER = { radius: 0.13, distance: 3, level: -0.3, color: '#dc2626' }
const SEGMENTS = 8

/** 甩竿進度 progress（0～1）時竿子的傾角 */
function tiltAt(progress) {
  if (progress < SWING.back) {
    return TILT.rest + (TILT.back - TILT.rest) * (progress / SWING.back)
  }
  if (progress < SWING.out) {
    return TILT.back + (TILT.out - TILT.back) * ((progress - SWING.back) / (SWING.out - SWING.back))
  }
  return TILT.out
}

/**
 * 做出釣竿（加到 player 的群組上）與浮標（加到 scene）。回傳 { rod, bobber, update }：
 * update({ holding 拿著釣竿, cast 甩竿狀態（fishingCast.js）, position 玩家位置, facing 面海方向, reducedMotion })
 */
export function createFishingGear() {
  const rod = new THREE.Group()
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(ROD.radius * 0.5, ROD.radius, ROD.length, SEGMENTS),
    new THREE.MeshLambertMaterial({ color: ROD.color })
  )
  pole.position.y = ROD.length / 2 // 竿子的底端在握竿的位置
  rod.add(pole)
  rod.position.set(HAND.x, HAND.y, HAND.z)
  rod.visible = false

  const bobber = new THREE.Mesh(
    new THREE.SphereGeometry(BOBBER.radius, SEGMENTS, SEGMENTS),
    new THREE.MeshLambertMaterial({ color: BOBBER.color })
  )
  bobber.visible = false

  function update({ holding, cast, position, facing, reducedMotion }) {
    rod.visible = holding
    const casting = cast.phase === 'casting'
    const progress = casting ? (cast.progress ?? 0) : 0
    rod.rotation.x = casting && !reducedMotion ? tiltAt(progress) : TILT.rest
    bobber.visible = casting && (reducedMotion || progress >= SWING.out)
    if (bobber.visible && facing) {
      bobber.position.set(
        position.x + facing.x * BOBBER.distance,
        BOBBER.level,
        position.z + facing.z * BOBBER.distance
      )
    }
  }

  return { rod, bobber, update }
}
