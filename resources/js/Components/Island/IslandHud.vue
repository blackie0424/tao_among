<template>
  <!-- #238 疊在 3D 畫面上的圖示（設計稿 A 版）：右上網袋（N1）與圖鑑（B3）、左下「？」、右下地圖來源小字。
       對話出現時（prompting）「？」隱藏、來源小字改由上層放在對話上方。
       點網袋發出 open-net、點圖鑑發出 open-collection、點「？」發出 open-help；說明視窗的「關閉」或 Esc 發出 close-help。
       #296 網袋左邊是聲音開關（設計稿 A 版）：關＝白底喇叭加斜線、開＝重點色底喇叭有聲波，點了發出 toggle-sound。
       全畫面視窗（記錄、網袋、圖鑑、說明）開著時開關被遮住：Tab 走不到、按了不切換。
       AC 5：角標數字改變時跳一下（網袋同時晃一下）；flight 換新的一次時，照片從 flight.from 飛向網袋圖示，到達（或不能飛）時發出 flight-end -->
  <div class="pointer-events-none absolute inset-0">
    <div class="pointer-events-auto absolute right-3 top-3 flex gap-3">
      <button
        type="button"
        data-testid="sound-toggle"
        data-island-sound
        :aria-label="soundOn ? '聲音，開' : '聲音，關'"
        :aria-pressed="soundOn ? 'true' : 'false'"
        :inert="soundCovered || null"
        :tabindex="soundCovered ? -1 : null"
        :class="[iconShape, soundOn ? 'bg-island-accent text-white' : 'bg-white text-island-muted']"
        @click="soundCovered || emit('toggle-sound')"
      >
        <svg viewBox="0 0 48 48" aria-hidden="true" class="h-10 w-10" fill="none">
          <path d="M10 19 H17 L26 11 V37 L17 29 H10 Z" fill="currentColor" />
          <template v-if="soundOn">
            <path
              d="M31 18 Q35 24 31 30"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
            />
            <path
              d="M35 13 Q42 24 35 35"
              stroke="currentColor"
              stroke-width="3"
              stroke-linecap="round"
            />
          </template>
          <path
            v-else
            d="M31 17 L41 31 M41 17 L31 31"
            stroke="currentColor"
            stroke-width="3"
            stroke-linecap="round"
          />
        </svg>
      </button>
      <button
        type="button"
        ref="netButton"
        data-testid="open-net"
        :aria-label="netCount === null ? '網袋，讀不到' : `網袋，${netCount} 格`"
        :class="[iconButton, { 'island-wobble': netBump.on }]"
        :data-wobbling="netBump.on || null"
        @click="emit('open-net')"
        @animationend.self="netBump.on = false"
      >
        <IslandNetIcon :count="netCount" :capacity="netCapacity" class="h-10 w-10" />
        <span
          v-if="netCount !== null"
          :key="`net-${netBump.times}`"
          data-testid="net-badge"
          :class="[badge, 'bg-island-accent', { 'island-bump': netBump.on }]"
          :data-bumping="netBump.on || null"
        >
          {{ netCount }}/{{ netCapacity }}
        </span>
      </button>
      <button
        type="button"
        data-testid="open-collection"
        :aria-label="`圖鑑，已收集 ${collectionCount} 條`"
        :class="iconButton"
        @click="emit('open-collection')"
      >
        <!-- 設計稿 B3：一疊魚卡 -->
        <svg viewBox="0 0 48 48" aria-hidden="true" class="h-10 w-10">
          <rect
            x="13"
            y="6"
            width="24"
            height="32"
            rx="3"
            fill="#cfe3ea"
            stroke="#12394a"
            stroke-width="1.6"
            transform="rotate(-12 25 22)"
          />
          <rect
            x="12"
            y="9"
            width="24"
            height="32"
            rx="3"
            fill="#fff"
            stroke="#12394a"
            stroke-width="2.2"
          />
          <rect x="15" y="12" width="18" height="13" rx="2" fill="#bfe6f2" />
          <path d="M17 18.5 Q22 14 27 18.5 Q22 23 17 18.5 Z M27 18.5 l3-3 v6 Z" fill="#2f6fd0" />
          <path d="M16 31 H32" stroke="#4a6b78" stroke-width="2" />
        </svg>
        <span
          :key="`book-${bookBump.times}`"
          data-testid="collection-badge"
          :class="[badge, 'bg-island-ink', { 'island-bump': bookBump.on }]"
          :data-bumping="bookBump.on || null"
          @animationend="bookBump.on = false"
        >
          {{ collectionCount }}
        </span>
      </button>
    </div>

    <button
      v-if="!prompting"
      type="button"
      data-testid="open-help"
      aria-label="說明"
      class="pointer-events-auto absolute bottom-3 left-3 flex h-12 w-12 items-center justify-center rounded-full bg-white text-elder-title font-extrabold shadow"
      @click="emit('open-help')"
    >
      ?
    </button>
    <p
      v-if="!prompting"
      data-testid="osm-credit"
      class="absolute bottom-1 right-2 rounded bg-white/70 px-1 text-xs text-island-ink"
    >
      {{ OSM_CREDIT }}
    </p>
  </div>

  <img
    v-if="flyer"
    :key="flyer.key"
    data-testid="net-flyer"
    :src="flyer.src"
    alt=""
    width="96"
    height="72"
    class="island-fly pointer-events-none fixed z-20 aspect-[4/3] w-24 rounded-island border-2 border-white object-cover shadow-lg"
    :style="flyer.style"
    @animationend="endFlight"
  />

  <div
    v-if="helpOpen"
    data-testid="help-dialog"
    role="dialog"
    aria-modal="true"
    aria-labelledby="island-help-title"
    class="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-3 min-[801px]:items-center"
    @keydown.esc="onHelpEscape"
    @keydown="trapTab"
  >
    <div class="max-h-full w-full max-w-xl overflow-y-auto rounded-island bg-island-sea p-4">
      <div class="flex items-center justify-between gap-3">
        <h2 id="island-help-title" class="text-elder-title font-extrabold">怎麼玩</h2>
        <button
          ref="helpClose"
          type="button"
          class="flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold"
          @click="emit('close-help')"
        >
          關閉
        </button>
      </div>
      <p class="mt-3 text-elder-body">
        用方向鍵走路，或點地面走過去；拖曳畫面轉鏡頭，滾輪或雙指拉遠拉近
      </p>
      <p data-testid="usage-notice" class="mt-3 text-elder-aux">{{ ISLAND_USAGE_NOTICE }}</p>
      <!-- 海岸線、公路、溪流取自 OpenStreetMap（#207）、山的地形取自 Terrain Tiles（#223），授權要求標示來源 -->
      <p data-testid="map-credit" class="mt-3 text-elder-aux text-island-muted">
        地圖資料 © OpenStreetMap contributors；地形資料：U.S. Geological
        Survey（SRTM、GMTED2010）、NOAA（ETOPO1）
      </p>
      <!-- #290 只有魚島訪客帳號看得到：登出目前的訪客，回建角色頁建新角色（舊角色與資料都留著，但訪客取不回來）。
           確認區開著時 Esc 只收起確認區，不關說明視窗 -->
      <div v-if="isGuest" data-testid="leave-area" class="mt-4 border-t-2 border-island-line pt-3">
        <button
          ref="leaveOpen"
          type="button"
          data-testid="leave-open"
          class="flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold"
          @click="askLeave"
        >
          換個角色重來
        </button>
        <div v-if="leaveStep !== 'idle'" data-testid="leave-confirm" class="mt-3 space-y-3">
          <p
            v-if="leaveStep === 'confirm' || leaveStep === 'sending'"
            role="alert"
            class="text-elder-body font-bold"
          >
            {{ LEAVE_CONFIRM_TEXT }}
          </p>
          <p
            v-else-if="leaveStep === 'failed'"
            role="alert"
            class="text-elder-body font-bold text-red-700"
          >
            {{ LEAVE_FAILED_TEXT }}
          </p>
          <p v-else role="alert" class="text-elder-body font-bold text-red-700">
            {{ LEAVE_UNKNOWN_TEXT }}
          </p>
          <div class="flex gap-3">
            <button
              v-if="leaveStep === 'unknown'"
              ref="leaveRecheck"
              type="button"
              data-testid="leave-recheck"
              class="flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold"
              @click="recheckLeave"
            >
              重新確認
            </button>
            <template v-else>
              <button
                ref="leaveSubmit"
                type="button"
                data-testid="leave-submit"
                :disabled="leaveStep === 'sending'"
                class="flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold disabled:opacity-50"
                @click="confirmLeave"
              >
                確定換
              </button>
              <button
                ref="leaveCancel"
                type="button"
                data-testid="leave-cancel"
                :disabled="leaveStep === 'sending'"
                class="flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold disabled:opacity-50"
                @click="cancelLeave"
              >
                先不要
              </button>
            </template>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { router } from '@inertiajs/vue3'
import { nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { rememberFocus, trapTab } from '@/composables/useDialogFocus'
import IslandNetIcon from '@/Components/Island/IslandNetIcon.vue'
import {
  ISLAND_USAGE_NOTICE,
  LEAVE_CONFIRM_TEXT,
  LEAVE_FAILED_TEXT,
  LEAVE_UNKNOWN_TEXT,
  LEAVE_URL,
  OSM_CREDIT,
} from '@/constants/island'

const props = defineProps({
  // 網袋格數；null＝讀不到網袋（不畫魚、不寫數字）
  netCount: { type: Number, default: null },
  netCapacity: { type: Number, required: true },
  collectionCount: { type: Number, required: true },
  // 有提示橫條或對話框（IslandSpotPrompt 的 active）
  prompting: { type: Boolean, required: true },
  helpOpen: { type: Boolean, required: true },
  // 帶回去確定放進的那一次：{ key, src（魚的照片）, from（起點 { x, y }，畫面座標）}；沒有時為 null
  flight: { type: Object, default: null },
  // #290 目前角色是魚島訪客帳號才有「換個角色重來」；characterId 是畫面上目前的角色，送給伺服器核對
  isGuest: { type: Boolean, default: false },
  characterId: { type: Number, default: null },
  // #296 聲音開著嗎
  soundOn: { type: Boolean, default: false },
  // #296 全畫面視窗開著，聲音開關被遮住
  soundCovered: { type: Boolean, default: false },
})
const emit = defineEmits([
  'open-net',
  'open-collection',
  'open-help',
  'close-help',
  'flight-end',
  'toggle-sound',
])

// 飛行約 1.2 秒；animationend 沒來（例如切到背景）時，最晚這麼久當成到達
const FLIGHT_FALLBACK_MS = 1500
const FLYER_WIDTH = 96
const FLYER_HEIGHT = 72

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

// AC 5 數字跳動：times 每跳一次加一（換 key 讓動畫從頭播），on 是播放中
const netBump = reactive({ on: false, times: 0 })
const bookBump = reactive({ on: false, times: 0 })
function bump(state) {
  if (reducedMotion()) return
  state.times += 1
  state.on = true
}
// 剛載入不算（watch 不立即執行）；改變前或改變後讀不到網袋也不算
watch(
  () => props.netCount,
  (now, before) => {
    if (now !== null && before !== null && now !== before) bump(netBump)
  }
)
watch(
  () => props.collectionCount,
  (now, before) => {
    if (now !== before) bump(bookBump)
  }
)

// AC 5 照片飛進網袋：起點在 flight.from，終點是網袋圖示的中心
const netButton = ref(null)
const flyer = ref(null)
let fallbackTimer = null
function endFlight() {
  clearTimeout(fallbackTimer)
  if (flyer.value === null) return
  flyer.value = null
  emit('flight-end')
}
watch(
  () => props.flight?.key,
  () => {
    const { flight } = props
    if (!flight) return
    const target = netButton.value?.getBoundingClientRect()
    // 減少動態效果、找不到網袋圖示：不飛，直接換數字
    if (reducedMotion() || !target) {
      emit('flight-end')
      return
    }
    const dx = target.left + target.width / 2 - flight.from.x
    const dy = target.top + target.height / 2 - flight.from.y
    flyer.value = {
      key: flight.key,
      src: flight.src,
      style: {
        left: `${flight.from.x - FLYER_WIDTH / 2}px`,
        top: `${flight.from.y - FLYER_HEIGHT / 2}px`,
        '--fly-dx': `${dx}px`,
        '--fly-dy': `${dy}px`,
      },
    }
    clearTimeout(fallbackTimer)
    fallbackTimer = setTimeout(endFlight, FLIGHT_FALLBACK_MS)
  }
)
onBeforeUnmount(() => clearTimeout(fallbackTimer))

// 觸控範圍 56px（至少 44px，#238 AC 1）
const iconShape = 'relative flex h-14 w-14 items-center justify-center rounded-island shadow'
const iconButton = `${iconShape} bg-white`
const badge =
  'absolute -right-1.5 -top-1.5 rounded-full px-1.5 text-elder-aux font-extrabold leading-snug text-white'

// #290 換個角色重來：idle 沒開確認 → confirm 確認中 → sending 送出中；
// 確定失敗（failed，還是原來的角色）與結果不明（unknown，不知道登出了沒）分開處理
const HTTP_SERVER_ERROR = 500
const leaveStep = ref('idle')
const leaveOpen = ref(null)
const leaveSubmit = ref(null)
const leaveCancel = ref(null)
const leaveRecheck = ref(null)

async function goLeaveStep(step, target) {
  leaveStep.value = step
  await nextTick()
  target.value?.focus()
}
const askLeave = () => goLeaveStep('confirm', leaveCancel)
const cancelLeave = () => goLeaveStep('idle', leaveOpen)
// 說明視窗裡按 Esc（焦點在視窗內哪裡都算）：確認區開著只收起確認區，送出中不動；沒開時關說明視窗
function onHelpEscape() {
  if (leaveStep.value === 'idle') emit('close-help')
  else if (leaveStep.value !== 'sending') cancelLeave()
}
function confirmLeave() {
  if (leaveStep.value === 'sending') return
  leaveStep.value = 'sending'
  router.post(
    LEAVE_URL,
    { character_id: props.characterId },
    { onError: () => goLeaveStep('failed', leaveSubmit) }
  )
}
// 不自動重送；重新載入 /island：已登出會被導到建角色頁，沒登出就留在原角色
const recheckLeave = () => router.visit('/island')

// 送出中收到不是頁面的回應或連線失敗：4xx（含 419 過期、429 限流）確定沒換成；5xx 與連線失敗不知道
const leaveListeners = []
onMounted(() => {
  leaveListeners.push(
    router.on('invalid', (event) => {
      if (leaveStep.value !== 'sending') return
      event.preventDefault()
      const unknown = event.detail.response.status >= HTTP_SERVER_ERROR
      goLeaveStep(unknown ? 'unknown' : 'failed', unknown ? leaveRecheck : leaveSubmit)
    }),
    router.on('exception', (event) => {
      if (leaveStep.value !== 'sending') return
      event.preventDefault()
      goLeaveStep('unknown', leaveRecheck)
    })
  )
})
onBeforeUnmount(() => leaveListeners.forEach((stop) => stop()))

// 說明視窗打開時焦點移到「關閉」（同圖鑑）；#296 規格修訂 1：Tab 在視窗裡循環、關掉後焦點回到「？」
const helpClose = ref(null)
let restoreHelpFocus = null
watch(
  () => props.helpOpen,
  async (open) => {
    if (!open) {
      await nextTick()
      restoreHelpFocus?.()
      restoreHelpFocus = null
      return
    }
    restoreHelpFocus = rememberFocus()
    await nextTick()
    helpClose.value?.focus()
  }
)
</script>

<style scoped>
/* #238 AC 5：照片縮小飛進網袋（約 1.2 秒）、角標跳一下（約 0.5 秒）、網袋晃一下 */
.island-fly {
  animation: island-fly 1.2s ease-in forwards;
}
@keyframes island-fly {
  to {
    transform: translate(var(--fly-dx), var(--fly-dy)) scale(0.2);
    opacity: 0.6;
  }
}
.island-bump {
  animation: island-bump 0.5s ease-out;
}
@keyframes island-bump {
  50% {
    transform: scale(1.6);
  }
}
.island-wobble {
  animation: island-wobble 0.5s ease-in-out;
  transform-origin: 50% 20%;
}
@keyframes island-wobble {
  25% {
    transform: rotate(-14deg);
  }
  50% {
    transform: rotate(12deg);
  }
  75% {
    transform: rotate(-6deg);
  }
}
</style>
