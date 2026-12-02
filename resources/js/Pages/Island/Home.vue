<template>
  <Head title="魚島" />

  <!-- #238 全視窗：3D 畫面佔滿可見範圍，部落、網袋、圖鑑、說明都是疊在畫面上的圖示與視窗 -->
  <IslandLayout full>
    <div class="relative h-full">
      <IslandWorld
        ref="world"
        :tribe="currentTribe"
        :spots="spots"
        :crab-tappable="crabTappable"
        @tribe-change="enterTribe"
        @spot-change="reachSpot"
        @member-tap="toggleDialog"
        @beach-change="reachBeach"
        @cast-bite="onCastBite"
        @cast-no-bite="onCastNoBite"
        @cast-late="onCastLate"
        @cast-cancel="abandonCast"
        @fishing-spot-change="enterFishingSpot"
        @uncle-change="reachUncle"
        @uncle-tap="talkToUncle"
        @crab-change="reachCrab"
        @crab-tap="grabCrab"
      />
      <!-- #241 報讀軟體念的短提示（抓到寄居蟹等）；一直都在，內容改變才會念 -->
      <p data-testid="island-announcer" class="sr-only" aria-live="polite">{{ announcement }}</p>
      <!-- #290 離開角色時發現已經換過了（另一個分頁換的）：導回來後告知 -->
      <p
        v-if="flash?.info"
        role="status"
        data-testid="flash-info"
        class="absolute left-3 top-3 z-10 max-w-[60%] rounded-island bg-white p-3 text-elder-body font-bold shadow"
      >
        {{ flash.info }}
      </p>
      <IslandSpotPrompt
        ref="spotPrompt"
        :spot="currentSpot"
        :open="dialogOpen"
        :speaker="character.name"
        :touch="isTouch"
        :tribe="reachedSpot?.tribe ?? currentTribe"
        :fish="currentSpotFish"
        :asked="askedSpotFish"
        :collection-total="liveCollectionCount"
        :heard="currentHeard"
        :tribes="tribes"
        :result-options="result_options"
        :unknown-processing-method="unknown_processing_method"
        :answer="answer"
        :beach="reachedBeach !== null && !currentSpot"
        :beach-name="reachedBeach?.name"
        :bite="biting"
        :reeling="reeling"
        :beach-result="beachResult"
        :caught="caught"
        :beach-actions="beachActions"
        :beach-notice="beachNotice"
        :catch-notice="catchNotice"
        :net-full="netFull"
        :net-emptied="netEmptied"
        :asked-written="askedWritten"
        :write-status="writeStatus"
        :uncle-near="uncleNear !== null"
        :uncle-talk="uncleTalk"
        :crab="showsCrab"
        :bait="bait"
        @activate="toggleDialog"
        @grab="grabCrab"
        @hook="hook"
        @reel-end="onReelEnd"
        @reel-zone="announce"
        @ask="markHeard"
        @answered="askFamily"
        @retry-family="askFamily(askedId)"
        @leave-answer="cancelFamily"
        @beach-action="onBeachAction"
        @change="changeToMajority"
        @record="showRecord(askedId)"
        @write="writeFirst"
        @write-cancel="cancelWrite"
      >
        <template #above>
          <p
            data-testid="osm-credit"
            class="self-end rounded bg-white/70 px-1 text-xs text-island-ink"
          >
            {{ OSM_CREDIT }}
          </p>
        </template>
      </IslandSpotPrompt>
      <IslandHud
        :net-count="hudNetCount"
        :net-capacity="NET_CAPACITY"
        :collection-count="collection.length"
        :prompting="prompting"
        :help-open="overlay === 'help'"
        :flight="flight"
        :is-guest="character.is_guest"
        :character-id="character_id"
        :sound-on="sound.enabled.value"
        :sound-covered="recordTarget !== null || overlay !== null"
        @toggle-sound="sound.toggle"
        @open-net="overlay = 'net'"
        @open-collection="openCollection(null)"
        @open-help="overlay = 'help'"
        @close-help="overlay = null"
        @flight-end="endFlight"
      />
    </div>
    <IslandNetPanel
      v-if="overlay === 'net'"
      :fish="netFish"
      :unknown="netUnknown"
      :unreadable="NET_UNREADABLE"
      :capacity="NET_CAPACITY"
      :can-release="atFishingSpot"
      :busy="netBusy"
      :notice="netNoticeText"
      @release="releaseFromNet"
      @close="overlay = null"
    />

    <IslandRecordPanel
      v-if="recordFish"
      :fish="recordFish"
      :tribe="character.tribe"
      :number="collectedNumberOf(recordTarget)"
      :questions="recordFishId === recordTarget ? record_questions : null"
      :name-max-length="name_max_length"
      :reload-only="RECORD_RELOAD_ONLY"
      :load-failed="recordFailedId === recordTarget"
      @retry="loadRecord(recordTarget)"
      @close="closeRecord"
      @saved="sound.play('note')"
    />
    <IslandCollection
      v-if="overlay === 'collection'"
      :collection="collection"
      :fish-by-id="fishById"
      :character-name="character.name"
      :tribe="character.tribe"
      :unknown-answer="unknown_processing_method"
      :initial-fish-id="collectionStartId"
      @close="overlay = null"
      @edit="editFromCollection"
    />
  </IslandLayout>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Head, router } from '@inertiajs/vue3'
