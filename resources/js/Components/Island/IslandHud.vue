<template>
  <!-- #238 疊在 3D 畫面上的圖示（設計稿 A 版）：右上網袋（N1）與圖鑑（B3）、左下「？」、右下地圖來源小字。
       對話出現時（prompting）「？」隱藏、來源小字改由上層放在對話上方。
       點網袋發出 open-net、點圖鑑發出 open-collection、點「？」發出 open-help；說明視窗的「關閉」或 Esc 發出 close-help -->
  <div class="pointer-events-none absolute inset-0">
    <div class="pointer-events-auto absolute right-3 top-3 flex gap-3">
      <button
        type="button"
        data-testid="open-net"
        :aria-label="netCount === null ? '網袋，讀不到' : `網袋，${netCount} 格`"
        :class="iconButton"
        @click="emit('open-net')"
      >
        <IslandNetIcon :count="netCount" :capacity="netCapacity" class="h-10 w-10" />
        <span v-if="netCount !== null" data-testid="net-badge" :class="[badge, 'bg-island-accent']">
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
        <span data-testid="collection-badge" :class="[badge, 'bg-island-ink']">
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

  <div
    v-if="helpOpen"
    data-testid="help-dialog"
    role="dialog"
    aria-modal="true"
    aria-labelledby="island-help-title"
    class="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-3 min-[801px]:items-center"
    @keydown.esc="emit('close-help')"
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
      <!-- 海岸線、公路、溪流取自 OpenStreetMap（#207）、山的地形取自 Terrain Tiles（#223），授權要求標示來源 -->
      <p data-testid="map-credit" class="mt-3 text-elder-aux text-island-muted">
        地圖資料 © OpenStreetMap contributors；地形資料：U.S. Geological
        Survey（SRTM、GMTED2010）、NOAA（ETOPO1）
      </p>
    </div>
  </div>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue'
import IslandNetIcon from '@/Components/Island/IslandNetIcon.vue'
import { OSM_CREDIT } from '@/constants/island'

const props = defineProps({
  // 網袋格數；null＝讀不到網袋（不畫魚、不寫數字）
  netCount: { type: Number, default: null },
  netCapacity: { type: Number, required: true },
  collectionCount: { type: Number, required: true },
  // 有提示橫條或對話框（IslandSpotPrompt 的 active）
  prompting: { type: Boolean, required: true },
  helpOpen: { type: Boolean, required: true },
})
const emit = defineEmits(['open-net', 'open-collection', 'open-help', 'close-help'])

// 觸控範圍 56px（至少 44px，#238 AC 1）
const iconButton =
  'relative flex h-14 w-14 items-center justify-center rounded-island bg-white shadow'
const badge =
  'absolute -right-1.5 -top-1.5 rounded-full px-1.5 text-elder-aux font-extrabold leading-snug text-white'

// 說明視窗打開時焦點移到「關閉」（同圖鑑）
const helpClose = ref(null)
watch(
  () => props.helpOpen,
  async (open) => {
    if (!open) return
    await nextTick()
    helpClose.value?.focus()
  }
)
</script>
