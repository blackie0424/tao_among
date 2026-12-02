<template>
  <!-- #232 記錄視窗：玩家用自己的方式記這條魚（叫法、分類、處理方式），算進角色自己的部落；
       只列選項、不顯示這個部落的結果。#247 不再有「收進圖鑑」：看過的魚釣起時就在圖鑑。
       #239 一次問一題（叫法 → 分類 → 處理）：上面是拼圖照片，點選項就送出那一題，成功後那塊揭開、換下一題；
       每題可以「先跳過」（寫過的叫「不改」），三題走完說「記好了！」 -->
  <div
    data-testid="record-panel"
    role="dialog"
    aria-modal="true"
    aria-labelledby="island-record-title"
    class="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-3 min-[801px]:items-center"
    @keydown.esc="close"
    @keydown="trapTab"
  >
    <div class="max-h-full w-full max-w-xl overflow-y-auto rounded-island bg-island-sea p-4">
      <!-- 由上往下：照片拼圖 → 進度列 → 問句（AC 1）；「✕」在右上 -->
      <div class="flex items-start justify-end">
        <h2 id="island-record-title" class="sr-only">記到 {{ islandTribeLabel(tribe) }}</h2>
        <button
          type="button"
          aria-label="關閉"
          :disabled="!closable"
          :class="[secondaryButton, 'min-w-touch-primary flex-none !px-0']"
          @click="close"
        >
          ✕
        </button>
      </div>

      <IslandPuzzlePhoto class="mt-2" :image-url="fish.image_url" :answers="answers" />
      <p data-testid="record-progress" class="mt-2 text-elder-aux font-bold text-island-muted">
        {{ progressText }}
      </p>

      <p
        ref="questionLine"
        data-testid="record-question"
        tabindex="-1"
        class="mt-3 rounded-island bg-white px-4 py-2 text-elder-title font-extrabold outline-none"
      >
        {{ questionText }}
      </p>

      <div v-if="questions === null && loadFailed" class="mt-3">
        <button type="button" :class="secondaryButton" @click="emit('retry')">再試一次</button>
      </div>

      <template v-else-if="finished">
        <dl data-testid="record-summary" class="mt-3 space-y-1 text-elder-body">
          <div v-for="q in questions" :key="q.key" class="flex gap-3">
            <dt class="w-12 flex-none font-bold">{{ LABELS[q.key] }}</dt>
            <dd class="min-w-0 flex-1 break-words font-bold">
              {{ hasAnswer(answers, q.key) ? q.my_answer : NOT_WRITTEN }}
            </dd>
          </div>
        </dl>
        <p
          data-testid="record-result"
          class="mt-2 text-elder-body font-extrabold text-island-accent"
        >
          {{ resultText }}
        </p>
        <button type="button" :class="[primaryButton, 'mt-4 w-full']" @click="close">好了</button>
      </template>

      <template v-else-if="current">
        <p data-testid="record-previous" v-if="previous" class="mt-2 px-1 text-elder-body">
          上次你說：{{ previous }}
        </p>

        <p v-if="waitSeconds > 0" role="alert" class="mt-2 text-elder-body font-bold text-red-700">
          <span class="sr-only">送出太多次了，請等 {{ initialWaitSeconds }} 秒再試</span>
          <span aria-hidden="true">送出太多次了，請等 {{ waitSeconds }} 秒再試</span>
        </p>

        <IslandAnswerOptions
          :key="step"
          v-model:supplementing="supplementing"
          class="mt-3"
          input-id="island-record-supplement"
          :options="current.options"
          :my-answer="current.my_answer"
          :allow-supplement="current.key === 'name'"
          :locked="locked"
          :processing="form.processing"
          :wait-seconds="waitSeconds"
          :submit-label="submitLabel"
          :error-message="errorMessage"
          :name-max-length="nameMaxLength"
          :cancel-label="previous ? '不改' : '先跳過'"
          @choose="send"
          @cancel="nextQuestion"
          @reset="form.clearErrors()"
        />
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useDialogFocus } from '@/composables/useDialogFocus'
import { useForm } from '@inertiajs/vue3'
import IslandAnswerOptions from '@/Components/Island/IslandAnswerOptions.vue'
import IslandPuzzlePhoto, { hasAnswer } from '@/Components/Island/IslandPuzzlePhoto.vue'
import { useRateLimitCountdown } from '@/composables/useRateLimitCountdown'
import { islandTribeLabel } from '@/constants/island'

