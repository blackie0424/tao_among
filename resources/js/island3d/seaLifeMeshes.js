// 魚島 3D：釣點的白浪與魚影畫出來的樣子（#244）。位置、亮度、朝向都照 seaLife.js 算，這裡只照狀態畫。
// 海面是不透明的，白浪與魚影都平放在海面之上一點點、用半透明（魚影看起來像水裡的影子）。
import * as THREE from 'three'
import { ISLAND_MAP } from './islandMap'
import {
  fishSchool,
  fishShown,
  fishState,
  foamSegments,
  foamState,
  seaLifeVisible,
} from './seaLife'
import { GRAVEL_LEVEL, SEA_LEVEL } from './terrain'

// 白浪：寬、平常離海面多高、打上岸那一拍離砂石多高（要高過砂石小路，不被蓋住）
const FOAM = { width: 0.3, lift: 0.04, ashoreLift: 0.03, color: '#ffffff' }
// 魚影：身長、身寬佔身長的比例、尾巴長佔身長的比例、尾巴從身體半長的幾成處長出、尾巴末端半寬佔尾巴長的比例
const FISH = {
  length: 0.6,
  bodyWidth: 0.36,
  tail: 0.32,
  tailRoot: 0.8,
  tailSpread: 0.6,
  lift: 0.02,
  color: '#123a52',
  opacity: 0.4,
}
const FISH_CURVE_POINTS = 12

/** 平放在 x–z 平面上的物件轉到朝 direction（物件本身朝 +x） */
const yawToward = (direction) => Math.atan2(-direction.z, direction.x)

/** 魚影的形狀：橢圓身體＋三角尾巴，頭朝 +x，平放 */
function fishGeometry() {
  const half = FISH.length / 2
  const shape = new THREE.Shape()
  shape.absellipse(0, 0, half, (FISH.length * FISH.bodyWidth) / 2, 0, Math.PI * 2)
  const tail = new THREE.Shape()
  const tailLength = FISH.length * FISH.tail
  tail.moveTo(-half * FISH.tailRoot, 0)
  tail.lineTo(-half - tailLength, tailLength * FISH.tailSpread)
  tail.lineTo(-half - tailLength, -tailLength * FISH.tailSpread)
  const geometry = new THREE.ShapeGeometry([shape, tail], FISH_CURVE_POINTS)
  geometry.rotateX(-Math.PI / 2)
  return geometry
}

function foamMesh(segment) {
  const geometry = new THREE.PlaneGeometry(segment.halfLength * 2, FOAM.width)
  geometry.rotateX(-Math.PI / 2)
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color: FOAM.color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
  )
  mesh.position.y = SEA_LEVEL + FOAM.lift
  mesh.rotation.y = yawToward(segment.along)
  return mesh
}

function fishMesh(geometry, material) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = SEA_LEVEL + FISH.lift
  return mesh
}

/** 一個釣點格的白浪與魚影；userData 留著網格與規則算出的配置，每張畫面更新用 */
function buildSpot(spot, index, fishParts) {
  const group = new THREE.Group()
  const segments = foamSegments(spot, ISLAND_MAP, index)
  const school = fishSchool(spot, ISLAND_MAP, index)
  const foam = segments.map(foamMesh)
  const fish = school.map(() => fishMesh(fishParts.geometry, fishParts.material))
  group.add(...foam, ...fish)
  group.userData = { spot, segments, school, foam, fish }
  return group
}

function updateSpot(group, seconds, { reducedMotion, shown }) {
  const { segments, school, foam, fish } = group.userData
  segments.forEach((segment, i) => {
    const { center, opacity, ashore } = foamState(segment, seconds, { reducedMotion })
    foam[i].position.set(
      center.x,
      ashore ? GRAVEL_LEVEL + FOAM.ashoreLift : SEA_LEVEL + FOAM.lift,
      center.z
    )
    foam[i].material.opacity = opacity
  })
  school.forEach((route, i) => {
    const { position, heading } = fishState(route, seconds, { reducedMotion })
    fish[i].visible = i < shown
    fish[i].position.x = position.x
    fish[i].position.z = position.z
    fish[i].rotation.y = yawToward(heading)
  })
}

/**
 * 12 個釣點格的白浪與魚影：{ group, update(seconds, { player, reducedMotion }), setQuality(level) }。
 * 玩家附近的格子才顯示、才更新；畫質降到「低」時每格只顯示 2 條魚影
 */
export function createSeaLife() {
  const fishParts = {
    geometry: fishGeometry(),
    material: new THREE.MeshBasicMaterial({
      color: FISH.color,
      transparent: true,
      opacity: FISH.opacity,
      depthWrite: false,
    }),
  }
  const group = new THREE.Group()
  group.add(...ISLAND_MAP.fishingSpots.map((spot, index) => buildSpot(spot, index, fishParts)))
  let shown = fishShown('high')

  return {
    group,
    update(seconds, { player, reducedMotion = false }) {
      group.children.forEach((spotGroup) => {
        spotGroup.visible = seaLifeVisible(player, spotGroup.userData.spot, ISLAND_MAP.hexRadius)
        if (spotGroup.visible) {
          updateSpot(spotGroup, seconds, { reducedMotion, shown })
        }
      })
    },
    setQuality(level) {
      shown = fishShown(level)
    },
  }
}
