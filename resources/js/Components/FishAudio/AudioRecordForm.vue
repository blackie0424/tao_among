<template>
  <form class="space-y-6" @submit.prevent="submit">
    <fieldset>
      <legend class="text-elder-body font-bold text-elder-text mb-2">部落</legend>
      <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="部落">
        <button
          v-for="tribe in tribes"
          :key="tribe"
          type="button"
          role="radio"
          :aria-checked="selectedTribe === tribe"
          :data-tribe="tribe"
          :tabindex="tabIndexOf(tribes, selectedTribe, tribe)"
          @keydown="onRadioKey($event, tribes, selectedTribe, (v) => (selectedTribe = v))"
          class="min-h-touch-secondary px-2 text-elder-body capitalize"
          :class="selectedTribe === tribe ? 'border-2 border-brand font-bold text-elder-text' : 'border border-rule text-elder-subtext'"
          @click="selectedTribe = tribe"
        >
          {{ tribe }}
        </button>
      </div>
    </fieldset>

    <fieldset v-if="tribeNames" data-testid="tribe-name-choice">
      <legend class="text-elder-body font-bold text-elder-text mb-2">名稱</legend>
      <p v-if="!selectedTribe" class="text-elder-body text-elder-subtext">請先選部落</p>
      <p v-else-if="!namesOfSelectedTribe.length" role="alert" class="text-elder-body text-red-700">
        這個部落還沒有名稱，請先到部落名稱設定
        <a v-if="tribeNamesUrl" :href="tribeNamesUrl" class="text-brand underline">前往設定</a>
      </p>
      <div v-else class="grid grid-cols-1 gap-2" role="radiogroup" aria-label="名稱">
        <button
          v-for="name in namesOfSelectedTribe"
          :key="name"
          type="button"
          role="radio"
          :aria-checked="selectedName === name"
          :data-name="name"
          :tabindex="tabIndexOf(namesOfSelectedTribe, selectedName, name)"
          @keydown="onRadioKey($event, namesOfSelectedTribe, selectedName, (v) => (selectedName = v))"
          class="min-h-touch-secondary px-3 text-left font-serif text-elder-name"
          :class="selectedName === name ? 'border-2 border-brand font-bold text-elder-text' : 'border border-rule text-elder-subtext'"
          @click="selectedName = name"
        >
          {{ name }}
        </button>
      </div>
    </fieldset>

    <section>
      <h2 class="text-elder-body font-bold text-elder-text mb-2">
        錄音<span class="ml-1 text-elder-aux font-normal text-elder-subtext">（限 {{ maxSeconds }} 秒以內）</span>
      </h2>
      <slot name="current-recording" />
      <div class="border border-rule-strong bg-paper-raised p-4 text-center">
        <template v-if="!audioBlob">
          <button
            v-if="!isRecording"
            type="button"
            class="inline-flex h-[72px] w-[72px] items-center justify-center rounded-full bg-brand text-white text-elder-title hover:bg-brand-dark"
            aria-label="開始錄音"
            :disabled="submitting"
            @click="recorder.start()"
          >
            ●
          </button>
          <button
            v-else
            type="button"
            class="inline-flex h-[72px] w-[72px] items-center justify-center rounded-full border-2 border-red-600 text-red-700 text-elder-title"
            aria-label="停止錄音"
            @click="recorder.stop()"
          >
            ■
          </button>
          <p class="mt-2 text-elder-body text-elder-text">
            {{ isRecording ? `錄音中，還剩 ${remaining} 秒` : '按下開始錄音' }}
          </p>
          <canvas v-show="isRecording" ref="waveCanvas" width="300" height="60" class="mx-auto mt-2"></canvas>
        </template>
        <template v-else>
          <audio :src="audioUrl" controls class="mx-auto mb-2"></audio>
          <button
            type="button"
            class="min-h-touch-secondary px-4 text-elder-body text-brand underline"
            :disabled="submitting"
            @click="resetRecording"
          >
            重新錄音
          </button>
        </template>
      </div>
    </section>

    <p v-if="displayError" class="text-elder-body text-red-700" role="alert">{{ displayError }}</p>

    <button
      type="submit"
      class="block w-full min-h-touch-primary bg-brand text-white text-elder-body font-bold hover:bg-brand-dark disabled:opacity-60"
      :disabled="submitting"
    >
      {{ submitting ? '送出中…' : submitLabel }}
    </button>

    <slot name="footer" />
  </form>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useAudioRecorder } from '@/composables/useAudioRecorder.js'

