// 魚島 3D：整座島的資料（#200、#207、#212）——6 個部落各 3 格的位置、兩條公路、走路速度，
// 以及海岸線、沙灘、水田、船。繪圖、可走範圍、找路都讀這一份。不依賴 three.js。
// 山在 #223 改成實際地形，見 terrainData.js、terrainHeight.js。
// 座標是 three.js 的世界單位：x 越大越東、z 越大越南。
//
// 位置照蘭嶼的實際地圖（#207 規格修訂 1）：海岸線、公路、村落的位置取自 OpenStreetMap
// （© OpenStreetMap contributors，ODbL），以北緯 22.045、東經 121.55 為原點，1 公里＝22.5 單位，
// 換算、簡化後寫死在這裡；做法見 docs/design.md 8.8。#212 再整座放大（見 ISLAND_SCALE）。
import { fishingLandings } from './fishingSpots'
import { closestOnSegment } from './hexBounds'
import { PADDY_LAYOUTS, paddySize } from './paddyShape'

// 整座島的放大倍數（#212）：下面的座標是 #207 照實際地圖換算的數值，乘上這個倍數才是世界單位。
// 格子、公路的寬度、人物不跟著放大，所以倍數越大，部落周圍的空間越多。
export const ISLAND_SCALE = 1.5

// 走路速度（每秒走多遠）：#207 是 5，跟著島放大，走一樣的路花一樣的時間
const WALK_SPEED_BEFORE_SCALE = 5
export const WALK_SPEED = WALK_SPEED_BEFORE_SCALE * ISLAND_SCALE

const point = ([x, z]) => ({ x: x * ISLAND_SCALE, z: z * ISLAND_SCALE })

// 環島公路：實際路線簡化成折線，順時針一圈。部落的格子中心也是折線上的點——
// 部落都在海邊，格子中心從實際的村落位置往內陸挪到整個格子落在陸地上，公路跟著彎進來。
const RING_ROAD = [
  [-55.2, -81.9], // 朗島
  [-46.89, -84.78], // #233 朗島第 3 格邊上（原本）
  [-45.29, -78.78], // #233 朗島第 3 格邊上（挪後）
  [-36.6, -81.8], // #233 跟著朗島第 3 格挪
  [-29.8, -82.75], // #233 朗島第 3 格邊上（挪後）
  [-31.4, -88.75], // #233 朗島第 3 格邊上（原本）
  [1.2, -93.3],
  [22.7, -85.9],
  [31.3, -88.7],
  [38.4, -96.1],
  [41.6, -96.4],
  [45.7, -90.3],
  [39.1, -75.7],
  [39.7, -53.4],
  [41.4, -50.69], // #233 東清第 2 格邊上（原本）
  [41.07, -51.27], // #233 東清第 2 格邊上（挪後）
  [44.07, -46.48], // #233 跟著東清第 2 格挪
  [40.47, -43.58], // #233 跟著東清第 2 格挪
  [33.31, -39.35], // #233 東清第 2 格邊上（挪後）
  [33.64, -38.78], // #233 東清第 2 格邊上（原本）
  [28.6, -35.8], // 東清
  [28.35, -24.46], // #233 東清第 3 格邊上（原本）
  [22.15, -23.19], // #233 東清第 3 格邊上（挪後）
  [22.1, -21.13], // #233 跟著東清第 3 格挪
  [24.56, -7.72], // #233 東清第 3 格邊上（挪後）
  [30.76, -8.98], // #233 東清第 3 格邊上（原本）
  [32.7, 1.6], // 橫貫公路的東端接點
  [36.0, 19.3], // 野銀
  [51.5, 25.1],
  [72.4, 36.4],
  [107.1, 52.7],
  [115.0, 63.2],
  [114.3, 69.5],
  [103.4, 82.4],
  [98.2, 104.3],
  [85.2, 107.8],
  [80.2, 106.0],
  [71.6, 96.4],
  [66.4, 98.9],
  [57.8, 98.2],
  [49.8, 92.1],
  [22.7, 57.5], // 橫貫公路的西端接點
  [20.4, 54.6],
  [12.1, 43], // 紅頭
  [-18.3, 39.2], // 漁人
  [-39.9, 37.9],
  [-57.2, 15.9],
  [-66.8, 12.1],
  [-75.6, -2.6],
  [-81.5, -14.2], // 椰油
  [-92.96, -28.81], // #233 椰油第 2 格邊上（原本）
  [-90.62, -30.61], // #233 椰油第 2 格邊上（挪後）
  [-92.97, -33.6], // #233 跟著椰油第 2 格挪
  [-86.77, -50.23], // #233 椰油第 2 格邊上（挪後）
  [-89.1, -48.43], // #233 椰油第 2 格邊上（原本）
  [-89.0, -48.7],
  [-90.6, -58.3],
  [-95.9, -69.8],
  [-115.5, -88.3],
  [-112.8, -94.5],
  [-104.5, -98.7],
  [-95.4, -90.8],
  [-87.2, -87.3],
].map(point)

