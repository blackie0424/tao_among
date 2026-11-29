<template>
  <Head title="魚島" />

  <IslandLayout wide>
    <template #header>
      <h1 class="text-elder-name font-extrabold">魚島</h1>
      <p class="rounded-island bg-white px-3 py-1.5 text-elder-aux">{{ character.name }}</p>
    </template>

    <div class="relative">
      <IslandWorld
        ref="world"
        :tribe="currentTribe"
        :spots="spots"
        @tribe-change="enterTribe"
        @spot-change="reachSpot"
        @member-tap="toggleDialog"
        @beach-change="reachBeach"
        @cast-bite="biting = casting"
        @cast-done="onCastDone"
        @cast-cancel="stopCast"
      />
      <IslandSpotPrompt
        ref="spotPrompt"
        :spot="currentSpot"
        :open="dialogOpen"
        :speaker="character.name"
        :touch="isTouch"
        :tribe="reachedSpot?.tribe ?? currentTribe"
        :fish="currentSpotFish"
        :heard="currentHeard"
        :tribes="tribes"
        :result-options="result_options"
        :unknown-processing-method="unknown_processing_method"
        :answer="answer"
        :beach="reachedBeach !== null && !currentSpot"
        :beach-name="reachedBeach?.name"
        :bite="biting"
        :caught="caught"
        :beach-actions="beachActions"
        @activate="toggleDialog"
        @ask="markHeard"
        @beach-action="onBeachAction"
        @change="changeToMajority"
        @record="openRecord(askedId)"
      />
    </div>
    <p class="mt-2 px-1 text-elder-aux text-island-muted">
      用方向鍵走路，或點地面走過去；拖曳畫面轉鏡頭，滾輪或雙指拉遠拉近
    </p>
    <!-- 海岸線、公路、溪流取自 OpenStreetMap（#207）、山的地形取自 Terrain Tiles（#223），授權要求標示來源 -->
    <p data-testid="map-credit" class="px-1 text-elder-aux text-island-muted">
      地圖資料 © OpenStreetMap contributors；地形資料：U.S. Geological
      Survey（SRTM、GMTED2010）、NOAA（ETOPO1）
    </p>

    <section class="mt-3 rounded-island bg-white p-4">
      <dl class="space-y-3">
        <div>
          <dt class="text-elder-aux text-island-muted">你現在在</dt>
          <dd class="text-elder-name font-extrabold text-island-accent">
            {{ islandTribeLabel(currentTribe) }}
          </dd>
        </div>
        <div>
          <dt class="text-elder-aux text-island-muted">你的部落</dt>
          <dd class="text-elder-body font-bold">{{ islandTribeLabel(character.tribe) }}</dd>
        </div>
        <!-- #232 手上的魚：只存在這台瀏覽器 -->
        <div data-testid="held-fish">
          <dt class="text-elder-aux text-island-muted">手上的魚</dt>
          <dd class="text-elder-body font-bold">
            <div v-if="heldFish" class="flex items-center gap-3">
              <img
                :src="heldFish.image_url"
                alt="手上的魚"
                width="96"
                height="72"
                class="aspect-[4/3] w-24 rounded-island bg-island-line object-cover"
              />
              <span v-if="heldFailed" class="text-elder-aux">讀不到你的記錄</span>
              <button
                type="button"
                :disabled="heldLoading"
                :class="actionButton"
                @click="heldFailed ? loadRecord(heldId) : openRecord(heldId)"
              >
                {{ heldActionLabel }}
              </button>
            </div>
            <template v-else>還沒有，去海邊找一條</template>
          </dd>
        </div>
      </dl>
      <button
        type="button"
        data-testid="open-collection"
        :class="[actionButton, 'mt-3 w-full']"
        @click="collectionOpen = true"
      >
        我的圖鑑（已收集 {{ collection.length }} 條）
      </button>
    </section>

    <IslandRecordPanel
      v-if="recordFish"
      :fish="recordFish"
      :tribe="character.tribe"
      :questions="recordFishId === recordTarget ? record_questions : null"
      :name-max-length="name_max_length"
      :reload-only="RECORD_RELOAD_ONLY"
      :collectable="collectable"
      :collect-notice="collectNotice"
      :collecting="collecting"
      :load-failed="recordFailedId === recordTarget"
      @retry="loadRecord(recordTarget)"
      @close="recordTarget = null"
      @sent="onRecordSent"
      @collect="collect(recordTarget)"
    />
    <IslandCollection
      v-if="collectionOpen"
      :collection="collection"
      :fish-by-id="fishById"
      @close="collectionOpen = false"
      @edit="editFromCollection"
    />
  </IslandLayout>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Head, router } from '@inertiajs/vue3'
