// 魚島 3D：寄居蟹（#241 步驟 1）。釣點格的沙灘每次分配 1～5 隻可以抓的寄居蟹（當魚餌）；
// 其他海岸每一段 0～3 隻、抓不到。每一區每 180 秒整區重新分配一次，各區的時間錯開；玩家看得到的那一區延後到離開才換。
// 這裡只算分布、時間、附近哪一隻、抓走、怎麼爬，不依賴 three.js；畫出來在 hermitCrabMeshes.js。
import { seededRandom } from './family'
import { coastDistance, fishingSpotAt, isOnLand, waterEdgeAt } from './fishingSpots'
import { spotCoast } from './seaLife'

/** 每區多久重新分配一次（秒） */
export const REDISTRIBUTE_SECONDS = 180
/** 釣點格一次分配幾隻：亂數小於第 k 個門檻就是 k + 1 隻（1 隻 10%、2 隻 20%、3 隻 40%、4 隻 20%、其餘 5 隻 10%） */
const SPOT_COUNT_THRESHOLDS = [0.1, 0.3, 0.7, 0.9]
/** 非釣點海岸每一段最多幾隻（抓不到） */
export const SHORE_CRABS_MAX = 3
/** 非釣點海岸每隔多長切一段 */
export const SHORE_SEGMENT_LENGTH = 24
/** 寄居蟹離海岸線最遠多少（沙灘） */
export const CRAB_SHORE_DISTANCE = 2
/** 玩家離寄居蟹多近算在旁邊（可以抓） */
export const CRAB_GRAB_DISTANCE = 2
/**
 * 三種殼：甲 小尖螺殼 50%、乙 圓胖蠑螺殼 35%、丙 大花紋殼 15%。below 是抽到這一種的亂數上限（累加的機率），
 * 最後一種是其餘
 */
export const SHELLS = [
  { kind: 'small', size: 0.25, below: 0.5 },
  { kind: 'round', size: 0.35, below: 0.85 },
  { kind: 'big', size: 0.5, below: 1 },
]
/** 大小隨機上下差多少（比例） */
export const SHELL_SIZE_JITTER = 0.1
/** 爬：每秒走多遠、一次走幾秒、停幾秒 */
export const CRAB_SPEED = 0.25
export const CRAB_WALK_SECONDS = { min: 0.8, max: 2 }
export const CRAB_REST_SECONDS = { min: 1, max: 3 }

// 擺位置：離海岸線多遠（往陸地內）、最多試幾次
const PLACE_INSET = { min: 0.3, max: 1.8 }
const PLACE_TRIES = 200
// 切非釣點海岸時每一小段多長（看中點在不在釣點格內）
const SHORE_STEP = 0.5
// 玩家離釣點格中心幾個格子半徑以內才顯示（同魚影）
const VISIBLE_HEX_RADII = 3
// 不同區域、第幾次分配各用不同的種子
const REGION_SEED_STEP = 7919
const ROUND_SEED_STEP = 104729
const CRAB_SEED = 303
const FULL_TURN = Math.PI * 2

const between = (low, high, random) => low + random() * (high - low)
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const lengthOf = ({ from, to }) => distance(from, to)

/** 釣點格這一次分配幾隻（1～5，依 SPOT_COUNT_THRESHOLDS） */
export function crabCount(random) {
  const value = random()
  const index = SPOT_COUNT_THRESHOLDS.findIndex((threshold) => value < threshold)
  return (index === -1 ? SPOT_COUNT_THRESHOLDS.length : index) + 1
}

/** 抽一種殼與大小：{ kind, size } */
export function crabShell(random) {
  const value = random()
  const shell = SHELLS.find(({ below }) => value < below) ?? SHELLS.at(-1)
  const scale = 1 + between(-SHELL_SIZE_JITTER, SHELL_SIZE_JITTER, random)
  return { kind: shell.kind, size: shell.size * scale }
}

/** 海岸線切成每段 SHORE_STEP 的小段，依海岸線順序；每小段記它從起點算起的距離 */
function coastSteps(coast) {
  let walked = 0
  return coast.flatMap((from, i) => {
    const to = coast[(i + 1) % coast.length]
    const length = distance(from, to)
    const count = Math.max(1, Math.ceil(length / SHORE_STEP))
    const at = (k) => ({
      x: from.x + ((to.x - from.x) * k) / count,
      z: from.z + ((to.z - from.z) * k) / count,
    })
    const steps = Array.from({ length: count }, (_, k) => ({
      from: at(k),
      to: at(k + 1),
      along: walked + (length * k) / count,
    }))
    walked += length
    return steps
  })
}

/** 非釣點海岸：每 SHORE_SEGMENT_LENGTH 一段，扣掉釣點格內的部分；整段都在釣點格內的不算 */
function shoreSegments(map) {
  const segments = new Map()
  coastSteps(map.coast).forEach((step) => {
    const middle = { x: (step.from.x + step.to.x) / 2, z: (step.from.z + step.to.z) / 2 }
    if (fishingSpotAt(middle, map) !== null) return
    const key = Math.floor(step.along / SHORE_SEGMENT_LENGTH)
    if (!segments.has(key)) segments.set(key, [])
    segments.get(key).push({ from: step.from, to: step.to })
  })
  return [...segments.values()]
}