// 橫貫公路：兩端接在環島公路上，接點分別在紅頭第 2 格、野銀第 3 格裡（下山就進部落，#212），
// 中間走紅頭與野銀之間的山坳
const CROSS_ROAD = [
  [22.7, 57.5],
  [29.0, 46.0],
  [22.5, 30.5],
  [20.0, 12.0],
  [32.7, 1.6],
].map(point)

// 海岸線：實際的海岸線簡化成多邊形，再整圈往外推 4 單位，讓貼著海邊的公路與部落格子都在陸地上
const COAST = [
  [-100.5, -29.8],
  [-103.9, -23.6],
  [-97.4, -21.6],
  [-94.4, -14.6],
  [-94.3, -3.0],
  [-81.2, -0.0],
  // 這 3 點比實際的海岸線再往外推（#212）：公路靠海那一側要放得下機場
  [-76.0, 21.5],
  [-66.0, 24.4],
  [-58.0, 26.5],
  [-57.0, 30.9],
  [-35.0, 53.5],
  [-24.7, 55.7],
  [-11.8, 50.4],
  [-4.1, 50.8],
  [5.2, 53.9],
  [12.9, 61.9],
  [16.5, 60.0],
  [41.9, 92.5],
  [47.2, 106.2],
  [61.2, 108.1],
  [70.0, 104.3],
  [79.9, 113.7],
  [102.5, 108.7],
  [112.1, 79.6],
  [122.1, 69.1],
  [120.1, 64.0],
  [119.2, 53.6],
  [111.5, 47.0],
  [73.9, 30.2],
  [44.1, 9.2],
  [45.7, 6.3],
  [36.1, -12.9],
  [36.0, -23.7],
  [40.0, -29.3],
  [49.2, -29.4],
  [50.9, -38.1],
  [47.6, -54.6],
  [49.5, -57.9],
  [45.5, -74.7],
  [52.6, -90.7],
  [42.7, -110.5],
  [23.5, -93.6],
  [18.6, -100.4],
  [-1.0, -100.2],
  [-40.9, -94.3],
  [-47.6, -95.1],
  [-54.0, -97.8],
  [-85.7, -93.6],
  [-103.1, -106.8],
  [-116.5, -100.6],
  [-122.2, -88.1],
  [-100.4, -67.4],
  [-94.9, -52.6],
  [-99.2, -46.3],
  [-100.0, -31.8],
].map(point)

const HEX_RADIUS = 12
// 相鄰兩格（共用一條邊）的中心距離
const HEX_NEIGHBOR_DISTANCE = HEX_RADIUS * Math.sqrt(3)
const DEGREES_TO_RADIANS = Math.PI / 180

/**
 * 和 center 這一格貼著同一條邊的鄰格中心。degrees 是那條邊的垂直方向（0 是 +x、90 是 +z）；
 * slide 是沿著那條邊錯開多遠（0 是整條邊對齊；錯開後兩格仍貼著，只是共用的那一段變短）。
 * 用算的不手寫座標：手寫的四捨五入會讓兩格之間留下一條走不過去的細縫。
 */
const neighborHex = (center, degrees, slide = 0) => {
  const across = degrees * DEGREES_TO_RADIANS
  const along = across - Math.PI / 2
  return {
    x: center.x + HEX_NEIGHBOR_DISTANCE * Math.cos(across) + slide * Math.cos(along),
    z: center.z + HEX_NEIGHBOR_DISTANCE * Math.sin(across) + slide * Math.sin(along),
  }
}