import IslandLayout from '@/Layouts/IslandLayout.vue'
import IslandWorld from '@/Components/Island/IslandWorld.vue'
import IslandSpotPrompt from '@/Components/Island/IslandSpotPrompt.vue'
import IslandRecordPanel from '@/Components/Island/IslandRecordPanel.vue'
import IslandCollection from '@/Components/Island/IslandCollection.vue'
import { islandTribeLabel } from '@/constants/island'
import { createHeldFish, heldFishKey } from '@/island3d/heldFish'
import { comparisonRows, familyAnswer } from '@/island3d/fishTalk'
import { useRateLimitCountdown } from '@/composables/useRateLimitCountdown'

const props = defineProps({
  character: { type: Object, required: true },
  tribes: { type: Array, required: true },
  current_tribe: { type: String, required: true },
  // 每個部落 12 個地點（3 戶 × 4 件）的名稱、稱呼、問好語（#201）
  spots: { type: Object, required: true },
  // #216：每條魚一次（編號、照片、魚名、各部落結果人數）
  island_fish: { type: Array, required: true },
  result_options: { type: Object, required: true },
  unknown_processing_method: { type: String, required: true },
  // #232：角色編號（手上的魚依角色分開存）、圖鑑、每個部落每條魚家人說的話、記錄視窗的三題（延後載入）
  character_id: { type: Number, required: true },
  collection: { type: Array, required: true },
  fish_speech: { type: Object, required: true },
  record_questions: { type: Array, default: null },
  name_max_length: { type: Number, required: true },
})

const LOCATION_URL = '/island/location'

// 目前所在部落：一開始是伺服器記的，之後是角色最後走進的部落格子
const currentTribe = ref(props.current_tribe)

// 記到伺服器一次只送一筆：前一筆還沒回來時只留最新的部落，回來後（不論成敗）再送，
// 所以最後送出的一定是最後走進的部落，不會被較早的請求蓋掉
let sending = false
let waitingTribe = null

async function rememberLocation(tribe) {
  if (sending) {
    waitingTribe = tribe
    return
  }
  sending = true
  try {
    await window.axios.post(LOCATION_URL, { tribe })
  } catch (error) {
    // 畫面照常顯示新部落、不重送這一筆；重新整理會回到上一次成功記住的部落
    console.warn('魚島：所在部落沒有記到伺服器', error)
  }
  sending = false
  if (waitingTribe !== null) {
    const next = waitingTribe
    waitingTribe = null
    rememberLocation(next)
  }
}

// ── 走近的提示與問好（#201）──
// 每戶 4 件，spots 依戶、再依件排：第 hex 格那一戶的第 slot 件是第 hex × 4 + slot 筆
const SPOTS_PER_HOUSEHOLD = 4
const reachedSpot = ref(null)
const dialogOpen = ref(false)
const spotPrompt = ref(null)
const currentSpot = computed(() => {
  const spot = reachedSpot.value
  return spot && props.spots[spot.tribe][spot.hex * SPOTS_PER_HOUSEHOLD + spot.slot]
})
const isTouch = window.matchMedia?.('(pointer: coarse)').matches ?? false

// ── 對話裡的魚（#216）──
// 跟著 island_fish 更新（寫入後 partial reload 拿到新的結果、照片）
const fishById = computed(() => new Map(props.island_fish.map((fish) => [fish.id, fish])))
// #232 可以問的魚：手上的魚排第一、接著圖鑑依編號（手上的魚已在圖鑑裡時只列一次）；
// has_detail 是這一戶所在部落有沒有說法（給「誰說的？」）
const currentSpotFish = computed(() => {
  const tribe = reachedSpot.value?.tribe
  const ids = [heldId.value, ...props.collection.map((entry) => entry.fish_id)].filter(
    (id, index, all) => id !== null && all.indexOf(id) === index
  )
  return ids
    .filter((id) => fishById.value.has(id))
    .map((id) => ({
      ...fishById.value.get(id),
      has_detail: props.fish_speech[tribe]?.[id]?.has_detail === true,
      held: id === heldId.value,
    }))
})

// 「聽過了」只記在這次打開的頁面，依部落分開
const heardByTribe = ref({})
const currentHeard = computed(() => new Set(heardByTribe.value[reachedSpot.value?.tribe] ?? []))