/** 一串海岸線小段的中心與半徑（判斷玩家附近用） */
function extentOf(pieces, hexRadius) {
  const points = pieces.flatMap(({ from, to }) => [from, to])
  const center = {
    x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
    z: points.reduce((sum, p) => sum + p.z, 0) / points.length,
  }
  const reach = Math.max(...points.map((p) => distance(p, center)))
  return { center, visibleRange: hexRadius * VISIBLE_HEX_RADII + reach }
}

/**
 * 全部區域，依編號：0～11 是釣點格（照 fishingSpots 的順序），12 起是非釣點海岸（照海岸線順序）。
 * 每區 { index, spot 第幾個釣點格（非釣點海岸為 null）, pieces 海岸線, center, visibleRange 玩家離 center 多近才顯示 }
 */
export function crabRegions(map) {
  const spots = (map.fishingSpots ?? []).map((spot, index) => ({
    index,
    spot: index,
    pieces: spotCoast(spot, map),
    center: { x: spot.x, z: spot.z },
    visibleRange: map.hexRadius * VISIBLE_HEX_RADII,
  }))
  const shores = shoreSegments(map).map((pieces, k) => ({
    index: spots.length + k,
    spot: null,
    pieces,
    ...extentOf(pieces, map.hexRadius),
  }))
  return [...spots, ...shores]
}

/** 第 index 區（共 count 區）第一次重新分配在第幾秒：index × 180 ÷ count，第 0 區是 180 */
export function firstRedistribution(index, count) {
  return index === 0 ? REDISTRIBUTE_SECONDS : (index * REDISTRIBUTE_SECONDS) / count
}

/** 第 index 區在 seconds 時是第幾次分配（一開始是 0，到時間的那一刻含） */
export function redistributionRound(index, count, seconds) {
  const first = firstRedistribution(index, count)
  return seconds < first ? 0 : 1 + Math.floor((seconds - first) / REDISTRIBUTE_SECONDS)
}

/** 點 point 在不在這一區的沙灘：釣點格是格內水邊；非釣點海岸是陸地、離海岸線 2 以內、不在釣點格、靠這一段 */
function regionFits(region, map) {
  if (region.spot !== null) {
    return (point) => waterEdgeAt(point, map) === region.spot
  }
  return (point) =>
    isOnLand(point, map.coast) &&
    coastDistance(point, map.coast) <= CRAB_SHORE_DISTANCE &&
    fishingSpotAt(point, map) === null &&
    region.pieces.some(({ from, to }) => coastDistance(point, [from, to]) <= CRAB_SHORE_DISTANCE)
}

/** 這一區海岸線上隨機一點往陸地內 PLACE_INSET 的位置；試不出來是 null */
function placeCrab(region, fits, random) {
  const total = region.pieces.reduce((sum, piece) => sum + lengthOf(piece), 0)
  for (let tries = 0; tries < PLACE_TRIES; tries += 1) {
    let left = random() * total
    const piece = region.pieces.find((p) => (left -= lengthOf(p)) <= 0) ?? region.pieces.at(-1)
    const t = random()
    const at = {
      x: piece.from.x + (piece.to.x - piece.from.x) * t,
      z: piece.from.z + (piece.to.z - piece.from.z) * t,
    }
    const length = lengthOf(piece)
    const normal = {
      x: -(piece.to.z - piece.from.z) / length,
      z: (piece.to.x - piece.from.x) / length,
    }
    const inset = between(PLACE_INSET.min, PLACE_INSET.max, random)
    for (const sign of [1, -1]) {
      const point = { x: at.x + normal.x * inset * sign, z: at.z + normal.z * inset * sign }
      if (fits(point)) return point
    }
  }
  return null
}

const randomHeading = (random) => {
  const angle = random() * FULL_TURN
  return { x: Math.cos(angle), z: Math.sin(angle) }
}

/**
 * 第 round 次分配時這一區的寄居蟹（固定種子）。每隻 { id, region, position, heading, mode 'walk'|'rest',
 * left 這個動作還剩幾秒, kind 殼, size, seed 爬的亂數種子 }
 */
function distribute(region, round, map) {
  const random = seededRandom(region.index * REGION_SEED_STEP + round * ROUND_SEED_STEP + CRAB_SEED)
  const count =
    region.spot !== null ? crabCount(random) : Math.floor(random() * (SHORE_CRABS_MAX + 1))
  const fits = regionFits(region, map)
  return Array.from({ length: count }, (_, k) => {
    const position = placeCrab(region, fits, random)
    const shell = crabShell(random)
    return (
      position && {
        id: `${region.index}:${round}:${k}`,
        region: region.index,
        position,
        heading: randomHeading(random),
        mode: 'rest',
        left: between(0, CRAB_REST_SECONDS.max, random),
        ...shell,
        seed: Math.floor(random() * REGION_SEED_STEP * ROUND_SEED_STEP),
      }
    )
  }).filter(Boolean)
}

