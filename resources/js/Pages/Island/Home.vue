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
        @fishing-spot-change="enterFishingSpot"
        @uncle-change="reachUncle"
        @uncle-tap="talkToUncle"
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
        :beach-notice="beachNotice"
        :net-full="netFull"
        :net-emptied="netEmptied"
        :uncle-near="uncleNear !== null"
        :uncle-talk="uncleTalk"
        @activate="toggleDialog"
        @ask="markHeard"
        @beach-action="onBeachAction"
        @change="changeToMajority"
        @record="openRecordFromFamily(askedId)"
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
        <!-- #243 網袋：存在伺服器；點一條魚選它，選的那條下面是 #232 的記錄按鈕 -->
        <div data-testid="net">
          <dt class="text-elder-aux text-island-muted">
            {{ netUnknown ? '網袋' : `網袋 ${netFish.length} / ${NET_CAPACITY}` }}
          </dt>
          <dd class="text-elder-body font-bold">
            <template v-if="netUnknown">{{ NET_UNREADABLE }}</template>
            <template v-else-if="netFish.length === 0">網袋是空的，去海邊釣魚</template>
            <template v-else>
              <ul class="flex flex-wrap gap-3">
                <li
                  v-for="(fish, index) in netFish"
                  :key="fish.id"
                  data-testid="net-fish"
                  class="flex flex-col items-start gap-1"
                >
                  <button
                    type="button"
                    :aria-label="`網袋第 ${index + 1} 條魚`"
                    :aria-pressed="fish.id === selectedNetId"
                    class="rounded-island border-2"
                    :class="
                      fish.id === selectedNetId ? 'border-island-accent' : 'border-transparent'
                    "
                    @click="pickedNetId = fish.id"
                  >
                    <img
                      :src="fish.image_url"
                      alt=""
                      width="96"
                      height="72"
                      class="aspect-[4/3] w-24 rounded-island bg-island-line object-cover"
                    />
                  </button>
                  <button
                    type="button"
                    data-testid="net-release"
                    :disabled="netBusy"
                    :class="actionButton"
                    @click="releaseFromNet(fish.id)"
                  >
                    放回海裡
                  </button>
                </li>
              </ul>
              <div class="mt-2 flex items-center gap-3">
                <span v-if="selectedFailed" class="text-elder-aux">讀不到你的記錄</span>
                <button
                  type="button"
                  data-testid="net-record"
                  :disabled="selectedLoading"
                  :class="actionButton"
                  @click="selectedFailed ? loadRecord(selectedNetId) : openRecord(selectedNetId)"
                >
                  {{ selectedActionLabel }}
                </button>
              </div>
            </template>
            <p
              v-if="netNoticeText"
              role="alert"
              class="mt-2 text-elder-body font-bold text-red-700"
            >
              {{ netNoticeText }}
            </p>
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
      @close="closeRecord"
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
import { pickFish } from '@/island3d/heldFish'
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
// #232 可以問的魚：#243 起網袋的魚排前面、接著圖鑑依編號（同一條只列一次）；
// has_detail 是這一戶所在部落有沒有說法（給「誰說的？」）
const currentSpotFish = computed(() => {
  const tribe = reachedSpot.value?.tribe
  const ids = [...props.net, ...props.collection.map((entry) => entry.fish_id)].filter(
    (id, index, all) => all.indexOf(id) === index
  )
  return ids
    .filter((id) => fishById.value.has(id))
    .map((id) => ({
      ...fishById.value.get(id),
      has_detail: props.fish_speech[tribe]?.[id]?.has_detail === true,
      netted: inNet(id),
    }))
})

// 「聽過了」只記在這次打開的頁面，依部落分開
const heardByTribe = ref({})
const currentHeard = computed(() => new Set(heardByTribe.value[reachedSpot.value?.tribe] ?? []))

