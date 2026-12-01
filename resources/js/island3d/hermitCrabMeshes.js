// 魚島 3D：寄居蟹畫出來的樣子（#241 步驟 1）。分布、重新分配、爬都照 hermitCrabs.js 算，這裡只照狀態畫。
// 離玩家 2 以外是小小的深色影子，2 以內看得出殼（三種殼）、紅橘色的腳、螯與眼柄。
// 只在玩家附近的區域顯示與更新（同魚影）；畫質「低」時非釣點海岸的影子不顯示。
import * as THREE from 'three'
import { CRAB_GRAB_DISTANCE, createCrabField, crabsVisible } from './hermitCrabs'
import { ISLAND_MAP } from './islandMap'
import { signMaterial } from './landmarkMeshes'
import { LABEL_ASPECT } from './terrain'

/** 走近時頭上的名稱 */
export const CRAB_NAME = '寄居蟹'
// 殼外面的腳、螯、眼柄的顏色；影子的顏色與透明度、離地多高
const LIMB_COLOR = '#e0582b'
const EYE_COLOR = '#1f1f1f'
const SHADOW = { color: '#3a2f25', opacity: 0.6, lift: 0.03, radius: 0.5 }
// 三種殼的顏色（設計稿甲乙丙）：底色、斑點色（沒有斑點為 null）
const SHELL_LOOKS = {
  small: { color: '#d9d6cf', spots: null },
  round: { color: '#7a5230', spots: '#5f8a3a' },
  big: { color: '#f3e9d2', spots: '#e08a3c' },
}
// 殼上幾個斑點、斑點大小（佔殼的比例）
const SHELL_SPOTS = 5
const SPOT_SIZE = 0.18
// 腳：每邊幾隻、長度與粗細（佔殼的比例）；螯、眼柄的大小
const LEGS_PER_SIDE = 3
const LEG = { length: 0.55, radius: 0.05 }
const CLAW = 0.18
const EYE_STALK = { length: 0.3, radius: 0.03, tip: 0.06 }
// 點寄居蟹的範圍（看不到，只給射線判斷），比殼大一點，手指比較好點
const HIT_RADIUS = 0.6
// 名稱在殼上方多高、在畫面上的高度（同叔叔頭上的短話）
const LABEL_GAP = 0.4
const LABEL_SCREEN_HEIGHT = 0.024
const ignoreRaycast = () => {}

const flat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra })

/** 一種殼的形狀（大小 1，之後依每隻的大小縮放）：甲 尖螺、乙 圓胖、丙 大而扁 */
function shellGeometry(kind) {
  if (kind === 'small') {
    const geometry = new THREE.ConeGeometry(0.4, 1, 10)
    geometry.rotateZ(-Math.PI / 2.4)
    geometry.translate(0, 0.35, 0)
    return geometry
  }
  const geometry = new THREE.SphereGeometry(0.5, 14, 10)
  geometry.scale(1, kind === 'big' ? 0.7 : 0.85, 1)
  geometry.translate(0, 0.4, 0)
  return geometry
}

/** 殼與斑點：每一種殼一份形狀與材質，所有寄居蟹共用 */
function shellParts() {
  return Object.fromEntries(
    Object.entries(SHELL_LOOKS).map(([kind, look]) => [
      kind,
      {
        geometry: shellGeometry(kind),
        material: flat(look.color),
        spot: look.spots && flat(look.spots),
      },
    ])
  )
}

/** 殼外的腳、螯、眼柄（大小 1） */
function limbs(parts) {
  const group = new THREE.Group()
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < LEGS_PER_SIDE; k += 1) {
      const leg = new THREE.Mesh(parts.leg, parts.limb)
      leg.position.set(0.25 - k * 0.2, 0.08, side * 0.35)
      leg.rotation.x = (side * Math.PI) / 2.6
      group.add(leg)
    }
    const claw = new THREE.Mesh(parts.claw, parts.limb)
    claw.position.set(0.5, 0.12, side * 0.15)
    const stalk = new THREE.Mesh(parts.stalk, parts.limb)
    stalk.position.set(0.45, 0.3, side * 0.06)
    const eye = new THREE.Mesh(parts.eye, parts.eyeMaterial)
    eye.position.set(0.45, 0.3 + EYE_STALK.length / 2, side * 0.06)
    group.add(claw, stalk, eye)
  }
  return group
}

/** 一隻寄居蟹：影子、看得出殼的樣子（殼＋斑點＋腳）、點的範圍；userData.crab 是規則算的那一隻 */
function crabFigure(crab, parts) {
  const group = new THREE.Group()
  const shadow = new THREE.Mesh(parts.shadow, parts.shadowMaterial)
  shadow.position.y = SHADOW.lift
  const detail = new THREE.Group()
  const shell = parts.shells[crab.kind]
  detail.add(new THREE.Mesh(shell.geometry, shell.material), limbs(parts))
  if (shell.spot) {
    for (let k = 0; k < SHELL_SPOTS; k += 1) {
      const spot = new THREE.Mesh(parts.spot, shell.spot)
      const angle = (k / SHELL_SPOTS) * Math.PI * 2
      spot.position.set(0.3 * Math.cos(angle), 0.55, 0.3 * Math.sin(angle))
      detail.add(spot)
    }
  }
  const hit = new THREE.Mesh(parts.hit, parts.hitMaterial)
  group.add(shadow, detail, hit)
  group.scale.setScalar(crab.size)
  group.userData = { crab, shadow, detail, hit }
  return group
}