/**
 * 一個部落：center 是主格的中心（環島公路上的點，[x, z] 是放大前的數值）；
 * others(center) 回傳另外幾格的中心（世界單位）。hexes 是全部格子的中心，主格排第一。
 */
const tribe = (code, [x, z], others) => {
  const scaled = point([x, z])
  const center = RING_ROAD.find((p) => p.x === scaled.x && p.z === scaled.z)
  return { code, center, hexes: [center, ...others(center)] }
}

// #233 港灣釣點：每個部落 2 個，和部落格子一樣大（半徑 HEX_RADIUS），中心在海岸線上。
// 位置是 chung 給的港灣經緯度照 docs/design.md 8.8 換算、移到最近的海岸線上（漁人、東清沿海岸微調；
// 規格修訂 1：紅頭 1、椰油 1 沿海岸挪，讓主格不用挪）。直接寫世界單位。
// name 是招牌與水邊橫條的名稱：每個部落第 1 個（chung 給的第一組座標）是 vanwa（規格修訂 4），
// 第 2 個是 chung 給的地名（規格修訂 5）
const VANWA = 'vanwa'
const fishingSpot = (tribe, [x, z], name) => ({ tribe, x, z, name })
const FISHING_SPOTS = [
  fishingSpot('iraraley', [-61.7, -141.5], VANWA),
  fishingSpot('iraraley', [53.1, -156.1], '雙獅岩'),
  fishingSpot('iranmeilek', [68.5, -44.0], VANWA),
  fishingSpot('iranmeilek', [54.1, -27.2], '東清灣'),
  fishingSpot('ivalino', [67.8, 10.9], VANWA),
  fishingSpot('ivalino', [181.6, 99.7], '象鼻岩'),
  fishingSpot('imowrod', [12.2, 85.4], VANWA),
  fishingSpot('imowrod', [108.3, 159.5], '龍門港'),
  fishingSpot('iratay', [-12.9, 75.8], VANWA),
  fishingSpot('iratay', [-33.8, 82.2], '機場外礁'),
  fishingSpot('yayo', [-143.6, -26.5], VANWA),
  fishingSpot('yayo', [-150.0, -47.7], '開元港'),
]

// #233 砂石小路：公路沒穿過的釣點格，從最近的公路接一段直路進去。spot 是第幾個釣點格，points 起點在公路中線上、
// 終點在那一格的陸地上（世界單位）
// 起點是公路上離那一格最近、整條路（含路寬）在海岸線內又不壓家屋、特色建築、水田的點；終點在格子裡離海岸線至少 1
const fishingPath = (spot, [fromX, fromZ], [toX, toZ]) => ({
  spot,
  points: [
    { x: fromX, z: fromZ },
    { x: toX, z: toZ },
  ],
  closed: false,
})
const FISHING_PATHS = [
  fishingPath(0, [-70.3, -127.2], [-66.7, -132.5]),
  fishingPath(1, [58.6, -144.2], [58.1, -147.1]),
  fishingPath(2, [50.5, -58.2], [59.5, -49.0]),
  fishingPath(3, [42.5, -36.7], [45.1, -32.2]),
  fishingPath(4, [51.0, 12.8], [56.8, 11.9]),
  fishingPath(6, [26.6, 76.4], [21.2, 80.4]),
  fishingPath(8, [-7.6, 61.3], [-7.9, 66.8]),
  fishingPath(9, [-27.4, 58.8], [-28.8, 73.2]),
  fishingPath(10, [-132.1, -33.8], [-134.6, -31.5]),
  fishingPath(11, [-138.3, -48.9], [-139.0, -48.7]),
]

/**
 * hexRadius 部落格子中心到頂點的距離；roadHalfWidth 公路中線到路邊的距離。
 * roads 的 points 是公路中線依序經過的點；closed 表示最後一點接回第一點。
 * fishingSpots 釣點格的中心（#233）；paths 接到釣點格的砂石小路（不封閉，寬度同公路）；coast 海岸線的頂點，
 * 海岸線外一律不能走。
 */