import IslandLayout from '@/Layouts/IslandLayout.vue'
import IslandWorld from '@/Components/Island/IslandWorld.vue'
import IslandSpotPrompt from '@/Components/Island/IslandSpotPrompt.vue'
import IslandRecordPanel from '@/Components/Island/IslandRecordPanel.vue'
import IslandCollection from '@/Components/Island/IslandCollection.vue'
import IslandHud from '@/Components/Island/IslandHud.vue'
import IslandNetPanel from '@/Components/Island/IslandNetPanel.vue'
import { OSM_CREDIT } from '@/constants/island'
import { pickFish } from '@/island3d/heldFish'
import { comparisonRows, FAMILY_FAILED, FAMILY_LOADING } from '@/island3d/fishTalk'
import { isRecordComplete } from '@/Components/Island/IslandPuzzlePhoto.vue'
import { useRateLimitCountdown } from '@/composables/useRateLimitCountdown'
import { useIslandSound } from '@/composables/useIslandSound'

const props = defineProps({
  character: { type: Object, required: true },
  // 共用的一次性提示（HandleInertiaRequests）
  flash: { type: Object, default: () => ({}) },
  tribes: { type: Array, required: true },
  current_tribe: { type: String, required: true },
  // 每個部落 12 個地點（3 戶 × 4 件）的名稱、稱呼、問好語（#201）
  spots: { type: Object, required: true },
  // #216：每條魚一次（編號、照片、魚名、各部落結果人數）
  island_fish: { type: Array, required: true },
  result_options: { type: Object, required: true },
  unknown_processing_method: { type: String, required: true },
  // #232：角色編號、圖鑑、每個部落每條魚家人說的話、記錄視窗的三題（延後載入）
  character_id: { type: Number, required: true },
  collection: { type: Array, required: true },
  // #243 網袋：魚編號，依放進的時間
  net: { type: Array, required: true },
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
// #253 可以問的魚：只列網袋的魚（同一條只列一次，依第一次放進的順序，不列圖鑑）；
// has_detail 是這一戶所在部落有沒有說法（給「誰說的？」）；#247 net_count 是這條在網袋的格數（照片列「網袋 ×K」）
const spotFishOf = (id) => ({
  ...fishById.value.get(id),
  has_detail: props.fish_speech[reachedSpot.value?.tribe]?.[id]?.has_detail === true,
  netted: inNet(id),
  net_count: netCountOf(id),
})
const currentSpotFish = computed(() =>
  props.net
    .filter((id, index, all) => all.indexOf(id) === index && fishById.value.has(id))
    .map(spotFishOf)
)
// 被問的那條魚：拿出最後一格後它不在網袋了，這一次回答的照片與按鈕還是要有（#253 AC 1）
const askedSpotFish = computed(() =>
  askedId.value !== null && fishById.value.has(askedId.value) ? spotFishOf(askedId.value) : null
)
// 圖鑑裡未軟刪除的魚有幾條（家人問「去過海邊了嗎」時，網袋空了依它回答，#253 AC 2）
const liveCollectionCount = computed(
  () => props.collection.filter((entry) => fishById.value.has(entry.fish_id)).length
)

// 「聽過了」只記在這次打開的頁面，依部落分開
const heardByTribe = ref({})
const currentHeard = computed(() => new Set(heardByTribe.value[reachedSpot.value?.tribe] ?? []))

function markHeard(id) {
  askedId.value = id
  writeStatus.value = null
  forgetChangeError()
  askRound += 1
  family.value = null
  // 每次問答重新開始：只有這次拿出確定成功、網袋空了才接「網袋空了」（#247 AC 8）
  netEmptied.value = false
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

// #243 問家人後網袋變空：家人接著說網袋空了（#247 AC 8：回答時拿出確定成功、取回的網袋是空的）
const netEmptied = ref(false)

// ── 海邊找魚（#232）、帶回去與網袋（#243、#247）──
const reachedBeach = ref(null)
const NET_CAPACITY = 3
// 寫入網袋後重新拿的資料（質疑 4：數字與「釣魚」按鈕依取回的清單）
const NET_RELOAD_ONLY = ['net', 'collection']
const NET_UNREADABLE = '讀不到網袋，請稍後再試'
const NOT_NETTED = '沒放進去，再按一次'
// #247 AC 6a：同一條魚可以有好幾格、別的分頁也可能同時在動，結果不知道時不推測成敗
const NET_UNSURE_PUT = '不確定有沒有放進網袋，請看網袋的格數'
const NET_UNSURE_TAKE = '不確定有沒有拿出來，請看網袋的格數'
// 選了之後接著說的話（#247 AC 5；規格修訂 1 起是玩家自己說）；網袋滿了那句再找叔叔聊時叔叔也說
const NETTED_LINE = '放進網袋了，帶回去問家裡的人。'
const NET_FULL_LINE = '網袋滿了，帶回部落問問看吧。'
const RELEASED_LINE = '放回去讓牠長大。'
// 網袋一格一筆（同一條魚可以出現好幾次）；軟刪除的魚不在 island_fish，不列、不算
const netFish = computed(() =>
  props.net.filter((id) => fishById.value.has(id)).map((id) => fishById.value.get(id))
)
const netCountOf = (id) => netFish.value.filter((fish) => fish.id === id).length
const inNet = (id) => netCountOf(id) > 0
// 重新取網袋失敗：不知道網袋裡有什麼，不顯示數字、不當成空袋；容量由伺服器把關（AC 6a）
const netUnknown = ref(false)
const netFull = computed(() => !netUnknown.value && netFish.value.length >= NET_CAPACITY)
// 海邊對話框的內容 { key, id, result }：id 是釣起的魚（沒有任何魚時為 null）；
// result 是選了之後接著說的幾句。key 每次換內容就加一，對話框依它從第一句重來
const caughtResult = ref(null)
let caughtKey = 0
const caught = computed(() => {
  const result = caughtResult.value
  if (result === null) return null
  return {
    key: result.key,
    fish: fishById.value.get(result.id) ?? null,
    result: result.result ?? null,
  }
})
const showCaught = (result) => {
  caughtResult.value = { key: ++caughtKey, ...result }
  beachNoticeText.value = null
}
// 正在送「帶回去」；送出的結果（AC 6a）顯示在「這條要帶回去嗎？」下面
const netting = ref(false)
// 「帶回去」的回應還沒回來（#249）
const netPosting = ref(false)
const beachNoticeText = ref(null)
const recordFishId = ref(null)
const collectedNumberOf = (id) =>
  props.collection.find((entry) => entry.fish_id === id)?.number ?? null

// ── #247 釣起那一刻記進圖鑑（AC 1、5）──
// 這一次釣起的寫入狀態 { serial, id, status, message, limited }；serial 每釣起一條加一，晚回來的結果只算原本那一條。
// status：sending 送出中、new 這次記進、known 依圖鑑清單（原本就有，或結果不知道後重新取）、failed 確定沒記進、hidden 不顯示
const NOT_COLLECTED = '沒記進圖鑑'
const COLLECTION_RELOAD_ONLY = ['collection']
const catchEntry = ref(null)
let catchSerial = 0
const catchNotice = computed(() => {
  const entry = catchEntry.value
  if (!entry || entry.id !== caughtResult.value?.id) return null
  const number = collectedNumberOf(entry.id)
  if (entry.status === 'new') return number === null ? null : `記進圖鑑了（第 ${number} 條）`
  if (entry.status === 'known') return number === null ? NOT_COLLECTED : `圖鑑第 ${number} 條`
  if (entry.status !== 'failed') return null
  if (entry.limited) {
    return waitSeconds.value > 0
      ? `${NOT_COLLECTED}：${rateLimitText(waitSeconds.value)}`
      : NOT_COLLECTED
  }
  return entry.message ? `${NOT_COLLECTED}：${entry.message}` : NOT_COLLECTED
})
const catchLimited = computed(() => catchNotice.value !== null && catchEntry.value.limited === true)

// 只重新取圖鑑；done(ok) 在回來後呼叫
function reloadCollection(done) {
  let ok = false
  router.reload({
    only: COLLECTION_RELOAD_ONLY,
    preserveState: true,
    preserveScroll: true,
    onSuccess: () => (ok = true),
    onFinish: () => done(ok),
  })
}

// 這一頁原本的圖鑑就有這條時不送；被拒、被限流確定沒記進；其餘（逾時、網路中斷、伺服器錯誤）重新取圖鑑，
// 依取回的清單寫「圖鑑第 N 條」或「沒記進圖鑑」，重新取也失敗就不顯示（質疑 4）。
// async：不被接著按的「帶回去」中斷（Inertia 的一般寫入一次只走一個）
function collectCatch(id) {
  const serial = ++catchSerial
  if (collectedNumberOf(id) !== null) {
    catchEntry.value = { serial, id, status: 'known' }
    return
  }
  catchEntry.value = { serial, id, status: 'sending' }
  const settle = (result) => {
    if (catchEntry.value?.serial === serial) catchEntry.value = { serial, id, ...result }
  }
  let outcome = null
  router.post(
    `/island/collection/${id}`,
    {},
    {
      async: true,
      preserveState: true,
      preserveScroll: true,
      only: COLLECTION_RELOAD_ONLY,
      onSuccess: () => (outcome = { status: 'new' }),
      onError: (errors) => (outcome = { status: 'failed', message: errors.fish ?? null }),
      onFinish: () => {
        if (outcome !== null) settle(outcome)
        else if (waitSeconds.value > 0) settle({ status: 'failed', limited: true })
        else reloadCollection((ok) => settle({ status: ok ? 'known' : 'hidden' }))
      },
    }
  )
}

// 「這條要帶回去嗎？」的按鈕：不論在不在圖鑑、在不在網袋都是這兩個（AC 5）。
// 「帶回去」只在送出中、或它自己被限流的倒數期間停用（#243 AC 6a）；釣起時的圖鑑寫入被限流不停用（AC 5）。
// 「放回海裡」只在「帶回去」送出、回應還沒回來時停用，免得回應蓋掉放回去的話（#249）；
// 回應回來後重新取網袋的期間不停用（只會補提示，不會蓋掉）
const beachActions = computed(() => {
  const fish = caught.value?.fish
  if (!fish || caught.value.result) return null
  const busy = netting.value || (beachLimited.value && waitSeconds.value > 0)
  return [
    { key: 'net', label: '帶回去', disabled: busy },
    { key: 'release', label: '放回海裡', disabled: netPosting.value },
  ]
})

// spot：走到的釣點 { tribe, name }，離開水邊是 null（#233）；#241 結果提示在離開水邊時消失
function reachBeach(spot) {
  reachedBeach.value = spot
  beachResult.value = null
  if (spot === null) {
    abandonCast()
  }
  if (!currentSpot.value) {
    dialogOpen.value = false
  }
}

// #233 在釣點的水邊甩竿：叫 3D 畫面甩竿。#241 起：浮標沉下（cast-bite）時橫條換成「有魚上鉤了！」＋「拉竿」，
// 1.5 秒內拉竿進入拉線（reeling），拉線釣到才打開找到魚的對話框；沒魚咬（cast-no-bite）、
// 太慢（cast-late）、拉線失敗顯示一次性的結果提示（beachResult）。
// 被取消（cast-cancel）、離開水邊、分頁切到背景後就不打開（AC 13）
const world = ref(null)
// #296 拋竿、魚上鉤、釣起來、寫進筆記的聲音與海浪
const sound = useIslandSound()
const casting = ref(false)
const biting = ref(false)
const reeling = ref(false)
const beachResult = ref(null)
const EATEN = '寄居蟹被吃掉了，再抓一隻試試'
const RESULTS = {
  nobite: { title: '沒有魚來咬', hint: '寄居蟹還在，再甩一次' },
  late: { title: '魚跑掉了', hint: EATEN },
  snapped: { title: '線斷了，魚跑掉了', hint: EATEN },
  slipped: { title: '魚脫鉤跑掉了', hint: EATEN },
}
const BITE_ANNOUNCE = '有魚上鉤了，按拉竿'
const REEL_ANNOUNCE = '拉線，按住收線，讓力道停在剛好'

function stopCast() {
  casting.value = false
  biting.value = false
  reeling.value = false
}
function startCast() {
  beachResult.value = null
  casting.value = true
  sound.play('cast')
  world.value?.cast()
}
// 甩竿中被取消（離開水邊、切到背景）：已經有魚咬（拉竿倒數或拉線中）時餌用掉、拉線中的收線；還沒有魚咬時餌留著
function abandonCast() {
  if (biting.value || reeling.value) bait.value = false
  if (reeling.value) world.value?.endCast()
  stopCast()
}
// 顯示結果提示：報讀念標題與說明，焦點移到按鈕（不能按時移到橫條）（AC 15）
async function showResult(result) {
  beachResult.value = result
  announce(`${result.title}。${result.hint}`)
  await nextTick()
  spotPrompt.value?.focusCast()
}
// 浮標沉下：叔叔的對話框開著就關掉，讓「拉竿」看得到；焦點移到「拉竿」
async function onCastBite() {
  if (!casting.value) return
  biting.value = true
  sound.play('bite')
  if (uncleTalk.value !== null) dialogOpen.value = false
  announce(BITE_ANNOUNCE)
  await nextTick()
  spotPrompt.value?.focusHook()
}
function onCastNoBite() {
  if (!casting.value) return
  stopCast()
  showResult(RESULTS.nobite)
}
function onCastLate() {
  if (!casting.value) return
  stopCast()
  bait.value = false
  showResult(RESULTS.late)
}
// 拉竿：3D 畫面說拉得到（1.5 秒內）才進入拉線；焦點由拉線面板移到「按住收線」
function hook() {
  if (!biting.value || !world.value?.hook()) return
  biting.value = false
  reeling.value = true
  announce(REEL_ANNOUNCE)
}
// 拉線結束：收線、餌用掉；釣到就打開找到魚的對話框，失敗顯示結果提示
function onReelEnd(result) {
  if (!reeling.value) return
  world.value?.endCast()
  stopCast()
  bait.value = false
  if (result === 'caught') {
    sound.play('caught')
    catchFish()
  } else showResult(RESULTS[result])
}
// #243 甩竿中點叔叔聊天的話，釣到時換成找到魚的對話（找到魚優先）
function catchFish() {
  if (reachedBeach.value === null || currentSpot.value) return
  uncleTalk.value = null
  openBeach()
  dialogOpen.value = true
}
function stopCastWhenHidden() {
  if (document.hidden) abandonCast()
}

// 載入這條魚自己部落的三題（記錄視窗用）；載入失敗（沒拿到這條魚的資料）時記下 recordFailedId
const recordFailedId = ref(null)
// done(ok) 在回來後呼叫：ok 是這一次有取到（不是沿用先前取過的）
function loadRecord(id, done = () => {}) {
  recordFailedId.value = null
  let loaded = false
  router.reload({
    only: ['record_questions'],
    data: { record_fish: id },
    preserveState: true,
    preserveScroll: true,
    onSuccess: () => {
      recordFishId.value = id
      loaded = true
    },
    onFinish: () => {
      if (recordFishId.value !== id) recordFailedId.value = id
      done(loaded)
    },
  })
}

// 每次甩竿都釣一條新的：上一條還沒選就當成放回海裡（#243 AC 4）；照片出現時記進圖鑑（#247 AC 5）
// #297 依釣起來這一刻的台灣時間與釣點的部落抽
function openBeach() {
  beachLimited.value = false
  const id = pickFish({ fish: props.island_fish, tribe: reachedBeach.value.tribe, now: new Date() })
  showCaught({ id })
  if (id !== null) collectCatch(id)
}

function onBeachAction(key) {
  const id = caught.value.fish.id
  if (key === 'net') putInNet(id)
  else showCaught({ id, result: [RELEASED_LINE] })
}

// 重新向伺服器取網袋與圖鑑；done(ok) 在回來後呼叫。取不到時網袋當成不知道（AC 6a）
function reloadNet(done) {
  let ok = false
  router.reload({
    only: NET_RELOAD_ONLY,
    preserveState: true,
    preserveScroll: true,
    onSuccess: () => (ok = true),
    onFinish: () => {
      netUnknown.value = !ok
      done(ok)
    },
  })
}

// 送出的結果（AC 6a）：成功或被拒（驗證錯誤）時回應已帶回網袋與圖鑑；
// 其餘（被限流、逾時、網路中斷、伺服器錯誤）回應沒帶清單，重新取網袋與圖鑑，依實際狀態決定
// （被限流確定沒寫入，但別的分頁可能改過網袋）。
// onFinish 收到 'done' 成功、{ rejected } 被拒、{ reloaded, limited } 重新取完（取得到沒有、是不是被限流）；
// onResponse（可省略）在送出的回應回來、還沒重新取之前呼叫
function writeNet(method, id, onFinish, onResponse = () => {}) {
  let outcome = null
  const options = {
    preserveState: true,
    preserveScroll: true,
    only: NET_RELOAD_ONLY,
    onSuccess: () => (outcome = 'done'),
    onError: (errors) => (outcome = { rejected: errors.fish ?? null }),
    onFinish: () => {
      onResponse()
      if (outcome === null) {
        const limited = waitSeconds.value > 0
        reloadNet((ok) => onFinish({ reloaded: ok, limited }))
        return
      }
      netUnknown.value = false
      onFinish(outcome)
    },
  }
  const url = `/island/net/${id}`
  if (method === 'post') router.post(url, {}, options)
  else router.delete(url, options)
}

// 「帶回去」：確定放進後自己接著說，網袋滿了再多一句（AC 5）；被限流只顯示倒數；
// 結果不知道時照取回的清單顯示、另寫「不確定…」，自己不接話、不自動重送（AC 6a）
// #238 AC 5：帶回去送出時圖示停在送出前的格數；確定放進就讓照片飛進網袋，到達（flight-end）才換成實際格數；
// 其他結果（被拒、限流、不知道）直接換成實際格數，不飛
const liveNetCount = computed(() => (netUnknown.value ? null : netFish.value.length))
const heldNetCount = ref(undefined)
const hudNetCount = computed(() =>
  heldNetCount.value === undefined ? liveNetCount.value : heldNetCount.value
)
const flight = ref(null)
let flightKey = 0

// 起點：帶回去那一刻對話框裡魚照片的中心；找不到時用對話框中心
function flightStart() {
  const dialogBox = document.querySelector('[data-testid="spot-dialog"]')
  const photo = dialogBox?.querySelector('[data-testid="found-photo"]')
  const rect = (photo ?? dialogBox)?.getBoundingClientRect()
  if (!rect) return { x: window.innerWidth / 2, y: window.innerHeight / 2 }
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
}

function endFlight() {
  flight.value = null
  heldNetCount.value = undefined
}

function putInNet(id) {
  const from = flightStart()
  heldNetCount.value = hudNetCount.value
  netting.value = true
  netPosting.value = true
  beachNoticeText.value = null
  beachLimited.value = false
  writeNet(
    'post',
    id,
    (outcome) => {
      netting.value = false
      beachLimited.value = outcome.limited === true
      if (outcome === 'done') {
        flightKey += 1
        flight.value = { key: flightKey, src: fishById.value.get(id)?.image_url, from }
        showCaught({ id, result: netFull.value ? [NETTED_LINE, NET_FULL_LINE] : [NETTED_LINE] })
        return
      }
      heldNetCount.value = undefined
      if ('rejected' in outcome) {
        showCaught({ id, result: [outcome.rejected ?? NOT_NETTED] })
      } else if (!outcome.limited) {
        beachNoticeText.value = outcome.reloaded ? NET_UNSURE_PUT : NET_UNREADABLE
      }
    },
    () => (netPosting.value = false)
  )
}

// 資訊區每一格的「放回海裡」：伺服器拿出這條魚最早放進的一格（#247 AC 3、6）
const netBusy = ref(false)
const netNotice = ref(null)
// 放回海裡被限流：不論重新取的結果，倒數都要顯示（AC 6a）
const netLimited = ref(false)
const netNoticeText = computed(() => {
  if (netLimited.value && waitSeconds.value > 0) return rateLimitText(waitSeconds.value)
  return netNotice.value
})
function releaseFromNet(id) {
  netBusy.value = true
  netNotice.value = null
  netLimited.value = false
  writeNet('delete', id, (outcome) => {
    netBusy.value = false
    netLimited.value = outcome.limited === true
    if (outcome.reloaded && !outcome.limited) netNotice.value = NET_UNSURE_TAKE
  })
}

// 「這條要帶回去嗎？」與選了之後的話下面的提示：被限流時是倒數；
// 釣起時的圖鑑寫入被限流時倒數已寫在照片下一行，這裡不重複（帶回去被限流仍顯示）
const beachLimited = ref(false)
const beachNotice = computed(() => {
  const waiting = caught.value?.result === null && !catchLimited.value
  if (waitSeconds.value > 0 && (waiting || beachLimited.value)) {
    return rateLimitText(waitSeconds.value)
  }
  return beachNoticeText.value
})
const rateLimitText = (seconds) => `送出太多次了，請等 ${seconds} 秒再試`

// ── 釣魚的叔叔（#243 AC 10、11）──
// 第一次走進任何一個釣點格時自動打開教規矩；之後走進釣點格只在叔叔頭上冒短話，在叔叔旁邊按空白鍵或點他才聊
// #241 AC 14：第一次教四段釣法（抓餌、甩竿、拉竿、拉線）；再聊說四段的重點
const UNCLE_INTRO = [
  '釣魚要先有餌。沙灘上在爬的小影子是寄居蟹，抓一隻來。',
  '有餌了，走到水邊按『釣魚』把線甩出去。',
  '浮標沉下去就快按『拉竿』，慢了魚就跑了。',
  '拉線時讓黑線停在綠色，太緊線會斷，太鬆魚會跑。',
]
const UNCLE_RULES = '先抓寄居蟹當餌，到水邊按『釣魚』；浮標沉下快按『拉竿』，拉線時讓黑線停在綠色。'
// 「已教過」依角色分開存在這台瀏覽器
const uncleTaughtKey = `island.uncleTaught.${props.character_id}`
// 在第幾格的叔叔旁邊（不在水邊）；叔叔對話框的內容 { key, lines }（沒在跟叔叔說話為 null），key 每次打開加一
const uncleNear = ref(null)
const uncleTalk = ref(null)
let uncleTalkKey = 0

// 讀不到瀏覽器儲存時當成已教過（質疑 6）
function uncleTaught() {
  try {
    return window.localStorage.getItem(uncleTaughtKey) !== null
  } catch {
    return true
  }
}

// 記下已教過；寫不進去回傳 false（當成已教過、不自動打開）
function rememberUncleTaught() {
  try {
    window.localStorage.setItem(uncleTaughtKey, '1')
    return true
  } catch {
    return false
  }
}

function openUncleTalk(lines) {
  uncleTalk.value = { key: ++uncleTalkKey, lines }
  dialogOpen.value = true
}

function closeUncleTalk() {
  if (uncleTalk.value !== null) dialogOpen.value = false
}

// 走進釣點格（第幾格）或離開（null）：第一次自動打開的那一刻就記下已教過（中途關掉或走開也算）
// #238 規格修訂 1：人在港灣的釣點格裡（網袋視窗的「放回海裡」只在這裡出現）
// #241 AC 8：走出這個釣點格（或直接走進另一格），手上的寄居蟹就沒了
const atFishingSpot = ref(false)
function enterFishingSpot(index) {
  atFishingSpot.value = index !== null
  // #296 規格修訂 2：釣點格裡是海浪，離開回到部落的背景聲
  sound.setPlace(atFishingSpot.value ? 'sea' : 'village')
  bait.value = false
  if (index === null) {
    world.value?.showUncleLine(null)
    closeUncleTalk()
  } else if (!uncleTaught() && rememberUncleTaught()) {
    world.value?.showUncleLine(null)
    openUncleTalk(UNCLE_INTRO)
  } else {
    world.value?.showUncleLine(index)
  }
}

// 走到叔叔旁邊（第幾格）或走開（null）；走開時跟叔叔的對話框關掉
function reachUncle(index) {
  uncleNear.value = index
  if (index === null) closeUncleTalk()
}

// 再找叔叔聊：網袋沒滿說規矩、滿了叫你回部落；開著時再點一下就關掉
function talkToUncle() {
  if (uncleNear.value === null) return
  if (dialogOpen.value) {
    dialogOpen.value = false
  } else {
    openUncleTalk([netFull.value ? NET_FULL_LINE : UNCLE_RULES])
  }
}

watch(dialogOpen, (open) => {
  if (!open) uncleTalk.value = null
})

// ── #241 寄居蟹與餌 ──
// 手上有沒有一隻寄居蟹當餌：只在這一頁的記憶體裡（不存伺服器、不存瀏覽器），重新整理、換角色就沒了（AC 7）
const bait = ref(false)
// 3D 畫面回報走到釣點格寄居蟹旁邊（2 以內）
const crabNear = ref(false)
const GRABBED = '抓到一隻寄居蟹'
const announcement = ref('')

// 寄居蟹橫條的優先序（AC 6）：甩竿中不顯示；沒有餌時優先於水邊與叔叔；有餌時水邊優先。
// 水邊的結果提示（沒魚咬、魚跑掉）顯示時也是水邊優先，失敗原因不被蓋住（宮城第 2 步審查 1）
const crabBesideBeachResult = computed(
  () => crabNear.value && reachedBeach.value !== null && beachResult.value !== null
)
const showsCrab = computed(
  () =>
    crabNear.value &&
    !currentSpot.value &&
    !casting.value &&
    !(bait.value && reachedBeach.value !== null) &&
    !crabBesideBeachResult.value
)
// 點旁邊那隻抓得到（AC 6：旁邊那一隻且沒有餌）：寄居蟹橫條上、或結果提示蓋過寄居蟹橫條時，沒在甩竿、沒有家人
const crabGrabbable = computed(
  () =>
    (showsCrab.value || crabBesideBeachResult.value) &&
    !casting.value &&
    !currentSpot.value &&
    !bait.value
)
// 點寄居蟹只有在它是旁邊那一隻、抓得到、對話框沒開時才抓
const crabTappable = computed(() => crabGrabbable.value && !dialogOpen.value)

function reachCrab(near) {
  crabNear.value = near
}

// 報讀：先清空再換上，同一句連續兩次也會念
async function announce(text) {
  announcement.value = ''
  await nextTick()
  announcement.value = text
}

// 抓旁邊那一隻：3D 畫面抓得到才有餌（剛好重新分配不見了就沒有）；在水邊時焦點移到「釣魚」（AC 15）
async function grabCrab() {
  if (bait.value || !world.value?.grabCrab()) return
  bait.value = true
  beachResult.value = null
  announce(GRABBED)
  await nextTick()
  if (reachedBeach.value !== null) spotPrompt.value?.focusCast()
}

// ── 記錄視窗與圖鑑（#232）──
// 寫入記錄後重新拿的資料：對話框、細節視窗、圖鑑都用新的（#247 記錄不再動網袋）
const RECORD_RELOAD_ONLY = ['record_questions', 'island_fish', 'fish_speech', 'collection']
const recordTarget = ref(null)
// #238 疊在畫面上的視窗：'net' 網袋、'collection' 圖鑑、'help' 說明，一次只開一個；都沒開時為 null
const overlay = ref(null)
const recordFish = computed(() => fishById.value.get(recordTarget.value) ?? null)
const isCollected = (id) => collectedNumberOf(id) !== null
const recordLoaded = (id) => recordFishId.value === id

function openRecord(id) {
  dialogOpen.value = false
  showRecord(id)
}

// 從家人的回答打開時，記錄視窗蓋在對話框上，對話框不關
function showRecord(id) {
  recordTarget.value = id
  if (!recordLoaded(id)) loadRecord(id)
}

// #239 從圖鑑打開的記錄：關掉後回到圖鑑那條魚的細節（null＝不是從圖鑑打開）
const recordFromCollection = ref(null)
// #239 圖鑑打開時直接看哪條魚的細節（null＝看格子）
const collectionStartId = ref(null)

function openCollection(fishId) {
  collectionStartId.value = fishId
  overlay.value = 'collection'
}

function closeRecord() {
  recordTarget.value = null
  if (writeStatus.value === 'writing') checkWritten(() => {})
  const back = recordFromCollection.value
  recordFromCollection.value = null
  if (back !== null) openCollection(back)
}

function editFromCollection(id) {
  overlay.value = null
  openRecord(id)
  recordFromCollection.value = id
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
// 限流倒數：魚島的寫入共用同一個限流，「改成…」、網袋、圖鑑都看這一個
const { waitSeconds } = useRateLimitCountdown()
// 回答時拿出被限流：倒數已寫在「沒從網袋拿出來」那一行，這裡不重複
const changeNotice = computed(() => {
  if (waitSeconds.value > 0 && !familyNetLimited.value) return rateLimitText(waitSeconds.value)
  return changeError.value
})
// 自己部落這條魚的記錄：用圖鑑的（#247 網袋的魚一定在圖鑑）；不在圖鑑當成沒記
const myRecordOf = (id) => props.collection.find((item) => item.fish_id === id)?.my ?? {}
// #247 AC 9 回答下方的按鈕（任何部落，那條魚在圖鑑時）
const RECORD_FROM_ANSWER = '打開圖鑑寫'

watch(dialogOpen, (open) => {
  netEmptied.value = false
  if (!open) {
    writeStatus.value = null
    forgetChangeError()
    askRound += 1
    family.value = null
  }
})

// ── #247 問網袋裡的魚：家人的回答出現時拿出一格（AC 8）──
// 一次問答＝點一條魚、家人的回答出現；每換問一條或關掉對話框 askRound 加一，晚回來的結果只算原本那一次。
// familyNet { round, text, limited }：確定沒拿出（被拒、被限流）或結果不知道時回答下方那一行
const NOT_TAKEN = '沒從網袋拿出來'
let askRound = 0
const familyNet = ref(null)
const familyNetNotice = computed(() => {
  const entry = familyNet.value
  if (!entry || entry.round !== askRound) return null
  if (!entry.limited) return entry.text
  return waitSeconds.value > 0 ? `${NOT_TAKEN}：${rateLimitText(waitSeconds.value)}` : NOT_TAKEN
})
const familyNetLimited = computed(
  () => familyNetNotice.value !== null && familyNet.value.limited === true
)

// 不自動重送（質疑 2）；網袋確定空了才讓家人接「網袋空了」，結果不知道時不推測成敗（AC 6a）
function takeAfterAnswer(id) {
  if (!inNet(id)) return
  const round = askRound
  familyNet.value = null
  writeNet('delete', id, (outcome) => {
    if (round !== askRound) return
    if (outcome === 'done') {
      netEmptied.value = netFish.value.length === 0
    } else if ('rejected' in outcome) {
      familyNet.value = {
        round,
        text: outcome.rejected ? `${NOT_TAKEN}：${outcome.rejected}` : NOT_TAKEN,
      }
    } else if (outcome.limited) {
      familyNet.value = { round, limited: true }
    } else {
      familyNet.value = { round, text: outcome.reloaded ? NET_UNSURE_TAKE : NET_UNREADABLE }
    }
  })
}

// ── #285 家人的回答：進入回答步驟時向後端要這一條魚的回答（田調→玩家多數→回家問老人家）──
// family { id, status: loading｜failed｜done, data }；換問別條或關掉對話框就清掉，晚回來的回答以 askRound 判斷後丟掉。
// 成功才從網袋拿出一格（一次問答只拿一次）；載入中與失敗不拿，失敗後「再試一次」成功才拿
const family = ref(null)
function askFamily(id) {
  const tribe = reachedSpot.value?.tribe
  if (id === null || !tribe) return
  const round = askRound
  const stale = () => round !== askRound || family.value?.id !== id
  family.value = { id, status: 'loading', data: null }
  window.axios.get(`/island/tribes/${tribe}/fish/${id}/family`).then(
    ({ data }) => {
      if (stale()) return
      family.value = { id, status: 'done', data }
      takeAfterAnswer(id)
    },
    () => {
      if (!stale()) family.value = { id, status: 'failed', data: null }
    }
  )
}

// 離開回答步驟（問別條）：還沒回來的回答作廢，之後回來也不顯示、不拿網袋
function cancelFamily() {
  askRound += 1
  family.value = null
}

const answer = computed(() => {
  const id = askedId.value
  const tribe = reachedSpot.value?.tribe
  if (id === null || !tribe) return null
  const entry = family.value?.id === id ? family.value : null
  const done = entry?.status === 'done'
  return {
    line: done ? entry.data.line : entry?.status === 'failed' ? FAMILY_FAILED : FAMILY_LOADING,
    failed: entry?.status === 'failed',
    ownTribe: tribe === props.character.tribe,
    busy: changing.value || waitSeconds.value > 0,
    notice: changeNotice.value,
    rows: done ? comparisonRows({ my: myRecordOf(id), rows: entry.data.rows }) : null,
    recordLabel: isCollected(id) ? RECORD_FROM_ANSWER : null,
    netNotice: familyNetNotice.value,
  }
})

// ── #284 先記自己的才能問家人 ──
// 問的當下看圖鑑清單的記錄（舊資料只會少算已寫的，不會誤放行）；能不能回答以重新取的 record_questions 為準：
// 按「說說看」取一次、關掉記錄視窗再取一次。晚到的結果只算原本那一次問答（askRound）
const askedWritten = computed(() => isRecordComplete(myRecordOf(askedId.value)))
const writeStatus = ref(null)
const answersOf = (questions) => Object.fromEntries(questions.map((q) => [q.key, q.my_answer]))

function checkWritten(onIncomplete) {
  const id = askedId.value
  const round = askRound
  writeStatus.value = 'checking'
  loadRecord(id, (ok) => {
    if (round !== askRound) return
    const questions = props.record_questions
    if (!ok || !Array.isArray(questions)) {
      writeStatus.value = 'failed'
    } else if (isRecordComplete(answersOf(questions))) {
      writeStatus.value = null
      spotPrompt.value.goAnswer()
    } else {
      writeStatus.value = 'incomplete'
      onIncomplete()
    }
  })
}

// 按「問別條」離開這一步：還沒回來的重新取作廢（不必等點下一條魚）
function cancelWrite() {
  askRound += 1
  writeStatus.value = null
}

function writeFirst() {
  checkWritten(() => {
    writeStatus.value = 'writing'
    showRecord(askedId.value)
  })
}

// 「改成…」：把自己在自己部落那一題的記錄改成多數（同記錄視窗的寫入），寫入後重新拿資料
function changeToMajority({ question, value }) {
  if (waitSeconds.value > 0) return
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

// 空白鍵做目前橫條的主要按鈕（#241 AC 6）：寄居蟹橫條是抓（有餌時沒有按鈕、不做事）；
// 結果提示的「先抓寄居蟹當餌」不能按，空白鍵不做事（旁邊的寄居蟹用點的抓，宮城第 2 步再審）
function toggleDialog() {
  if (uncleTalk.value !== null) {
    dialogOpen.value = false
  } else if (currentSpot.value) {
    dialogOpen.value = !dialogOpen.value
  } else if (dialogOpen.value && (showsCrab.value || reachedBeach.value !== null)) {
    dialogOpen.value = false
  } else if (showsCrab.value) {
    grabCrab()
  } else if (reachedBeach.value !== null) {
    // 網袋滿了不甩竿（#243 AC 5）；沒有餌不甩竿（#241 AC 7）；有魚上鉤時是拉竿（#241 AC 10）
    if (biting.value) hook()
    else if (!netFull.value && bait.value) startCast()
  } else if (uncleNear.value !== null) {
    talkToUncle()
  }
}

// 電腦按空白鍵開對話框（規格修訂 2）；開著時是下一句、最後一句再按就關掉（#216 規格修訂 1）。
// 有提示時不讓空白鍵捲動網頁，沒有提示時照瀏覽器原本的行為。
// 焦點在對話框或細節視窗裡時不攔，空白鍵照那顆按鈕的行為（#216）
function focusInDialog() {
  return Boolean(document.activeElement?.closest?.('[data-island-dialog], [role="dialog"]'))
}
// #296 焦點在聲音開關時，空白鍵交給開關切換聲音
const focusOnSoundToggle = () => Boolean(document.activeElement?.closest?.('[data-island-sound]'))

// 有提示橫條或對話框（同 IslandSpotPrompt 的 active）：#238 起「？」隱藏、來源小字移到對話上方
const prompting = computed(
  () =>
    Boolean(currentSpot.value) ||
    showsCrab.value ||
    reachedBeach.value !== null ||
    uncleNear.value !== null ||
    uncleTalk.value !== null
)

// #243 記錄視窗開著時（蓋在家人對話框上）、#238 網袋視窗、圖鑑、說明視窗開著時，
// 空白鍵不操作底下的對話，照瀏覽器原本的行為
// #241 拉線中空白鍵由「按住收線」自己處理（按住、放開）
function onKeydown(event) {
  if (recordTarget.value !== null || overlay.value !== null || reeling.value) return
  if (event.key === ' ' && prompting.value && !focusInDialog() && !focusOnSoundToggle()) {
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
