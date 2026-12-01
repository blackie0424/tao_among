<template>
  <!-- 魚島 3D（#241 AC 11、12、15）：拉線面板，放在水邊橫條的位置。
       力道條左黃「太鬆」、中綠「剛好」、右紅「太緊」，黑線是現在的力道；下面是釣起進度與「按住收線」。
       力道的規則在 island3d/reelLine.js；這裡只管時間、按住與放開、顯示。
       有結果時發出 end（caught 釣到、snapped 線斷、slipped 脫鉤）；力道換區間時發出 zone-change（報讀念的字） -->
  <div
    data-testid="reel-panel"
    role="group"
    aria-labelledby="island-reel-title"
    class="pointer-events-auto flex w-full max-w-xl flex-col gap-2 rounded-island bg-white px-4 py-2.5 shadow-lg"
  >
    <p id="island-reel-title" class="text-elder-body font-extrabold">{{ TITLE }}</p>
    <!-- 區間改變時由上層報讀，力道條本身不念 -->
    <div
      data-testid="reel-tension"
      aria-hidden="true"
      class="relative flex h-9 w-full overflow-hidden rounded-island text-elder-aux font-bold"
    >
      <span
        v-for="zone in ZONES"
        :key="zone.key"
        class="flex items-center justify-center"
        :class="zone.color"
        :style="{ width: `${zone.width}%` }"
      >
        {{ zone.label }}
      </span>
      <span
        data-testid="reel-line"
        class="absolute inset-y-0 -ml-0.5 w-1 bg-black"
        :style="{ left: `${reel.tension}%` }"
      />
    </div>
    <div
      data-testid="reel-progress"
      role="progressbar"
      aria-label="釣起進度"
      aria-valuemin="0"
      aria-valuemax="100"
      :aria-valuenow="progressPercent"
      class="h-3 w-full overflow-hidden rounded-island bg-island-line"
    >
      <span class="block h-full bg-island-accent" :style="{ width: `${progressPercent}%` }" />
    </div>
    <!-- 按住收線：指標抓住（手指滑出按鈕仍算按住）；空白鍵或 Enter 按住、放開那個鍵算放開（AC 12 按住中斷） -->
    <button
      ref="reelButton"
      type="button"
      data-testid="reel-button"
      class="flex min-h-touch-primary touch-none select-none items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold"
      @pointerdown="onPointerDown"
      @pointerup="letGo"
      @pointercancel="letGo"
      @lostpointercapture="letGo"
      @keydown="onKeyDown"
      @keyup="onKeyUp"
      @blur="letGo"
      @contextmenu.prevent
    >
      {{ REEL_LABEL }}
    </button>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { TENSION_ZONES, createReel, stepReel } from '@/island3d/reelLine'

const emit = defineEmits(['end', 'zone-change'])

const TITLE = '拉線：讓黑線停在綠色'
const REEL_LABEL = '按住收線'
const ZONE_LABELS = { slack: '太鬆', good: '剛好', tight: '太緊' }
const FULL = 100
const ZONES = [
  { key: 'slack', color: 'bg-yellow-300', width: TENSION_ZONES.slack },
  { key: 'good', color: 'bg-green-400', width: TENSION_ZONES.tight - TENSION_ZONES.slack },
  { key: 'tight', color: 'bg-red-400', width: FULL - TENSION_ZONES.tight },
].map((zone) => ({ ...zone, label: ZONE_LABELS[zone.key] }))
// 按住用的鍵（按住不放的連發不重算）
const HOLD_KEYS = [' ', 'Enter']
const MS_PER_SECOND = 1000

const reel = ref(createReel())
const progressPercent = computed(() => Math.round(reel.value.progress * FULL))
const holding = ref(false)
// 正在按住的鍵（鍵盤按住時只認同一個鍵的放開）
let heldKey = null
const reelButton = ref(null)

function onPointerDown(event) {
  event.target.setPointerCapture?.(event.pointerId)
  holding.value = true
}

function letGo() {
  holding.value = false
  heldKey = null
}

function onKeyDown(event) {
  if (!HOLD_KEYS.includes(event.key)) return
  // 擋掉捲動網頁與按鈕的 click
  event.preventDefault()
  if (event.repeat || heldKey !== null) return
  heldKey = event.key
  holding.value = true
}

function onKeyUp(event) {
  if (event.key !== heldKey) return
  event.preventDefault()
  letGo()
}

// ── 每一張畫面走一幀（requestAnimationFrame 的時間），有結果就停 ──
let frame = null
let lastTime = null

function tick(time) {
  if (lastTime !== null) {
    const before = reel.value.zone
    reel.value = stepReel(reel.value, {
      deltaSeconds: (time - lastTime) / MS_PER_SECOND,
      holding: holding.value,
    })
    if (reel.value.zone !== before) emit('zone-change', ZONE_LABELS[reel.value.zone])
  }
  lastTime = time
  if (reel.value.result !== null) {
    frame = null
    emit('end', reel.value.result)
    return
  }
  frame = requestAnimationFrame(tick)
}

onMounted(() => {
  reelButton.value.focus()
  window.addEventListener('blur', letGo)
  frame = requestAnimationFrame(tick)
})
onBeforeUnmount(() => {
  window.removeEventListener('blur', letGo)
  if (frame !== null) cancelAnimationFrame(frame)
})
</script>