const props = defineProps({
  tribes: { type: Array, default: () => [] },
  initialTribe: { type: String, default: null },
  // 魚有部落名稱時：{ 部落: [名稱…] }。先選部落，名稱只能選該部落的；沒有就是 null（不選名稱）
  tribeNames: { type: Object, default: null },
  initialName: { type: String, default: null },
  tribeNamesUrl: { type: String, default: null },
  maxSeconds: { type: Number, default: 5 },
  // 新增一定要錄音；編輯可以只改部落
  requireRecording: { type: Boolean, default: true },
  submitLabel: { type: String, default: '存檔' },
  submitting: { type: Boolean, default: false },
  error: { type: String, default: '' },
})
const emit = defineEmits(['submit'])

const selectedTribe = ref(props.tribes.includes(props.initialTribe) ? props.initialTribe : null)
const namesOfSelectedTribe = computed(() => (props.tribeNames && selectedTribe.value ? props.tribeNames[selectedTribe.value] ?? [] : []))
const selectedName = ref(namesOfSelectedTribe.value.includes(props.initialName) ? props.initialName : null)

// 換部落：原本選的名稱不在新部落就清掉；新部落只有一個名稱就自動選
watch(selectedTribe, () => {
  const names = namesOfSelectedTribe.value
  if (!names.includes(selectedName.value)) selectedName.value = names.length === 1 ? names[0] : null
})
const waveCanvas = ref(null)
const recorder = useAudioRecorder({ maxSeconds: props.maxSeconds, canvasRef: waveCanvas })
const { isRecording, audioBlob, audioUrl, remaining } = recorder

const localError = ref('')
watch(recorder.error, (message) => {
  localError.value = message
})
const displayError = computed(() => localError.value || props.error)

// 單選群組的鍵盤操作（標準 radio）：方向鍵移動並選取，Tab 只停在選中的那一個（沒選時停在第一個）
const tabIndexOf = (list, selected, item) => ((selected === null ? list[0] === item : selected === item) ? 0 : -1)

function onRadioKey(event, list, selected, select) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
  if (!step || !list.length) return
  event.preventDefault()
  const index = list.indexOf(selected)
  const next = index < 0 ? (step > 0 ? list[0] : list[list.length - 1]) : list[(index + step + list.length) % list.length]
  const group = event.currentTarget.parentElement
  select(next)
  nextTick(() => group.querySelector('[aria-checked="true"]')?.focus())
}

function resetRecording() {
  recorder.reset()
  localError.value = ''
}

function submit() {
  if (!selectedTribe.value) {
    localError.value = '請選擇部落'
    return
  }
  if (props.tribeNames && !selectedName.value) {
    localError.value = namesOfSelectedTribe.value.length ? '請選擇名稱' : '這個部落還沒有名稱，請先到部落名稱設定'
    return
  }
  if (props.requireRecording && !audioBlob.value) {
    localError.value = '請先錄音'
    return
  }
  localError.value = ''
  emit('submit', {
    tribe: selectedTribe.value,
    name: props.tribeNames ? selectedName.value : null,
    blob: audioBlob.value,
    ext: recorder.ext.value,
    // 錄音元件量到的實際秒數；伺服器另外檢查不超過上限
    durationMs: audioBlob.value ? Math.max(1, Math.round(recorder.recordedSeconds.value * 1000)) : null,
  })
}
</script>