function markHeard(id) {
  askedId.value = id
  forgetChangeError()
  // 手上還沒收進圖鑑的魚要用自己部落的記錄比對：資料不是這條的就重新載入（未知不當成沒回答）
  if (needsLoadedRecord(id) && !recordLoaded(id)) loadRecord(id)
  const tribe = reachedSpot.value.tribe
  heardByTribe.value = {
    ...heardByTribe.value,
    [tribe]: [...(heardByTribe.value[tribe] ?? []), id],
  }
}

function reachSpot(spot) {
  reachedSpot.value = spot
  dialogOpen.value = false
}

// ── 海邊找魚、手上的魚（#232）──
const reachedBeach = ref(null)
const held = createHeldFish({
  storage: browserStorage(),
  key: heldFishKey(props.character_id),
  fishIds: props.island_fish.map((fish) => fish.id),
})
const heldId = ref(held.get())
const heldFish = computed(() => fishById.value.get(heldId.value) ?? null)
// 海邊對話框的內容 { key, id, released, confirm }：confirm 是手上已經有魚、先問要不要換（規格修訂 3，id 是手上那條）；
// 否則是找到的魚（id 沒有任何魚時為 null）。key 每次換內容就加一，對話框依它從第一句重來。
// recordFishId 是 record_questions 目前是哪一條魚的
const caughtResult = ref(null)
let caughtKey = 0
const caught = computed(() => {
  const result = caughtResult.value
  if (result === null) return null
  return {
    key: result.key,
    confirm: result.confirm === true,
    fish: fishById.value.get(result.id) ?? null,
    released: result.released,
    collectedNumber: collectedNumberOf(result.id),
  }
})
const showCaught = (result) => (caughtResult.value = { key: ++caughtKey, ...result })
const recordFishId = ref(null)
const collectedNumberOf = (id) =>
  props.collection.find((entry) => entry.fish_id === id)?.number ?? null
const hasOwnRecord = () =>
  (props.record_questions ?? []).some((question) => (question.my_answer ?? '') !== '')

// 找到魚後的按鈕：在圖鑑裡 → 改記錄；不在圖鑑裡要等記錄載入，有自己部落的回答 → 收進圖鑑，沒有 → 記下來；讀不到 → 再試一次
const beachActions = computed(() => {
  const fish = caught.value?.fish
  if (!fish) return null
  if (caught.value.confirm) {
    return [
      { key: 'again', label: '再找一條' },
      { key: 'close', label: '不用了' },
    ]
  }
  if (caught.value.collectedNumber !== null) {
    return [
      { key: 'record', label: '改我的記錄' },
      { key: 'close', label: '好' },
    ]
  }
  if (recordFailedId.value === fish.id) {
    return [
      { key: 'retry', label: '再試一次' },
      { key: 'close', label: '先不記' },
    ]
  }
  if (recordFishId.value !== fish.id) return null
  return [
    { key: 'record', label: hasOwnRecord() ? '收進圖鑑' : '記下來' },
    { key: 'close', label: '先不記' },
  ]
})

function browserStorage() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

// spot：走到的釣點 { tribe, name }，離開水邊是 null（#233）
function reachBeach(spot) {
  reachedBeach.value = spot
  if (spot === null) {
    stopCast()
  }
  if (!currentSpot.value) {
    dialogOpen.value = false
  }
}

// #233 在釣點的水邊甩竿：叫 3D 畫面甩竿，上鉤（cast-bite）時橫條顯示「有魚上鉤了！」，
// 上鉤結束（cast-done）才打開找到魚的對話框。被取消（cast-cancel）、離開水邊、分頁切到背景後就不打開
const world = ref(null)
const casting = ref(false)
const biting = ref(false)
function stopCast() {
  casting.value = false
  biting.value = false
}
function startCast() {
  casting.value = true
  world.value?.cast()
}
function onCastDone() {
  if (!casting.value || reachedBeach.value === null || currentSpot.value) return
  stopCast()
  openBeach()
  dialogOpen.value = true
}
function stopCastWhenHidden() {
  if (document.hidden) stopCast()
}

// 載入這條魚自己部落的三題（記錄視窗、判斷「收進圖鑑」用）
// 載入失敗（沒拿到這條魚的資料）時記下 recordFailedId，問家人時照實說讀不到
const recordFailedId = ref(null)
function loadRecord(id) {
  recordFailedId.value = null
  router.reload({
    only: ['record_questions'],
    data: { record_fish: id },
    preserveState: true,
    preserveScroll: true,
    onSuccess: () => (recordFishId.value = id),
    onFinish: () => {
      if (recordFishId.value !== id) recordFailedId.value = id
    },
  })
}