/** 寄居蟹擺到現在的位置、面向爬的方向；玩家 2 以內看得出殼，以外是影子 */
function placeFigure(figure, crab, player) {
  figure.userData.crab = crab
  figure.position.set(crab.position.x, 0, crab.position.z)
  figure.rotation.y = Math.atan2(-crab.heading.z, crab.heading.x)
  const close =
    Math.hypot(player.x - crab.position.x, player.z - crab.position.z) <= CRAB_GRAB_DISTANCE
  figure.userData.detail.visible = close
  figure.userData.shadow.visible = !close
}

function createParts() {
  const shadow = new THREE.CircleGeometry(SHADOW.radius, 16)
  shadow.rotateX(-Math.PI / 2)
  const leg = new THREE.CylinderGeometry(LEG.radius, LEG.radius, LEG.length, 5)
  const stalk = new THREE.CylinderGeometry(EYE_STALK.radius, EYE_STALK.radius, EYE_STALK.length, 5)
  return {
    shells: shellParts(),
    shadow,
    shadowMaterial: new THREE.MeshBasicMaterial({
      color: SHADOW.color,
      transparent: true,
      opacity: SHADOW.opacity,
      depthWrite: false,
    }),
    spot: new THREE.SphereGeometry(SPOT_SIZE / 2, 6, 4),
    leg,
    claw: new THREE.BoxGeometry(CLAW, CLAW * 0.6, CLAW * 0.8),
    stalk,
    eye: new THREE.SphereGeometry(EYE_STALK.tip, 6, 4),
    limb: flat(LIMB_COLOR),
    eyeMaterial: flat(EYE_COLOR),
    hit: new THREE.SphereGeometry(HIT_RADIUS, 8, 6),
    hitMaterial: new THREE.MeshBasicMaterial({ visible: false }),
  }
}

/** 名稱：一開始不顯示、點不到 */
function nameLabel(material) {
  const label = new THREE.Sprite(material)
  label.scale.set(LABEL_SCREEN_HEIGHT * LABEL_ASPECT, LABEL_SCREEN_HEIGHT, 1)
  label.visible = false
  label.raycast = ignoreRaycast
  return label
}

/** 這一區重建：拿掉舊的寄居蟹、照 crabs 建新的；figures 是編號 → 寄居蟹的對照 */
function buildRegion(regionGroup, crabs, figures, parts) {
  regionGroup.children.forEach((figure) => figures.delete(figure.userData.crab.id))
  regionGroup.clear()
  crabs.forEach((crab) => {
    const figure = crabFigure(crab, parts)
    figures.set(crab.id, figure)
    regionGroup.add(figure)
  })
}

/** 名稱放到那一隻寄居蟹上方；沒有那一隻（undefined）時不顯示 */
function showLabel(label, figure) {
  label.visible = figure !== undefined
  if (figure) {
    const { position, size } = figure.userData.crab
    label.position.set(position.x, size + LABEL_GAP, position.z)
  }
}

/**
 * 一區：玩家附近才顯示（低畫質時非釣點海岸不顯示）；顯示的才爬、才擺位置。
 * world 是 { field, regionGroups, figures }
 */
function updateRegion(world, region, deltaSeconds, { player, reducedMotion, lowQuality }) {
  const { field, regionGroups, figures } = world
  const regionGroup = regionGroups[region.index]
  regionGroup.visible = crabsVisible(player, region) && !(lowQuality && region.spot === null)
  if (!regionGroup.visible) return
  if (!reducedMotion) field.crawl(deltaSeconds, region.index)
  field.crabsOf(region.index).forEach((crab) => {
    const figure = figures.get(crab.id)
    if (figure) placeFigure(figure, crab, player)
  })
}

/** 抓走 id 那一隻：規則裡抓得到才把牠從畫面拿掉，回傳抓不抓得到 */
function grabFigure({ field, figures }, id) {
  if (!field.grab(id)) return false
  figures.get(id)?.removeFromParent()
  figures.delete(id)
  return true
}

/**
 * 全島的寄居蟹：{ group, label 頭上的「寄居蟹」（拉近時放大，同名字標示）,
 *   update(seconds, deltaSeconds, { player, reducedMotion, nearId 旁邊那一隻的編號（顯示名稱；沒有為 null）}),
 *   nearest(player) 玩家所在釣點格裡、旁邊（2 以內）最近的寄居蟹或 null, grab(id) 抓走（抓得到回傳 true）,
 *   isTapped(raycaster, id) 點到的是不是那一隻, setQuality(level) }。
 * labelMaterial(text) 做名稱的材質（預設同建築招牌）
 */
export function createHermitCrabs({ labelMaterial = signMaterial } = {}) {
  const field = createCrabField(ISLAND_MAP)
  const parts = createParts()
  const world = {
    field,
    regionGroups: field.regions.map(() => new THREE.Group()),
    figures: new Map(),
  }
  const label = nameLabel(labelMaterial(CRAB_NAME))
  const group = new THREE.Group()
  group.add(...world.regionGroups, label)
  const build = (index) =>
    buildRegion(world.regionGroups[index], field.crabsOf(index), world.figures, parts)
  field.regions.forEach((region) => build(region.index))
  let lowQuality = false

  return {
    group,
    label,
    update(seconds, deltaSeconds, { player, reducedMotion = false, nearId = null }) {
      field.update(seconds).forEach(build)
      field.regions.forEach((region) =>
        updateRegion(world, region, deltaSeconds, { player, reducedMotion, lowQuality })
      )
      showLabel(label, nearId === null ? undefined : world.figures.get(nearId))
    },
    nearest: (player) => field.nearest(player),
    grab: (id) => grabFigure(world, id),
    isTapped: (raycaster, id) => {
      const figure = world.figures.get(id)
      return figure !== undefined && raycaster.intersectObject(figure.userData.hit).length > 0
    },
    setQuality(level) {
      lowQuality = level === 'low'
    },
  }
}