function markHeard(id) {
  askedId.value = id
  forgetChangeError()
  // 網袋裡還沒收進圖鑑的魚要用自己部落的記錄比對：資料不是這條的就重新載入（未知不當成沒回答）
  if (needsLoadedRecord(id) && !recordLoaded(id) && recordLoadingId.value !== id) loadRecord(id)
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

// #243 在自己的部落問家人時把網袋的魚收進圖鑑、網袋變空：家人接著說網袋空了（AC 8）。
// familyRecordId 是從家人的回答打開記錄視窗的那條魚；記錄視窗蓋在對話框上，對話框不關
const familyRecordId = ref(null)
const netEmptied = ref(false)

// ── 海邊找魚（#232）、分流與網袋（#243）──
const reachedBeach = ref(null)
const NET_CAPACITY = 3
// 寫入網袋後重新拿的資料（質疑 4：數字與「釣魚」按鈕依取回的清單）
const NET_RELOAD_ONLY = ['net', 'collection']
const NET_UNREADABLE = '讀不到網袋，請稍後再試'
const NOT_NETTED = '沒放進去，再按一次'
const NOT_RELEASED = '沒放回去，再按一次'
// 叔叔接話（AC 4、5）
const UNCLE_NETTED = '放進網袋了，帶回去問家裡的人。'
const UNCLE_NET_FULL = '網袋滿了，帶回部落問問看吧。'
const UNCLE_RELEASE_KNOWN = '這條你認得了，放回去讓牠長大。'
// 網袋裡的魚（軟刪除的不在 island_fish，不列、不算）
const netFish = computed(() =>
  props.net.filter((id) => fishById.value.has(id)).map((id) => fishById.value.get(id))
)
const inNet = (id) => netFish.value.some((fish) => fish.id === id)
// 重新取網袋失敗：不知道網袋裡有什麼，不顯示數字、不當成空袋；容量由伺服器把關（AC 6a）
const netUnknown = ref(false)
const netFull = computed(() => !netUnknown.value && netFish.value.length >= NET_CAPACITY)
// 海邊對話框的內容 { key, id, resume, result }：id 是釣起的魚（沒有任何魚時為 null）；
// resume 從「這條你認得嗎？」開始（記錄視窗沒記就關掉）；result 是選了之後叔叔接著說的幾句。
// key 每次換內容就加一，對話框依它從第一句重來。釣到的魚在玩家選擇之前只存在這裡（AC 4）
const caughtResult = ref(null)
let caughtKey = 0
const caught = computed(() => {
  const result = caughtResult.value
  if (result === null) return null
  return {
    key: result.key,
    fish: fishById.value.get(result.id) ?? null,
    inNet: inNet(result.id),
    collectedNumber: collectedNumberOf(result.id),
    resume: result.resume === true,
    result: result.result ?? null,
  }
})
const showCaught = (result) => {
  caughtResult.value = { key: ++caughtKey, ...result }
  beachNoticeText.value = null
}
// 正在送「放進網袋」；送出的結果（AC 6a）顯示在「這條你認得嗎？」下面
const netting = ref(false)
const beachNoticeText = ref(null)
// 按「我認得，記下來」打開記錄視窗的那條魚：沒記就關掉時回到「這條你認得嗎？」
const recordingCatchId = ref(null)
const recordFishId = ref(null)
const collectedNumberOf = (id) =>
  props.collection.find((entry) => entry.fish_id === id)?.number ?? null
const hasOwnRecord = () =>
  (props.record_questions ?? []).some((question) => (question.my_answer ?? '') !== '')

// 「這條你認得嗎？」的按鈕：已在網袋（優先）或已在圖鑑只能放回海裡；否則記下來或放進網袋
const beachActions = computed(() => {
  const fish = caught.value?.fish
  if (!fish || caught.value.result) return null
  if (caught.value.inNet || caught.value.collectedNumber !== null) {
    return [{ key: 'release', label: '放回海裡' }]
  }
  const busy = netting.value || waitSeconds.value > 0
  return [
    { key: 'record', label: '我認得，記下來' },
    { key: 'net', label: '不認得，放進網袋', disabled: busy },
  ]
})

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
// #243 甩竿中點叔叔聊天的話，上鉤結束時換成找到魚的對話（找到魚優先）
function onCastDone() {
  if (!casting.value || reachedBeach.value === null || currentSpot.value) return
  stopCast()
  uncleTalk.value = null
  openBeach()
  dialogOpen.value = true
}
function stopCastWhenHidden() {
  if (document.hidden) stopCast()
}

// 載入這條魚自己部落的三題（記錄視窗、判斷「收進圖鑑」用）
// 載入失敗（沒拿到這條魚的資料）時記下 recordFailedId，問家人時照實說讀不到
const recordFailedId = ref(null)
// 正在載入哪一條魚的三題（沒有為 null）
const recordLoadingId = ref(null)
function loadRecord(id) {
  recordFailedId.value = null
  recordLoadingId.value = id
  router.reload({
    only: ['record_questions'],
    data: { record_fish: id },
    preserveState: true,
    preserveScroll: true,
    onSuccess: () => (recordFishId.value = id),
    onFinish: () => {
      if (recordLoadingId.value === id) recordLoadingId.value = null
      if (recordFishId.value !== id) recordFailedId.value = id
    },
  })
}

// 每次甩竿都釣一條新的：上一條還沒選就當成放回海裡（AC 4）
function openBeach() {
  beachLimited.value = false
  showCaught({ id: pickFish({ fishIds: props.island_fish.map((fish) => fish.id) }) })
}

function onBeachAction(key) {
  const id = caught.value.fish.id
  if (key === 'net') {
    putInNet(id)
  } else if (key === 'record') {
    recordingCatchId.value = id
    openRecord(id)
  } else if (caught.value.inNet) {
    dialogOpen.value = false
  } else {
    showCaught({ id, result: [UNCLE_RELEASE_KNOWN] })
  }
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
// onFinish 收到 'done' 成功、{ rejected } 被拒、{ reloaded, limited } 重新取完（取得到沒有、是不是被限流）
function writeNet(method, id, onFinish) {
  let outcome = null
  const options = {
    preserveState: true,
    preserveScroll: true,
    only: NET_RELOAD_ONLY,
    onSuccess: () => (outcome = 'done'),
    onError: (errors) => (outcome = { rejected: errors.fish ?? null }),
    onFinish: () => {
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

// 「不認得，放進網袋」：放進後叔叔接話，網袋滿了再多一句（AC 4、5）
function putInNet(id) {
  netting.value = true
  beachNoticeText.value = null
  beachLimited.value = false
  const netted = () => {
    showCaught({ id, result: netFull.value ? [UNCLE_NETTED, UNCLE_NET_FULL] : [UNCLE_NETTED] })
  }
  const settle = (outcome) => {
    netting.value = false
    beachLimited.value = outcome.limited === true
    if (outcome === 'done' || (outcome.reloaded && inNet(id))) {
      netted()
    } else if ('rejected' in outcome) {
      showCaught({ id, result: [outcome.rejected ?? NOT_NETTED] })
    } else {
      beachNoticeText.value = outcome.reloaded ? NOT_NETTED : NET_UNREADABLE
    }
  }
  writeNet('post', id, settle)
}

// 資訊區的「放回海裡」（已決 1）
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
    if (outcome.reloaded && inNet(id)) netNotice.value = NOT_RELEASED
  })
}

// 「這條你認得嗎？」與叔叔接話下面的提示：被限流時是倒數（放進網袋被限流後，別的分頁已放進而接到成功的話也照樣顯示）
const beachLimited = ref(false)
const beachNotice = computed(() => {
  if (waitSeconds.value > 0 && (caught.value?.result === null || beachLimited.value)) {
    return rateLimitText(waitSeconds.value)
  }
  return beachNoticeText.value
})
const rateLimitText = (seconds) => `送出太多次了，請等 ${seconds} 秒再試`

// ── 釣魚的叔叔（#243 AC 10、11）──
// 第一次走進任何一個釣點格時自動打開教規矩；之後走進釣點格只在叔叔頭上冒短話，在叔叔旁邊按空白鍵或點他才聊
const UNCLE_RULES = '認得的魚就記下來；不認得的放進網袋，帶回去問家裡的人。'
const UNCLE_INTRO = ['你來啦。今天海很平靜。', UNCLE_RULES, '去水邊按『釣魚』試試看。']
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
function enterFishingSpot(index) {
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
    openUncleTalk([netFull.value ? UNCLE_NET_FULL : UNCLE_RULES])
  }
}

watch(dialogOpen, (open) => {
  if (!open) uncleTalk.value = null
})

// ── 記錄視窗與圖鑑（#232）──
// 寫入（記錄、收進圖鑑）後重新拿的資料：對話框、細節視窗、圖鑑都用新的
// #243 收進圖鑑的魚同時離開網袋，所以也重新拿網袋
const RECORD_RELOAD_ONLY = ['record_questions', 'island_fish', 'fish_speech', 'collection', 'net']
const COLLECT_FAILED = '記錄已存好，還沒收進圖鑑'
// 收進圖鑑結果不知道、重新取也失敗：不斷定沒收進（#243 AC 6a）
const COLLECT_UNREADABLE = '讀不到圖鑑，請稍後再試'
const actionButton =
  'flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold disabled:opacity-50'
const recordTarget = ref(null)
const recordFish = computed(() => fishById.value.get(recordTarget.value) ?? null)
const collecting = ref(false)
const collectNotice = ref(null)
const collectionOpen = ref(false)
const isCollected = (id) => collectedNumberOf(id) !== null
const recordLoaded = (id) => recordFishId.value === id
// 從海邊拿到的魚（剛釣起按「我認得，記下來」的、網袋裡的）才收得進圖鑑（#243）
const fromBeach = (id) => id !== null && (id === recordingCatchId.value || inNet(id))
// 已經有自己部落的回答、或上一次收進圖鑑失敗時才顯示「收進圖鑑」
const collectable = computed(
  () =>
    fromBeach(recordTarget.value) &&
    !isCollected(recordTarget.value) &&
    recordLoaded(recordTarget.value) &&
    (hasOwnRecord() || collectNotice.value !== null)
)
// 資訊區選的那條網袋的魚（預設第一條；選的那條離開網袋時回到第一條）
const pickedNetId = ref(null)
const selectedNetId = computed(() =>
  inNet(pickedNetId.value) ? pickedNetId.value : (netFish.value[0]?.id ?? null)
)
// 還沒收進圖鑑時要看自己部落有沒有回答：記錄還在載入就先不決定（未知不當成沒回答）
const selectedLoading = computed(() => recordStateOf(selectedNetId.value) === 'loading')
const selectedFailed = computed(() => recordStateOf(selectedNetId.value) === 'failed')
const selectedActionLabel = computed(() => {
  if (isCollected(selectedNetId.value)) return '改我的記錄'
  if (selectedLoading.value) return '載入中…'
  if (selectedFailed.value) return '再試一次'
  return recordLoaded(selectedNetId.value) && hasOwnRecord() ? '收進圖鑑' : '記下來'
})
// 選的那條的三題沒載入（剛選、或對話框與記錄視窗換成別條）時，等對話框與記錄視窗都關著、沒有在載入時再載入
watch(
  () => [selectedNetId.value, dialogOpen.value, recordTarget.value, recordLoadingId.value],
  ([id, open, target, loading]) => {
    if (id === null || open || target !== null || loading !== null) return
    if (!recordLoaded(id) && recordFailedId.value !== id) loadRecord(id)
  },
  { immediate: true }
)

function openRecordFromFamily(id) {
  familyRecordId.value = id
  showRecord(id)
}

function openRecord(id) {
  dialogOpen.value = false
  showRecord(id)
}

function showRecord(id) {
  collectNotice.value = null
  recordTarget.value = id
  if (!recordLoaded(id)) loadRecord(id)
}

// 關掉記錄視窗：剛釣起、按「我認得，記下來」卻沒收進圖鑑，還在水邊時回到「這條你認得嗎？」（AC 4）
function closeRecord() {
  const id = recordingCatchId.value
  recordTarget.value = null
  recordingCatchId.value = null
  familyRecordId.value = null
  if (id !== null && !isCollected(id) && reachedBeach.value !== null && !currentSpot.value) {
    showCaught({ id, resume: true })
    dialogOpen.value = true
  }
}

function editFromCollection(id) {
  collectionOpen.value = false
  openRecord(id)
}

// 從海邊拿到的魚第一題記好就收進圖鑑（#232 驗收條件 6）
function onRecordSent() {
  if (fromBeach(recordTarget.value) && !isCollected(recordTarget.value)) {
    collect(recordTarget.value)
  }
}

// 收進圖鑑；被拒（自己部落沒有回答）顯示伺服器的訊息；其餘（被限流、逾時等）重新取網袋與圖鑑，
// 依實際狀態決定：沒收進顯示「記錄已存好，還沒收進圖鑑」可再按一次，取不到就說讀不到（#243 AC 6a）
function collect(id) {
  let rejected = null
  let succeeded = false
  collecting.value = true
  const settle = (reloaded = true) => {
    collecting.value = false
    if (isCollected(id) && familyRecordId.value === id && netFish.value.length === 0) {
      netEmptied.value = true
    }
    if (isCollected(id)) collectNotice.value = null
    else if (!reloaded) collectNotice.value = COLLECT_UNREADABLE
    else collectNotice.value = rejected ?? COLLECT_FAILED
  }
  router.post(
    `/island/collection/${id}`,
    {},
    {
      preserveState: true,
      preserveScroll: true,
      only: RECORD_RELOAD_ONLY,
      onSuccess: () => (succeeded = true),
      onError: (errors) => (rejected = errors.fish ?? null),
      onFinish: () => {
        if (succeeded || rejected !== null) settle()
        else reloadNet(settle)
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
// 限流倒數：魚島的寫入共用同一個限流，「改成…」、網袋、收進圖鑑都看這一個
const { waitSeconds } = useRateLimitCountdown()
const changeNotice = computed(() => {
  if (waitSeconds.value > 0) return rateLimitText(waitSeconds.value)
  return changeError.value
})
// 自己部落這條魚的記錄：圖鑑裡有就用圖鑑的；網袋裡還沒收進圖鑑的用載入的記錄；都沒有當成沒記
function myRecordOf(id) {
  const entry = props.collection.find((item) => item.fish_id === id)
  if (entry) return entry.my
  if (!recordLoaded(id)) return {}
  return Object.fromEntries(
    (props.record_questions ?? []).map((question) => [question.key, question.my_answer])
  )
}

// 網袋裡、還沒收進圖鑑的魚：自己的記錄只能從載入的資料拿
const needsLoadedRecord = (id) => inNet(id) && !isCollected(id)

function recordStateOf(id) {
  if (!needsLoadedRecord(id) || recordLoaded(id)) return null
  return recordFailedId.value === id ? 'failed' : 'loading'
}

watch(dialogOpen, (open) => {
  netEmptied.value = false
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
    busy: changing.value || waitSeconds.value > 0,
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
    // #243 回答下方的記錄按鈕只給自己部落、網袋裡還沒收進圖鑑的魚：
    // 自己部落已經有回答（「有回答」同 #232 驗收條件 3、6）是「收進圖鑑」，否則「記下來」（AC 8）
    recordLabel:
      recordState === null && ownTribe && inNet(id) && !isCollected(id)
        ? recordLoaded(id) && hasOwnRecord()
          ? '收進圖鑑'
          : '記下來'
        : null,
  }
})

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

function toggleDialog() {
  if (uncleTalk.value !== null) {
    dialogOpen.value = false
  } else if (currentSpot.value) {
    dialogOpen.value = !dialogOpen.value
  } else if (reachedBeach.value !== null) {
    if (dialogOpen.value) {
      dialogOpen.value = false
    } else if (!netFull.value) {
      // 網袋滿了不甩竿（AC 5）
      startCast()
    }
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

// #243 記錄視窗開著時（蓋在家人對話框上），空白鍵不操作底下的對話，照瀏覽器原本的行為
function onKeydown(event) {
  if (recordTarget.value !== null) return
  const prompting =
    currentSpot.value ||
    reachedBeach.value !== null ||
    uncleNear.value !== null ||
    uncleTalk.value !== null
  if (event.key === ' ' && prompting && !focusInDialog()) {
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