function catchFish() {
  const result = held.catchFish()
  if (result === null) {
    showCaught({ id: null, released: false })
    return
  }
  heldId.value = result.id
  showCaught({ id: result.id, released: result.released !== null })
  loadRecord(result.id)
}

// 打開海邊對話框：手上已經有魚就先問要不要放回再找一條（規格修訂 3），沒有就直接找
function openBeach() {
  if (heldFish.value) {
    showCaught({ id: heldId.value, released: false, confirm: true })
  } else {
    catchFish()
  }
}

function onBeachAction(key) {
  if (key === 'close') {
    dialogOpen.value = false
  } else if (key === 'again') {
    catchFish()
  } else if (key === 'retry') {
    loadRecord(caught.value.fish.id)
  } else {
    openRecord(caught.value.fish.id)
  }
}

// ── 記錄視窗與圖鑑（#232）──
// 寫入（記錄、收進圖鑑）後重新拿的資料：對話框、細節視窗、圖鑑都用新的
const RECORD_RELOAD_ONLY = ['record_questions', 'island_fish', 'fish_speech', 'collection']
const COLLECT_FAILED = '記錄已存好，還沒收進圖鑑'
const actionButton =
  'flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold disabled:opacity-50'
const recordTarget = ref(null)
const recordFish = computed(() => fishById.value.get(recordTarget.value) ?? null)
const collecting = ref(false)
const collectNotice = ref(null)
const collectionOpen = ref(false)
const isCollected = (id) => collectedNumberOf(id) !== null
const recordLoaded = (id) => recordFishId.value === id
// 只有手上（從海邊拿到）的魚才收得進圖鑑；已經有自己部落的回答、或上一次收進圖鑑失敗時才顯示「收進圖鑑」
const collectable = computed(
  () =>
    recordTarget.value === heldId.value &&
    !isCollected(heldId.value) &&
    recordLoaded(heldId.value) &&
    (hasOwnRecord() || collectNotice.value !== null)
)
// 還沒收進圖鑑時要看自己部落有沒有回答：記錄還在載入就先不決定（未知不當成沒回答）
const heldLoading = computed(() => recordStateOf(heldId.value) === 'loading')
const heldFailed = computed(() => recordStateOf(heldId.value) === 'failed')
const heldActionLabel = computed(() => {
  if (isCollected(heldId.value)) return '改我的記錄'
  if (heldLoading.value) return '載入中…'
  if (heldFailed.value) return '再試一次'
  return recordLoaded(heldId.value) && hasOwnRecord() ? '收進圖鑑' : '記下來'
})

function openRecord(id) {
  dialogOpen.value = false
  collectNotice.value = null
  recordTarget.value = id
  if (!recordLoaded(id)) loadRecord(id)
}

function editFromCollection(id) {
  collectionOpen.value = false
  openRecord(id)
}

// 手上的魚第一題記好就收進圖鑑（驗收條件 6）
function onRecordSent() {
  if (recordTarget.value === heldId.value && !isCollected(heldId.value)) {
    collect(heldId.value)
  }
}

// 收進圖鑑；被拒（自己部落沒有回答）顯示伺服器的訊息，其餘失敗（限流、逾時）顯示「記錄已存好，還沒收進圖鑑」可再按一次
function collect(id) {
  let rejected = null
  collecting.value = true
  router.post(
    `/island/collection/${id}`,
    {},
    {
      preserveState: true,
      preserveScroll: true,
      only: RECORD_RELOAD_ONLY,
      onError: (errors) => (rejected = errors.fish ?? null),
      onFinish: () => {
        collecting.value = false
        collectNotice.value = isCollected(id) ? null : (rejected ?? COLLECT_FAILED)
      },
    }
  )
}

