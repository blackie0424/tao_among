// 魚島 3D：釣竿、浮標與水花（#233 驗收條件 6–8，規格修訂 3）。釣竿掛在玩家身上（跟著玩家轉向），
// 浮標落在面前的海上：等待時上下浮動，上鉤時往下沉、旁邊一圈水花。甩竿的時間規則在 fishingCast.js；這裡只照狀態畫。
// #241 上鉤這一段是 1.5 秒的拉竿窗口（progress 照窗口算）；拉線（reel）時竿子往後扳、浮標被拉在水面下。
import * as THREE from 'three'

const ROD = { length: 1.8, radius: 0.03, color: '#7c4a21' }
// 握竿的位置（玩家身上、玩家面向 +z）
const HAND = { x: 0.28, y: 0.95, z: 0.15 }
// 竿子往前傾的角度（弧度，0 是直立）：平常拿著、甩竿往後拉到最後面、甩出去之後
const TILT = { rest: 0.45, back: -0.9, out: 1.1, reel: -0.2 }
// 甩竿動作（swing 這一段的進度 0～1）：前段往後拉、後段甩出去
const SWING_BACK = 0.4
const BOBBER = { radius: 0.13, distance: 3, level: -0.3, color: '#dc2626' }
// 等待時浮標上下浮動：幅度與每秒幾下
const BOB = { height: 0.05, perSecond: 1.2 }
// 上鉤時浮標最深沉到多低（上鉤這一段裡沉下去兩次）
const BITE_DEPTH = 0.22
const BITE_DIPS = 2
// #241 拉線時浮標被拉在水面下多深
const REEL_DEPTH = 0.15
// 水花：浮標旁的一圈，上鉤時從小擴大、變淡
const SPLASH = { inner: 0.2, outer: 0.3, grow: 3, opacity: 0.85, color: '#ffffff' }
const SEGMENTS = 16

/** 甩竿這一段的進度 progress（0～1）時竿子的傾角 */
function swingTilt(progress) {
  if (progress < SWING_BACK) {
    return TILT.rest + (TILT.back - TILT.rest) * (progress / SWING_BACK)
  }
  return TILT.back + (TILT.out - TILT.back) * ((progress - SWING_BACK) / (1 - SWING_BACK))
}

/** 浮標離平常高度多少：等待時浮動、上鉤時往下沉、拉線時拉在水面下；其他時候 0 */
function bobberOffset({ stage, progress, waitSeconds }) {
  if (stage === 'wait') {
    return BOB.height * Math.sin(2 * Math.PI * BOB.perSecond * progress * waitSeconds)
  }
  if (stage === 'bite') {
    return -BITE_DEPTH * Math.abs(Math.sin(Math.PI * BITE_DIPS * progress))
  }
  if (stage === 'reel') {
    return -REEL_DEPTH
  }
  return 0
}

/** 沒在甩竿動作時竿子的傾角：拉線時往後扳（減少動態也一樣，表示正在拉線），其他時候平常拿著 */
function rodTilt(cast) {
  return cast.phase === 'casting' && cast.stage === 'reel' ? TILT.reel : TILT.rest
}

function buildRod() {
  const rod = new THREE.Group()
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(ROD.radius * 0.5, ROD.radius, ROD.length, SEGMENTS),
    new THREE.MeshLambertMaterial({ color: ROD.color })
  )
  pole.position.y = ROD.length / 2 // 竿子的底端在握竿的位置
  rod.add(pole)
  rod.position.set(HAND.x, HAND.y, HAND.z)
  rod.visible = false
  return rod
}

function buildSplash() {
  const geometry = new THREE.RingGeometry(SPLASH.inner, SPLASH.outer, SEGMENTS)
  geometry.rotateX(-Math.PI / 2)
  const splash = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ color: SPLASH.color, transparent: true, opacity: SPLASH.opacity })
  )
  splash.visible = false
  return splash
}

/**
 * 做出釣竿（加到 player 的群組上）、浮標與水花（加到 scene）。回傳 { rod, bobber, splash, update }：
 * update({ holding 拿著釣竿, cast 甩竿狀態（fishingCast.js）, position 玩家位置, facing 面海方向, reducedMotion })
 */
export function createFishingGear() {
  const rod = buildRod()
  const bobber = new THREE.Mesh(
    new THREE.SphereGeometry(BOBBER.radius, SEGMENTS, SEGMENTS),
    new THREE.MeshLambertMaterial({ color: BOBBER.color })
  )
  bobber.visible = false
  const splash = buildSplash()

  function update({ holding, cast, position, facing, reducedMotion }) {
    rod.visible = holding
    const casting = cast.phase === 'casting'
    const swinging = casting && cast.stage === 'swing'
    rod.rotation.x = swinging && !reducedMotion ? swingTilt(cast.progress) : rodTilt(cast)
    // 減少動態：甩竿一開始浮標就在水上、不浮動不下沉、沒有水花
    bobber.visible = casting && (reducedMotion || !swinging)
    splash.visible = casting && cast.stage === 'bite' && !reducedMotion
    if (!bobber.visible || !facing) {
      return
    }
    const x = position.x + facing.x * BOBBER.distance
    const z = position.z + facing.z * BOBBER.distance
    bobber.position.set(x, BOBBER.level + (reducedMotion ? 0 : bobberOffset(cast)), z)
    if (splash.visible) {
      splash.position.set(x, BOBBER.level, z)
      splash.scale.setScalar(1 + SPLASH.grow * cast.progress)
      splash.material.opacity = SPLASH.opacity * (1 - cast.progress)
    }
  }

  return { rod, bobber, splash, update }
}
