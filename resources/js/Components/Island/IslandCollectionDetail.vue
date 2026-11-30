<template>
  <!-- #254 圖鑑裡一條魚的細節：「← 回圖鑑」、照片（上面不疊東西）、第 N 條與寫／改按鈕、三題、部落章；
       面板最下面固定換魚列，照片上左右滑也能換魚。發出 back、edit（魚編號）、prev、next -->
  <div data-testid="collection-detail" class="flex min-h-0 flex-1 flex-col">
    <div
      ref="scroller"
      data-testid="collection-detail-scroll"
      class="min-h-0 flex-1 overflow-y-auto p-4"
    >
      <button
        ref="backButton"
        type="button"
        data-testid="detail-back"
        :class="secondaryButton"
        @click="emit('back')"
      >
        <span aria-hidden="true">← </span>回圖鑑
      </button>

      <!-- 4:3 設在外框（照片壞掉也維持底色），照片整張放進框裡；只放行上下捲動，橫滑由這裡接 -->
      <div
        data-testid="detail-photo"
        class="mt-3 aspect-[4/3] touch-pan-y select-none overflow-hidden rounded-island bg-island-line"
        @pointerdown="startSwipe"
        @pointerup="endSwipe"
        @pointercancel="cancelSwipe"
      >
        <img
          v-if="brokenImage !== entry.fish.image_url"
          :src="entry.fish.image_url"
          :alt="`第 ${entry.number} 條`"
          draggable="false"
          class="h-full w-full object-contain"
          @error="brokenImage = entry.fish.image_url"
        />
      </div>

      <div class="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p data-testid="detail-number" class="text-elder-title font-extrabold text-island-accent">
          第 {{ entry.number }} 條
        </p>
        <button
          type="button"
          data-testid="collection-edit"
          :aria-label="entry.written ? '改我的說法' : undefined"
          :class="entry.written ? [secondaryButton, 'min-w-touch-primary !px-0'] : primaryButton"
          @click="emit('edit', entry.fish_id)"
        >
          <!-- 規格修訂 3：寫好的只放鉛筆（表示編輯），名稱「改我的說法」 -->
          <span aria-hidden="true">✏️</span
          ><template v-if="!entry.written">{{ ' 寫我的說法' }}</template>
        </button>
      </div>

      <!-- 一題一行；長文字（叫法上限 60 字、沒有空格的字）在框內換行，不切掉 -->
      <dl class="mt-3 space-y-2 rounded-island bg-white p-3 text-elder-body">
        <div v-for="(label, key) in LABELS" :key="key" data-testid="detail-row" class="flex gap-3">
          <dt class="flex-none text-island-muted">{{ label }}</dt>
          <dd v-if="entry.written" class="min-w-0 flex-1 break-words font-bold">
            {{ entry.my[key] || NOT_RECORDED }}
          </dd>
          <dd v-else class="min-w-0 flex-1 break-words font-bold text-island-muted">
            {{ NOT_WRITTEN }}
          </dd>
        </div>
      </dl>

      <!-- 部落章只預留位置，全部是空的（蓋章在 #255） -->
      <section data-testid="tribe-stamps" class="mt-4">
        <h3 class="text-elder-body font-extrabold">部落章</h3>
        <ul class="mt-2 grid grid-cols-3 gap-3 min-[801px]:grid-cols-6">
          <li
            v-for="tribe in TRIBE_STAMP_ORDER"
            :key="tribe"
            data-testid="tribe-stamp"
            class="flex flex-col items-center gap-1"
          >
            <span
              data-testid="tribe-stamp-circle"
              aria-hidden="true"
              class="block h-14 w-14 rounded-full border-2 border-dashed border-island-muted"
            />
            <span class="text-elder-aux">{{ islandTribeChinese(tribe) }}</span>
          </li>
        </ul>
      </section>
    </div>

    <!-- 換魚列在捲動區外、面板最下面：一直看得到，也不蓋住部落章 -->
    <nav
      aria-label="換魚"
      class="flex flex-none items-center justify-between gap-2 border-t-2 border-island-line px-4 py-3"
    >
      <button
        ref="prevButton"
        type="button"
        data-testid="detail-prev"
        :disabled="!hasPrev"
        :class="[secondaryButton, 'disabled:opacity-40']"
        @click="stepByButton('prev')"
      >
        <span aria-hidden="true">‹ </span>上一條
      </button>
      <p data-testid="detail-position" class="text-elder-body font-bold">
        {{ position }} / {{ total }}
      </p>
      <button
        ref="nextButton"
        type="button"
        data-testid="detail-next"
        :disabled="!hasNext"
        :class="[secondaryButton, 'disabled:opacity-40']"
        @click="stepByButton('next')"
      >
        下一條<span aria-hidden="true"> ›</span>
      </button>
    </nav>
  </div>
</template>

<script>
export const secondaryButton =
  'flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold'
const primaryButton =
  'flex min-h-touch-primary items-center justify-center rounded-island bg-island-accent px-4 text-elder-body font-bold text-white'
export const LABELS = { name: '叫法', food_category: '分類', processing_method: '處理' }
</script>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { NOT_RECORDED } from '@/island3d/fishTalk'
import { TRIBE_STAMP_ORDER, islandTribeChinese } from '@/constants/island'

const props = defineProps({
  // 圖鑑的一條：{ fish_id, number, my, fish, written }
  entry: { type: Object, required: true },
  // 列出來的第幾張（從 1 算）、共幾張
  position: { type: Number, required: true },
  total: { type: Number, required: true },
})
const emit = defineEmits(['back', 'edit', 'prev', 'next'])

// #247 還沒寫的三題都寫這句
const NOT_WRITTEN = '還沒寫'
// 水平至少滑這麼多才換魚
const SWIPE_MIN_PX = 50

const scroller = ref(null)
const backButton = ref(null)
const prevButton = ref(null)
const nextButton = ref(null)
// 照片打不開的網址：只留外框底色，不顯示破圖（#254 規格修訂 1）
const brokenImage = ref(null)
const hasPrev = computed(() => props.position > 1)
const hasNext = computed(() => props.position < props.total)

function step(direction) {
  if (direction === 'prev' ? hasPrev.value : hasNext.value) emit(direction)
}

// 按了之後那顆變成不能按：焦點移到另一顆，免得掉到 body 後 Esc 沒作用
async function stepByButton(direction) {
  step(direction)
  await nextTick()
  const [pressed, other] =
    direction === 'prev' ? [prevButton, nextButton] : [nextButton, prevButton]
  if (pressed.value?.disabled) other.value?.focus()
}

// 照片上的左右滑：仿 island3d/scene.js 的 bindPointer（按下時 capture、cancel 當成沒滑）
let swipeStart = null
function startSwipe(event) {
  swipeStart = { id: event.pointerId, x: event.clientX, y: event.clientY }
  event.currentTarget.setPointerCapture?.(event.pointerId) // 拖出照片也收得到放開
}
function endSwipe(event) {
  const start = swipeStart
  swipeStart = null
  if (!start || start.id !== event.pointerId) return
  const dx = event.clientX - start.x
  const dy = event.clientY - start.y
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) <= Math.abs(dy)) return
  step(dx < 0 ? 'next' : 'prev')
}
function cancelSwipe() {
  swipeStart = null
}

// 換魚後從頂端開始看（資料更新、同一條魚時不動）
watch(
  () => props.entry.fish_id,
  () => {
    if (scroller.value) scroller.value.scrollTop = 0
  }
)

onMounted(() => backButton.value?.focus())
</script>
