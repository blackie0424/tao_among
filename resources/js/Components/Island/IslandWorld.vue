<template>
  <!-- 魚島 3D（#199、#200）：畫面由 island3d/scene.js 畫在 stage 裡；這個元件只管載入、標示與說明文字。
       tribe 是目前所在部落：一開始決定角色站在哪，之後由上層依 tribe-change 更新；
       角色走進或離開家屋某一件的範圍時發出 spot-change、點到那一件的家人時發出 member-tap（#201） -->
  <div class="relative h-full overflow-hidden bg-island-sea">
    <p
      v-if="unsupported"
      data-testid="world-unsupported"
      role="alert"
      class="flex h-full items-center justify-center px-4 text-center text-elder-body font-bold"
    >
      這台裝置無法顯示魚島
    </p>
    <template v-else>
      <div
        ref="stage"
        data-testid="world-stage"
        class="h-full w-full touch-none"
        role="img"
        :aria-label="`${islandTribeLabel(tribe)} 的 3D 畫面`"
      />
      <!-- #238 AC 2：第一行族語、第二行中文；沒有中文對照時只有族語一行 -->
      <div
        class="pointer-events-none absolute left-3 top-3 rounded-island bg-white px-3 py-1.5 shadow"
      >
        <p data-testid="world-tribe" class="text-elder-body font-extrabold">{{ tribe }}</p>
        <p
          v-if="tribeChinese"
          data-testid="world-tribe-chinese"
          class="text-elder-aux text-island-muted"
        >
          {{ tribeChinese }}
        </p>
      </div>
      <p
        v-if="debug && stats"
        data-testid="world-debug"
        class="pointer-events-none absolute bottom-3 right-3 rounded-island bg-white px-3 py-1.5 text-elder-aux"
      >
        畫質：{{ QUALITY_NAMES[stats.level] }}　每秒 {{ stats.framesPerSecond }} 張
      </p>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { islandTribeChinese, islandTribeLabel } from '@/constants/island'

const props = defineProps({
  tribe: { type: String, required: true },
  // 後端給的地點清單（部落 → 12 個地點）：四件上方招牌的名稱用它（#201）
  spots: { type: Object, required: true },
  // #241 點到旁邊那隻寄居蟹時算不算抓（沒有餌時才算；不算就照點地面走過去）
  crabTappable: { type: Boolean, default: false },
})
const tribeChinese = computed(() => islandTribeChinese(props.tribe))
// tribe-change：角色走進另一個部落的格子，帶那個部落的代碼（左上角第一行族語、第二行中文，#238）；
// spot-change：角色走進某一件的範圍帶 { tribe, hex, slot }，離開帶 null；
// member-tap：點到目前範圍那一件的家人（規格修訂 2）；
// beach-change：角色走到釣點的水邊帶那個釣點的 { tribe, name }，離開帶 null（#233，取代 #232 的海邊）；
// cast-bite：浮標沉下、有魚來咬（規格修訂 3）；cast-cancel：甩竿中被取消（離開水邊、切到背景）（#233）；
// cast-no-bite：沒有魚來咬；cast-late：沒在 1.5 秒內拉竿、魚跑掉（#241）；
// fishing-spot-change：走進釣點格帶第幾格、離開帶 null；uncle-change：走到叔叔旁邊帶第幾格、離開帶 null；
// uncle-tap：在叔叔旁邊點到叔叔（#243）；
// crab-change：走到釣點格寄居蟹旁邊帶 true、離開帶 false；crab-tap：點到旁邊那隻寄居蟹（crabTappable 時）（#241）
const emit = defineEmits([
  'tribe-change',
  'spot-change',
  'member-tap',
  'beach-change',
  'cast-bite',
  'cast-no-bite',
  'cast-late',
  'cast-cancel',
  'fishing-spot-change',
  'uncle-change',
  'uncle-tap',
  'crab-change',
  'crab-tap',
])

const QUALITY_NAMES = { high: '高', medium: '中', low: '低' }

const stage = ref(null)
const unsupported = ref(false)
const stats = ref(null)
// 網址帶 ?debug=1 時顯示畫質級別與每秒張數，給實機測試記錄用
const debug = new URLSearchParams(window.location.search).get('debug') === '1'

let world = null
let unmounted = false

const prefersReducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

onMounted(async () => {
  try {
    // three.js 與 3D 程式只在這裡才下載，其他頁面不受影響
    const { createIslandScene } = await import('@/island3d/scene')
    if (unmounted) {
      return
    }
    world = createIslandScene(stage.value, {
      startTribe: props.tribe,
      reducedMotion: prefersReducedMotion(),
      onTribeChange: (tribe) => emit('tribe-change', tribe),
      onSpotChange: (spot) => emit('spot-change', spot),
      onMemberTap: () => emit('member-tap'),
      onBeachChange: (beach) => emit('beach-change', beach),
      onCastBite: () => emit('cast-bite'),
      onCastNoBite: () => emit('cast-no-bite'),
      onCastLate: () => emit('cast-late'),
      onCastCancel: () => emit('cast-cancel'),
      onFishingSpotChange: (index) => emit('fishing-spot-change', index),
      onUncleChange: (index) => emit('uncle-change', index),
      onUncleTap: () => emit('uncle-tap'),
      onCrabChange: (near) => emit('crab-change', near),
      crabTappable: () => props.crabTappable,
      onCrabTap: () => emit('crab-tap'),
      spots: props.spots,
      onStats: (next) => (stats.value = next),
    })
  } catch (error) {
    // 3D 程式下載失敗或瀏覽器無法建立 3D 畫面：改顯示說明文字
    console.warn('魚島 3D 無法顯示', error)
    unsupported.value = true
  }
})

// 在水邊時開始甩竿（#233）；3D 畫面還沒好或無法顯示時不做事
function cast() {
  world?.cast()
}
// #241 拉竿：上鉤進入拉線回傳 true（太早、太慢、3D 畫面還沒好都是 false）
function hook() {
  return world?.hook() ?? false
}
// #241 拉線結束（釣到或失敗）收線
function endCast() {
  world?.endCast()
}
// 讓第 index 格的叔叔頭上顯示短話（null 是都不顯示）（#243）
function showUncleLine(index) {
  world?.showUncleLine(index)
}
// 抓走旁邊那隻寄居蟹（#241）；抓得到回傳 true（3D 畫面還沒好、旁邊沒有、剛好重新分配不見了都是 false）
function grabCrab() {
  return world?.grabCrab() ?? false
}
defineExpose({ cast, hook, endCast, showUncleLine, grabCrab })

onBeforeUnmount(() => {
  unmounted = true
  world?.dispose()
})
</script>