export const ISLAND_MAP = {
  hexRadius: HEX_RADIUS,
  roadHalfWidth: 2,
  tribes: [
    // 朗島：第 2 格貼著主格的西南邊，第 3 格在東邊的公路上
    tribe('iraraley', [-55.2, -81.9], (main) => [neighborHex(main, 150), { x: -56.2, z: -120.7 }]),
    // 東清：第 2 格沿相貼的邊錯開 1、第 3 格往內陸挪（#233，讓出東清的兩個釣點）
    tribe('iranmeilek', [28.6, -35.8], (main) => [
      neighborHex(main, -30, 1),
      { x: 32.6, z: -22.8 },
    ]),
    // 野銀：第 3 格在東南邊的環島公路旁（#201 規格修訂 1：原本在橫貫公路的接點上，三條公路交會、家屋排不下）
    tribe('ivalino', [36.0, 19.3], (main) => [neighborHex(main, 30, 1.5), { x: 90.9, z: 53.6 }]),
    // 紅頭
    tribe('imowrod', [12.1, 43.0], () => [
      { x: 39.7, z: 86.9 },
      { x: 56.7, z: 105.4 },
    ]),
    // 漁人
    tribe('iratay', [-18.3, 39.2], () => [
      { x: -52.5, z: 63.3 },
      { x: -71.4, z: 36.3 },
    ]),
    // 椰油
    tribe('yayo', [-81.5, -14.2], () => [
      { x: -133.4, z: -60.7 },
      { x: -109.5, z: 0.2 },
    ]),
  ],
  roads: [
    // 環島公路：朗島 → 東清 → 野銀 → 島的東南端 → 紅頭 → 漁人 → 椰油 → 回朗島
    { points: RING_ROAD, closed: true },
    // 橫貫公路：紅頭旁的接點 ↔ 野銀旁的接點
    { points: CROSS_ROAD, closed: false },
  ],
  fishingSpots: FISHING_SPOTS,
  paths: FISHING_PATHS,
  coast: COAST,
}

/** 一個部落所有格子的中心；只有一格的地圖（測試用的小地圖）可以只寫 center */
export const tribeHexes = (tribe) => tribe.hexes ?? [tribe.center]

/**
 * 顯示格（#226）：所有部落的所有格子裡，中心離 point 水平距離最近的那一格 { tribe 部落代碼, hex 第幾格（0 是主格） }。
 * 站在格子裡就是那一格；走在兩格之間，過了中間點就換成另一格。距離相同時取順序在前的（部落、再格子）
 */
export function nearestHex(map, point) {
  const gap = (center) => Math.hypot(center.x - point.x, center.z - point.z)
  const { tribe, hex } = map.tribes
    .flatMap((tribe) =>
      tribeHexes(tribe).map((center, hex) => ({ tribe: tribe.code, hex, center }))
    )
    .reduce((best, candidate) => (gap(candidate.center) < gap(best.center) ? candidate : best))
  return { tribe, hex }
}

/** 地圖上所有公路（含砂石小路，#233）的每一段：[{ from, to }] */
export function roadSegments(map) {
  return [...map.roads, ...(map.paths ?? [])].flatMap(({ points, closed }) => {
    const ends = closed ? [...points, points[0]] : points
    return ends.slice(1).map((to, i) => ({ from: ends[i], to }))
  })
}

/** 公路上離 point 最近的點 */
function nearestOnRoads(map, point) {
  const gap = (other) => Math.hypot(other.x - point.x, other.z - point.z)
  return roadSegments(map)
    .map(({ from, to }) => closestOnSegment(point, from, to))
    .reduce((best, candidate) => (gap(candidate) < gap(best) ? candidate : best))
}

/**
 * 找路用的「路線點」：每個格子的中心、公路（含砂石小路）的折點，以及每個格子中心在公路上最近的那一點
 * （格子不在折點上時，從格子中心要先走到這一點才上得了公路），再加上每個釣點格的水邊落點（#233）。
 * 同一個位置只算一次。
 */
export function routePoints(map) {
  const centers = map.tribes.flatMap(tribeHexes)
  const landings = map.coast && map.fishingSpots ? fishingLandings(map) : []
  const all = [
    ...centers,
    ...landings,
    ...[...map.roads, ...(map.paths ?? [])].flatMap((road) => road.points),
    ...(map.roads.length > 0 ? centers.map((center) => nearestOnRoads(map, center)) : []),
  ]
  return all.filter(
    (point, i) => all.findIndex((other) => other.x === point.x && other.z === point.z) === i
  )
}