// ── 拿著魚問家人（#232 驗收條件 8–10）──
const askedId = ref(null)
const changing = ref(false)
// 「改成…」的寫入照作答頁：被拒顯示錯誤、被限流顯示倒數（期間不能再送）
const changeError = ref(null)
// 每次換問一條魚或關掉對話框就換一輪；晚回來的錯誤只在還是同一輪時才顯示（錯誤對應原本那一次操作）
let changeRound = 0
function forgetChangeError() {
  changeRound += 1
  changeError.value = null
}
const { waitSeconds: changeWaitSeconds } = useRateLimitCountdown()
const changeNotice = computed(() => {
  if (changeWaitSeconds.value > 0) return `送出太多次了，請等 ${changeWaitSeconds.value} 秒再試`
  return changeError.value
})
// 自己部落這條魚的記錄：圖鑑裡有就用圖鑑的；手上還沒收進圖鑑的用載入的記錄；都沒有當成沒記
function myRecordOf(id) {
  const entry = props.collection.find((item) => item.fish_id === id)
  if (entry) return entry.my
  if (!recordLoaded(id)) return {}
  return Object.fromEntries(
    (props.record_questions ?? []).map((question) => [question.key, question.my_answer])
  )
}

// 手上、還沒收進圖鑑的魚：自己的記錄只能從載入的資料拿
const needsLoadedRecord = (id) => id === heldId.value && !isCollected(id)

function recordStateOf(id) {
  if (!needsLoadedRecord(id) || recordLoaded(id)) return null
  return recordFailedId.value === id ? 'failed' : 'loading'
}

watch(dialogOpen, (open) => {
  if (!open) forgetChangeError()
})

const answer = computed(() => {
  const id = askedId.value
  const tribe = reachedSpot.value?.tribe
  if (id === null || !tribe) return null
  const recordState = recordStateOf(id)
  const { kind, line } = familyAnswer({
    fishId: id,
    tribe,
    tribes: props.tribes,
    fishSpeech: props.fish_speech,
  })
  const ownTribe = tribe === props.character.tribe
  return {
    line,
    ownTribe,
    busy: changing.value || changeWaitSeconds.value > 0,
    notice: changeNotice.value,
    recordState,
    rows:
      kind === 'known' && recordState === null
        ? comparisonRows({
            my: myRecordOf(id),
            results: fishById.value.get(id)?.results,
            tribe,
            unknown: props.unknown_processing_method,
          })
        : null,
    // 「記下來」只給手上還沒記的魚：已在圖鑑、或自己部落已經有回答（「有回答」同驗收條件 3、6）都不出現
    canRecord:
      recordState === null &&
      ownTribe &&
      id === heldId.value &&
      !isCollected(id) &&
      !(recordLoaded(id) && hasOwnRecord()),
  }
})

// 「改成…」：把自己在自己部落那一題的記錄改成多數（同記錄視窗的寫入），寫入後重新拿資料
function changeToMajority({ question, value }) {
  if (changeWaitSeconds.value > 0) return
  changing.value = true
  changeError.value = null
  const round = changeRound
  router.post(
    `/island/tribes/${props.character.tribe}/fish/${askedId.value}/answers`,
    { question, value },
    {
      preserveState: true,
      preserveScroll: true,
      only: RECORD_RELOAD_ONLY,
      onError: (errors) => {
        if (round === changeRound) changeError.value = errors.value ?? errors.question ?? null
      },
      onFinish: () => (changing.value = false),
    }
  )
}

// 重新整理後手上的魚還沒收進圖鑑：先載入它的記錄，決定按鈕是「記下來」還是「收進圖鑑」
if (heldId.value !== null && !isCollected(heldId.value)) {
  loadRecord(heldId.value)
}

function toggleDialog() {
  if (currentSpot.value) {
    dialogOpen.value = !dialogOpen.value
  } else if (reachedBeach.value !== null) {
    if (dialogOpen.value) {
      dialogOpen.value = false
    } else {
      startCast()
    }
  }
}

// 電腦按空白鍵開對話框（規格修訂 2）；開著時是下一句、最後一句再按就關掉（#216 規格修訂 1）。
// 有提示時不讓空白鍵捲動網頁，沒有提示時照瀏覽器原本的行為。
// 焦點在對話框或細節視窗裡時不攔，空白鍵照那顆按鈕的行為（#216）
function focusInDialog() {
  return Boolean(document.activeElement?.closest?.('[data-island-dialog], [role="dialog"]'))
}

function onKeydown(event) {
  if (event.key === ' ' && (currentSpot.value || reachedBeach.value !== null) && !focusInDialog()) {
    event.preventDefault()
    if (dialogOpen.value) {
      spotPrompt.value.next()
    } else {
      toggleDialog()
    }
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('visibilitychange', stopCastWhenHidden)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('visibilitychange', stopCastWhenHidden)
})

function enterTribe(tribe) {
  currentTribe.value = tribe
  rememberLocation(tribe)
}
</script>
