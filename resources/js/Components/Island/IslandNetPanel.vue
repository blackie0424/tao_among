<template>
  <!-- #238 網袋視窗（原本在地圖下方資訊區，#243、#247）：三格固定排開，有魚的格子是照片＋「放回海裡」（發出 release；
       規格修訂 1：只在釣點格裡 canRelease 時有，不在時網袋有魚寫「到釣點才能放回海裡」），
       沒魚的格子是虛線框；讀不到網袋時只寫讀不到。「關閉」或 Esc 發出 close -->
  <div
    data-testid="net-dialog"
    role="dialog"
    aria-modal="true"
    aria-labelledby="island-net-title"
    class="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-3 min-[801px]:items-center"
    @keydown.esc="emit('close')"
    @keydown="trapTab"
  >
    <div
      data-testid="net"
      class="max-h-full w-full max-w-xl overflow-y-auto rounded-island bg-island-sea p-4"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 id="island-net-title" class="text-elder-title font-extrabold">
            {{ unknown ? '網袋' : `網袋 ${fish.length} / ${capacity}` }}
          </h2>
          <p class="text-elder-aux text-island-muted">帶回部落問家人，問過就會拿出來</p>
        </div>
        <button ref="closeButton" type="button" :class="actionButton" @click="emit('close')">
          關閉
        </button>
      </div>

      <p v-if="unknown" class="mt-3 text-elder-body font-bold">{{ unreadable }}</p>
      <template v-else>
        <p v-if="fish.length === 0" class="mt-3 text-elder-body font-bold">
          網袋是空的，去海邊釣魚
        </p>
        <ul class="mt-3 grid grid-cols-3 gap-2">
          <li
            v-for="(item, index) in fish"
            :key="index"
            data-testid="net-fish"
            class="flex flex-col gap-2"
          >
            <img
              :src="item.image_url"
              :alt="`網袋第 ${index + 1} 格的魚`"
              width="96"
              height="72"
              class="aspect-[4/3] w-full rounded-island bg-island-line object-contain"
            />
            <button
              v-if="canRelease"
              type="button"
              data-testid="net-release"
              :disabled="busy"
              :class="actionButton"
              @click="emit('release', item.id)"
            >
              放回海裡
            </button>
          </li>
          <li
            v-for="slot in emptySlots"
            :key="`empty-${slot}`"
            data-testid="net-empty-slot"
            class="aspect-[4/3] rounded-island border-2 border-dashed border-island-muted"
          />
        </ul>
        <p v-if="fish.length > 0 && !canRelease" class="mt-2 text-elder-aux text-island-muted">
          到釣點才能放回海裡
        </p>
      </template>
      <p v-if="notice" role="alert" class="mt-2 text-elder-body font-bold text-red-700">
        {{ notice }}
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useDialogFocus } from '@/composables/useDialogFocus'

const props = defineProps({
  // 網袋一格一筆（同一條魚可以出現好幾次），依放進的時間
  fish: { type: Array, required: true },
  // 讀不到網袋：不顯示數字、不當成空袋（#243 AC 6a）
  unknown: { type: Boolean, required: true },
  unreadable: { type: String, required: true },
  capacity: { type: Number, required: true },
  // 人在港灣的釣點格裡才能放回海裡（規格修訂 1）
  canRelease: { type: Boolean, required: true },
  // 放回海裡送出中
  busy: { type: Boolean, required: true },
  // 放回海裡的結果訊息（沒拿出來、限流倒數、不確定）；沒有時為 null
  notice: { type: String, default: null },
})
const emit = defineEmits(['close', 'release'])

const actionButton =
  'flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-3 text-elder-body font-bold disabled:opacity-50'
const closeButton = ref(null)
// #296 規格修訂 1：Tab 在視窗裡循環、關掉後焦點回到網袋按鈕
const { trapTab } = useDialogFocus()

const emptySlots = computed(() => Math.max(props.capacity - props.fish.length, 0))

onMounted(() => closeButton.value?.focus())
</script>