/**
 * 一隻寄居蟹過了 deltaSeconds 之後：停著的時間到就換方向開始走；走的時間到就停 1～3 秒；
 * 前面不在 fits（所在區域的沙灘）就不走過去、改成停下。random 是這隻的亂數
 */
export function stepCrab(crab, deltaSeconds, random, fits) {
  const left = crab.left - deltaSeconds
  if (crab.mode === 'rest') {
    if (left > 0) return { ...crab, left }
    return {
      ...crab,
      mode: 'walk',
      heading: randomHeading(random),
      left: between(CRAB_WALK_SECONDS.min, CRAB_WALK_SECONDS.max, random),
    }
  }
  const next = {
    x: crab.position.x + crab.heading.x * CRAB_SPEED * deltaSeconds,
    z: crab.position.z + crab.heading.z * CRAB_SPEED * deltaSeconds,
  }
  if (!fits(next) || left <= 0) {
    const position = fits(next) ? next : crab.position
    return {
      ...crab,
      position,
      mode: 'rest',
      left: between(CRAB_REST_SECONDS.min, CRAB_REST_SECONDS.max, random),
    }
  }
  return { ...crab, position: next, left }
}

/** 玩家在 player 時這一區的寄居蟹要不要顯示（同魚影：離中心 3 個格子半徑以內，海岸段再加上它的半徑） */
export function crabsVisible(player, region) {
  return distance(player, region.center) <= region.visibleRange
}

/** crabs 裡離 point 最近、且在 CRAB_GRAB_DISTANCE 以內的那一隻；沒有為 null */
function nearestWithinReach(crabs, point) {
  return crabs
    .filter((crab) => distance(crab.position, point) <= CRAB_GRAB_DISTANCE)
    .reduce(
      (best, crab) =>
        best === null || distance(crab.position, point) < distance(best.position, point)
          ? crab
          : best,
      null
    )
}

/** 每隻寄居蟹爬的亂數：第一次用到時依牠的種子建，換掉或抓走時丟掉 */
function crawlRandoms() {
  const randoms = new Map()
  return {
    of(crab) {
      if (!randoms.has(crab.id)) randoms.set(crab.id, seededRandom(crab.seed))
      return randoms.get(crab.id)
    },
    forget: (id) => randoms.delete(id),
  }
}

/**
 * 全島的寄居蟹：{ regions, crabsOf(第幾區), update(seconds, player) 到時間的區域重新分配（玩家看得到的那一區延後）、回傳換掉的區域編號,
 *   crawl(deltaSeconds, 第幾區) 那一區的寄居蟹爬一步, nearest(point) 玩家所在釣點格裡、旁邊（2 以內）最近的寄居蟹或 null,
 *   grab(id) 抓走那一隻（抓得到回傳 true） }。一開始所有區域一起分配一次（第 0 次）
 */
export function createCrabField(map) {
  const regions = crabRegions(map)
  const fits = regions.map((region) => regionFits(region, map))
  const rounds = regions.map(() => 0)
  const crabs = regions.map((region) => distribute(region, 0, map))
  const randoms = crawlRandoms()
  const spotCount = regions.filter((region) => region.spot !== null).length

  // 這一區到時間了就整區換掉（含還沒被抓的），回傳有沒有換；
  // 玩家看得到這一區（在顯示範圍內）時先不換，離開後才換成當下該輪（規格修訂 1）
  function redistribute(region, seconds, player) {
    const round = redistributionRound(region.index, regions.length, seconds)
    if (round === rounds[region.index]) return false
    if (player && crabsVisible(player, region)) return false
    crabs[region.index].forEach((crab) => randoms.forget(crab.id))
    rounds[region.index] = round
    crabs[region.index] = distribute(region, round, map)
    return true
  }

  return {
    regions,
    crabsOf: (index) => crabs[index],
    update: (seconds, player) =>
      regions
        .filter((region) => redistribute(region, seconds, player))
        .map((region) => region.index),
    crawl(deltaSeconds, index) {
      crabs[index] = crabs[index].map((crab) =>
        stepCrab(crab, deltaSeconds, randoms.of(crab), fits[index])
      )
    },
    // 只算玩家所在那一格的寄居蟹（人在格外不能抓格內的，AC 5、8）
    nearest(point) {
      const spot = fishingSpotAt(point, map)
      return spot === null ? null : nearestWithinReach(crabs[spot], point)
    },
    grab(id) {
      const index = crabs.slice(0, spotCount).findIndex((list) => list.some((c) => c.id === id))
      if (index === -1) return false
      crabs[index] = crabs[index].filter((crab) => crab.id !== id)
      randoms.forget(id)
      return true
    },
  }
}