const props = defineProps({
  // 這條魚（編號、照片）；記到哪個部落（角色自己的部落）
  fish: { type: Object, required: true },
  tribe: { type: String, required: true },
  // #239 這條魚在圖鑑的編號（第 N 條）；不在圖鑑是 null
  number: { type: Number, default: null },
  // 三題的選項與我的回答（record_questions）；還沒載入是 null
  questions: { type: Array, default: null },
  nameMaxLength: { type: Number, required: true },
  // 寫入後要重新拿的資料
  reloadOnly: { type: Array, required: true },
  // 三題讀不到（載入失敗）：顯示「讀不到你的記錄」與「再試一次」（發出 retry）
  loadFailed: { type: Boolean, default: false },
})
// saved：一題送出成功（#296 播寫進筆記）
const emit = defineEmits(['close', 'retry', 'saved'])
// #296 規格修訂 1：Tab 在視窗裡循環、關掉後焦點回到打開它的按鈕
const { trapTab } = useDialogFocus()

const LABELS = { name: '叫法', food_category: '分類', processing_method: '處理' }
const PROMPTS = {
  name: '這條魚叫什麼名字？',
  food_category: '這條魚適合誰吃？',
  processing_method: '吃之前，魚鱗要怎麼處理？',
}
const NOT_WRITTEN = '還沒寫'
const secondaryButton =
  'flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold disabled:opacity-50'
const primaryButton =
  'flex min-h-touch-primary items-center justify-center rounded-island bg-island-accent px-4 text-elder-body font-bold text-white disabled:opacity-50'

// 現在問第幾題（從 0 算）；走完三題＝finished
const step = ref(0)
const supplementing = ref(false)
const questionLine = ref(null)
const form = useForm({ question: '', value: '' })
const { waitSeconds, initialWaitSeconds } = useRateLimitCountdown()

const finished = computed(() => props.questions !== null && step.value >= props.questions.length)
const current = computed(() => props.questions?.[step.value] ?? null)
// 拼圖與摘要用：三題的答案（還沒載入是 null＝全部蓋霧）
const answers = computed(() =>
  props.questions ? Object.fromEntries(props.questions.map((q) => [q.key, q.my_answer])) : null
)
const previous = computed(() =>
  hasAnswer(answers.value, current.value?.key) ? current.value.my_answer : null
)
const unwrittenCount = computed(
  () => props.questions?.filter((q) => !hasAnswer(answers.value, q.key)).length ?? 0
)

const progressText = computed(() => {
  const parts = [`記到 ${islandTribeLabel(props.tribe)}`]
  if (props.number !== null) parts.unshift(`第 ${props.number} 條`)
  if (current.value) parts.push(`${step.value + 1}／${props.questions.length}`)
  return parts.join('・')
})
const questionText = computed(() => {
  if (props.questions === null) return props.loadFailed ? '讀不到你的記錄' : '載入中…'
  return finished.value ? '記好了！' : PROMPTS[current.value.key]
})
const resultText = computed(() =>
  unwrittenCount.value === 0
    ? '這條魚拼完整了。'
    : `還有 ${unwrittenCount.value} 題沒寫，之後可以在圖鑑再寫。`
)

const locked = computed(() => form.processing || waitSeconds.value > 0)
const closable = computed(() => !form.processing)
const errorMessage = computed(() => form.errors.value || form.errors.question || null)
const submitLabel = computed(() => {
  if (form.processing) return '送出中…'
  return waitSeconds.value > 0 ? `${waitSeconds.value} 秒後可以再試` : '送出'
})

function close() {
  if (closable.value) emit('close')
}

function nextQuestion() {
  supplementing.value = false
  form.clearErrors()
  step.value += 1
}

/** 點選項（或送出補充）：跟上次一樣就不送出直接下一題；否則送出這一題，成功後才換題 */
function send(value) {
  if (locked.value) return
  if (value === previous.value) {
    nextQuestion()
    return
  }
  const sentStep = step.value
  form.question = current.value.key
  form.value = value
  form.post(`/island/tribes/${props.tribe}/fish/${props.fish.id}/answers`, {
    preserveScroll: true,
    preserveState: true,
    only: props.reloadOnly,
    onSuccess: () => {
      emit('saved')
      if (step.value === sentStep) nextQuestion()
    },
  })
}

// 換題、載入完成、走完時，焦點移到問句（報讀器讀到新的一句）
const focusQuestion = () => nextTick(() => questionLine.value?.focus())
watch([step, () => props.questions === null, () => props.loadFailed], focusQuestion)
onMounted(focusQuestion)
</script>