// ── 裝飾（走不進去）：海岸線、沙灘、山、水田、船 ──

// 沙灘：海岸線往內這麼寬是灰白色
const BEACH_WIDTH = 5

/**
 * 把多邊形 polygon 的每個頂點往內縮：縮完的每條邊離原本的邊都是 width。
 * 頂點順時針或逆時針排都可以；回傳同樣數量、同樣順序的頂點。
 */
export function insetOutline(polygon, width) {
  const at = (i) => polygon[(i + polygon.length) % polygon.length]
  const doubleArea = polygon.reduce((sum, a, i) => sum + a.x * at(i + 1).z - at(i + 1).x * a.z, 0)
  const turn = Math.sign(doubleArea)
  // 邊 from → to 朝多邊形裡面的法線
  const inward = (from, to) => {
    const length = Math.hypot(to.x - from.x, to.z - from.z)
    return { x: (-(to.z - from.z) / length) * turn, z: ((to.x - from.x) / length) * turn }
  }
  return polygon.map((vertex, i) => {
    const before = inward(at(i - 1), vertex)
    const after = inward(vertex, at(i + 1))
    // 沿兩條邊法線的角平分線走，走到離兩條邊都是 width
    const scale = width / (1 + before.x * after.x + before.z * after.z)
    return {
      x: vertex.x + (before.x + after.x) * scale,
      z: vertex.z + (before.z + after.z) * scale,
    }
  })
}

// 水田（芋頭田）：好幾小塊拼成一片，拼法決定大小（#211 規格修訂 1）；位置直接寫世界單位
// （#212：#207 的位置放大後挪過；#211：拼成一片變大後再挪過、朝向調過）
const paddy = ([x, z, degrees], layout) => ({
  x,
  z,
  layout: PADDY_LAYOUTS[layout],
  ...paddySize(PADDY_LAYOUTS[layout]),
  heading: degrees * DEGREES_TO_RADIANS,
})

/**
 * coast 海岸線（多邊形的頂點）；beachWidth 沙灘的寬度；inland 沙灘以內的陸地（海岸線往內縮）；
 * paddies 水田（佔地：位置、拼法、寬、深、朝向）；
 * boats 海上的船（位置與船頭朝向的角度）。
 */
export const ISLAND_DECOR = {
  coast: COAST,
  beachWidth: BEACH_WIDTH,
  inland: insetOutline(COAST, BEACH_WIDTH),
  paddies: [
    // 都在溪旁、環島公路靠山的那一側：佔地離溪的中線 1.8～4（溪不會被切斷）、一條溪最多 2 塊
    // （#223 規格修訂 2；位置由搜尋腳本照規則找：每條溪挑離公路最近、海拔 260 公尺以下、
    // 離橫貫公路的路邊超過 24（不壓平山坳兩側的坡）的，正面朝向溪）
    paddy([112.8, 69.0, -90], '3x3'), // 日托那溪
    paddy([-85.6, 12.8, 66], '3x3'), // 椰油南溪
    paddy([-72.6, 22.4, -90], '1x3'), // 椰油南溪
    paddy([50.0, -82.2, -72], '3x3'), // 東清北溪
    paddy([37.6, -68.7, 104], '1x3'), // 東清北溪
    paddy([-18.9, -125.5, -90], '3x3'), // 朗島東溪
    paddy([-34.1, -126.7, 113], '2x2'), // 朗島東溪
    paddy([148.0, 119.6, 176], '2x3'), // 龍門溪
    paddy([161.1, 105.6, -51], '1x3'), // 龍門溪
    paddy([-3.0, 51.0, 90], '2x3'), // 漁人溪
    paddy([-99.1, -15.1, -153], '2x3'), // 椰油溪
    paddy([-107.4, -29.8, 79], '2x2'), // 椰油溪
    paddy([24.5, -59.5, -11], '2x2'), // 東清溪
    paddy([24.9, -42.1, 135], '1x3'), // 東清溪
  ],
  boats: [
    { ...point([-103, 2]), heading: Math.PI / 5 },
    { ...point([131, 74]), heading: -Math.PI / 3 },
    { ...point([-45, -104]), heading: Math.PI },
  ],
}
