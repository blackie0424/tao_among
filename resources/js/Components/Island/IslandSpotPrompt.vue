<template>
  <!-- 魚島 3D（#201）：走近家屋某一件時，畫面下緣的提示橫條；打開後是對話框。
       spot 是這一件的資料（名稱、稱呼、問好語）；橫條只顯示稱呼與操作說明，地點名稱在建物上方的招牌（規格修訂 2）。
       點橫條發出 activate，由上層切換 open。
       #216：對話一句一句來（規格修訂 1）：① 玩家問好 → ② 家人「{角色名}，你好」→ ③「你想認識哪一條魚？」＋照片
       → 點照片 ④ 玩家「ikongo o ya?」→ ⑤ 家人講那條魚。
       #232：③ 是「你帶了什麼魚來？」＋玩家自己的魚；⑤ 是 answer（家人回答、並排、可以改成多數或打開圖鑑寫，發出 change／record）；
       玩家沒有魚時 ② 提醒先去海邊找魚。①②④ 按空白鍵或點對話框空白的地方是下一句，③⑤ 是關掉（發出 activate）
       #232：在海邊（beach）時，對話是找到一條魚＋照片；
       #233 起海邊是釣點的水邊，橫條是「釣點」＋說明＋「釣魚」按鈕；
       #243：找到魚之後釣魚的叔叔問話＋按鈕（發出 beach-action），選了之後叔叔接著說 caught.result 的幾句；
       #247：自己問「這條要帶回去嗎？」（規格修訂 1：選了之後也是自己說）＋「帶回去」「放回海裡」；照片下一行是釣起時記進圖鑑的結果（catchNotice）；
       家人打完招呼先閒聊：② 你好 → ③ 家人問去過海邊沒 → ④ 玩家依網袋、圖鑑回答 → ⑤ 家人「拿給我看看。」＋照片（或叫你去海邊）；
       #247 問網袋裡的魚，回答出現時從網袋拿出一格；拿出後網袋變空（netEmptied）時，回答之後家人接著說網袋空了；
       在叔叔旁邊（uncleNear）時橫條是「釣魚的叔叔」，uncleTalk 是叔叔說的幾句（第一次到釣點的教學、再找他聊） -->
  <div>
    <!-- 螢幕報讀器只讀這一行的整句（規格修訂 3）。這一行一直都在、對話框沒開時是空的，
         打開後換成第一句，報讀器才會讀到（live region 要先存在，內容改變才會報讀） -->
    <p
      ref="readerLine"
      data-testid="line-for-reader"
      tabindex="-1"
      class="sr-only"
      aria-live="polite"
    >
      {{ active && open ? readerText : '' }}
    </p>
    <!-- #238：above 是放在橫條／對話框上方的東西（地圖來源小字），對話出現時不被蓋住 -->
    <div
      v-if="active"
      data-testid="prompt-dock"
      class="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center gap-1"
    >
      <slot name="above" />
      <div
        v-if="open"
        data-testid="spot-dialog"
        data-island-dialog
        class="pointer-events-auto w-full max-w-3xl rounded-island bg-white px-4 py-3 text-left shadow-lg"
        @click="onDialogClick"
      >
        <!-- ④⑤ 旁邊放選的那條魚的照片（規格修訂 2）：電腦在句子左邊、手機在句子上面 -->
        <div
          :class="
            showsAskedPhoto
              ? 'flex flex-col gap-3 min-[801px]:flex-row min-[801px]:items-start'
              : ''
          "
        >
          <img
            v-if="showsAskedPhoto"
            data-testid="asked-photo"
            :src="askedFish.image_url"
            alt=""
            width="170"
            height="128"
            class="aspect-[4/3] w-full rounded-island bg-island-line object-contain min-[801px]:w-[170px]"
          />
          <div class="flex-1">
            <p
              v-if="isPlayerStep"
              data-testid="spot-dialog-speaker"
              class="text-elder-aux font-bold text-island-muted"
            >
              {{ speaker }}
            </p>
            <p
              v-else-if="npcName"
              data-testid="npc-name"
              class="text-elder-aux font-bold text-island-muted"
            >
              {{ npcName }}
            </p>
            <!-- 字一個一個跑（規格修訂 3），報讀器讀上面那一行整句 -->
            <p
              :data-testid="isPlayerStep ? 'player-line' : 'npc-line'"
              aria-hidden="true"
              class="mt-1"
              :class="lineClass"
            >
              {{ shownLine }}
            </p>

            <p
              v-if="writeHint && !typing"
              data-testid="write-hint"
              aria-hidden="true"
              class="mt-1 text-elder-aux text-island-muted"
            >
              {{ writeHint }}
            </p>

            <!-- #232 找到的那條魚：照片跟著這一句出現；#247 照片下一行是記進圖鑑的結果。
                 #243 叔叔問話時句子跑完才出現按鈕 -->
            <template v-if="step === STEPS.found || step === STEPS.uncleAsk">
              <img
                data-testid="found-photo"
                :src="caught.fish.image_url"
                alt=""
                width="170"
                height="128"
                class="mt-2 aspect-[4/3] w-full rounded-island bg-island-line object-contain min-[801px]:w-[170px]"
              />
              <p
                v-if="catchNotice"
                data-testid="catch-notice"
                role="status"
                class="mt-2 text-elder-body font-bold"
              >
                {{ catchNotice }}
              </p>
              <template v-if="step === STEPS.uncleAsk">
                <div
                  v-if="!typing && beachActions"
                  data-testid="beach-actions"
                  class="mt-3 flex flex-wrap gap-2"
                >
                  <button
                    v-for="action in beachActions"
                    :key="action.key"
                    type="button"
                    :disabled="action.disabled === true"
                    :class="[actionButton, 'disabled:opacity-50']"
                    @click="emit('beach-action', action.key)"
                  >
                    {{ action.label }}
                  </button>
                </div>
              </template>
            </template>

            <!-- #243 帶回去的結果或限流倒數：「這條要帶回去嗎？」與選了之後的話都顯示 -->
            <p
              v-if="beachNotice && (step === STEPS.uncleAsk || step === STEPS.result)"
              data-testid="beach-notice"
              role="alert"
              class="mt-2 text-elder-body font-bold text-red-700"
            >
              {{ beachNotice }}
            </p>

            <!-- 句子跑完才出現：③ 的照片、⑤ 的按鈕 -->
            <template v-if="!typing">
              <IslandFishPicker
                v-if="step === STEPS.pick"
                class="mt-3"
                :fish="fish"
                :heard="heard"
                @pick="ask"
              />
              <!-- #284 網袋在選魚時變空：沒有照片可選，點空白處與空白鍵又不動作，用這顆按鈕結束對話 -->
              <div v-if="step === STEPS.pick && fish.length === 0" class="mt-3">
                <button
                  type="button"
                  data-testid="pick-empty-done"
                  :class="actionButton"
                  @click="emit('activate')"
                >
                  好
                </button>
              </div>
              <table
                v-if="step === STEPS.answer && answer?.rows"
                data-testid="comparison"
                class="mt-3 w-full border-separate border-spacing-1 text-elder-aux"
              >
                <thead>
                  <tr>
                    <th scope="col"><span class="sr-only">題目</span></th>
                    <th scope="col" class="text-left text-island-muted">你記的</th>
                    <th scope="col" class="text-left text-island-muted">我們部落說</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in answer.rows" :key="row.question" :data-question="row.question">
                    <th scope="row" class="text-left text-island-muted">
                      {{ QUESTION_LABELS[row.question] }}
                    </th>
                    <td class="rounded-lg bg-island-sea/40 px-2 py-1 font-bold">
                      {{ row.mine ?? NOT_RECORDED }}
                    </td>
                    <td class="rounded-lg bg-island-sea/40 px-2 py-1 font-bold">
                      {{ row.values.length ? row.values.join('、') : NOBODY_SAID
                      }}<span
                        v-if="row.source === 'players'"
                        class="font-normal text-island-muted"
                        >{{ FROM_PLAYERS }}</span
                      >
                    </td>
                  </tr>
                </tbody>
              </table>
              <p
                v-if="step === STEPS.answer && answer?.netNotice"
                data-testid="family-net-notice"
                role="alert"
                class="mt-2 text-elder-body font-bold text-red-700"
              >
                {{ answer.netNotice }}
              </p>
              <p
                v-if="step === STEPS.answer && answer?.notice"
                data-testid="change-notice"
                role="alert"
                class="mt-2 text-elder-body font-bold text-red-700"
              >
                {{ answer.notice }}
              </p>
              <div
                v-if="step === STEPS.answer && changeableRows.length"
                class="mt-2 flex flex-col gap-2"
              >
                <div
                  v-for="row in changeableRows"
                  :key="row.question"
                  :data-testid="`change-${row.question}`"
                  class="flex flex-wrap items-center gap-2"
                >
                  <span class="text-elder-aux font-bold">{{ QUESTION_LABELS[row.question] }}</span>
                  <button
                    v-for="leader in row.values"
                    :key="leader"
                    type="button"
                    :disabled="answer.busy"
                    :class="actionButton"
                    @click="emit('change', { question: row.question, value: leader })"
                  >
                    改成 {{ leader }}
                  </button>
                  <button type="button" :class="actionButton" @click="keep(row.question)">
                    維持我的
                  </button>
                </div>
              </div>
              <div v-if="step === STEPS.write" class="mt-3 flex flex-wrap gap-2">
                <button
                  ref="writeButton"
                  type="button"
                  data-testid="write-first"
                  :disabled="writeStatus === 'checking' || writeStatus === 'writing'"
                  :class="[actionButton, 'disabled:opacity-50']"
                  @click="emit('write')"
                >
                  {{ writeStatus === 'failed' ? '再試一次' : '說說看' }}
                </button>
                <button
                  v-if="fish.length > 0"
                  type="button"
                  data-testid="ask-another"
                  :class="actionButton"
                  @click="skipWrite"
                >
                  問別條
                </button>
              </div>
              <div v-if="step === STEPS.answer && askedFish" class="mt-3 flex flex-wrap gap-2">
                <button
                  v-if="answer?.failed"
                  type="button"
                  data-testid="family-retry"
                  :class="actionButton"
                  @click="emit('retry-family')"
                >
                  再試一次
                </button>
                <button
                  v-if="askedFish.has_detail"
                  ref="whoSaidButton"
                  type="button"
                  data-testid="who-said"
                  :class="actionButton"
                  @click="detailOpen = true"
                >
                  大家怎麼說
                </button>
                <button
                  v-if="answer?.recordLabel"
                  type="button"
                  data-testid="record-asked"
                  :class="actionButton"
                  @click="emit('record')"
                >
                  {{ answer.recordLabel }}
                </button>
                <button
                  v-if="fish.length > 0"
                  type="button"
                  data-testid="ask-another"
                  :class="actionButton"
                  @click="askAnother"
                >
                  問別條
                </button>
                <button type="button" data-testid="answer-done" :class="actionButton" @click="next">
                  好
                </button>
              </div>
            </template>
          </div>
        </div>
        <p
          v-if="!BUTTON_STEPS.includes(step)"
          data-testid="next-hint"
          class="mt-2 text-right text-elder-aux font-bold text-island-accent"
        >
          {{ touch ? '點一下' : '按空白鍵' }}
        </p>
      </div>
      <button
        v-else-if="spot"
        type="button"
        data-testid="spot-prompt"
        :class="bannerClass"
        @click="emit('activate')"
      >
        <span class="text-elder-body font-extrabold">{{ spot.npc }}</span>
        <span class="text-elder-aux font-bold text-island-accent">{{ hint }}</span>
      </button>
      <!-- #241 釣點格的寄居蟹旁邊：「寄居蟹」＋「傳統的魚餌」＋「抓寄居蟹」（發出 grab）；
           手上已經有一隻時是「手上已經有一隻了」、沒有按鈕 -->
      <div v-else-if="crab" data-testid="spot-prompt" :class="bannerClass">
        <span class="text-elder-body font-extrabold">{{ CRAB }}</span>
        <span class="text-elder-aux font-bold text-island-accent">
          {{ bait ? CRAB_HELD_HINT : CRAB_HINT }}
        </span>
        <button
          v-if="!bait"
          type="button"
          data-testid="grab-crab"
          :class="actionButton"
          @click="emit('grab')"
        >
          {{ GRAB_LABEL }}
        </button>
      </div>
      <!-- #241 拉線中：水邊橫條的位置換成拉線面板（有結果發出 reel-end、換區間發出 reel-zone） -->
      <IslandReelPanel
        v-else-if="beach && reeling"
        @end="emit('reel-end', $event)"
        @zone-change="emit('reel-zone', $event)"
      />
      <!-- #241 有魚上鉤（拉竿窗口）：「有魚上鉤了！」＋「快按拉竿」＋「拉竿」（發出 hook）與 1.5 秒倒數條 -->
      <div v-else-if="beach && bite" data-testid="spot-prompt" :class="bannerClass">
        <span data-testid="bite-notice" class="text-elder-body font-extrabold text-island-accent">
          {{ BITE_NOTICE }}
        </span>
        <span class="text-elder-aux font-bold text-island-accent">{{ HOOK_HINT }}</span>
        <button
          ref="hookButton"
          type="button"
          data-testid="hook-button"
          :class="actionButton"
          @click="emit('hook')"
        >
          {{ HOOK_LABEL }}
        </button>
        <span
          data-testid="hook-countdown"
          aria-hidden="true"
          class="block h-2 w-full overflow-hidden rounded-island bg-island-line"
        >
          <span
            v-if="!hookReduced"
            class="island-hook-countdown block h-full bg-red-600"
            :style="{ animationDuration: `${HOOK_WINDOW_SECONDS}s` }"
          />
          <!-- #279 減少動態效果：不跑連續動畫，分 3 格、每 0.5 秒少一格 -->
          <span v-else class="flex h-full gap-1">
            <span
              v-for="cell in HOOK_CELLS"
              :key="cell"
              data-testid="hook-countdown-cell"
              :data-filled="cell <= hookCellsLeft"
              class="h-full flex-1"
              :class="cell <= hookCellsLeft ? 'bg-red-600' : 'bg-transparent'"
            />
          </span>
        </span>
      </div>
      <!-- #233 釣點的水邊：橫條是「釣點」＋說明＋「釣魚」按鈕（按了發出 activate，由上層叫 3D 畫面甩竿）；
           #241 沒有餌時說明叫你先抓寄居蟹、按鈕不能按；沒魚咬、魚跑掉的一次性提示（beachResult）取代名稱與說明 -->
      <div
        v-else-if="beach"
        ref="beachBanner"
        data-testid="spot-prompt"
        tabindex="-1"
        :class="bannerClass"
      >
        <span
          :data-testid="beachResult ? 'beach-result' : null"
          class="text-elder-body font-extrabold"
        >
          {{ beachResult?.title ?? beachName }}
        </span>
        <span class="text-elder-aux font-bold text-island-accent">
          {{ beachResult?.hint ?? beachHint }}
        </span>
        <button
          ref="castButton"
          type="button"
          data-testid="cast-button"
          :disabled="netFull || !bait"
          :class="[actionButton, 'disabled:opacity-50']"
          @click="emit('activate')"
        >
          {{ netFull || bait ? CAST_LABEL : NO_BAIT_LABEL }}
        </button>
      </div>
      <!-- #243 在叔叔旁邊（不在水邊）：橫條是「釣魚的叔叔」＋操作說明，點了發出 activate -->
      <button
        v-else
        type="button"
        data-testid="spot-prompt"
        :class="bannerClass"
        @click="emit('activate')"
      >
        <span class="text-elder-body font-extrabold">{{ UNCLE }}</span>
        <span class="text-elder-aux font-bold text-island-accent">{{ hint }}</span>
      </button>
    </div>

    <ResultDetailDialog
      v-if="spot && detailOpen && askedFish"
      :fish="askedFish"
      :tribe="tribe"
      :tribes="tribes"
      :result-options="resultOptions"
      :unknown-processing-method="unknownProcessingMethod"
      :answerable="false"
      @close="closeDetail"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import IslandFishPicker from '@/Components/Island/IslandFishPicker.vue'
import IslandReelPanel from '@/Components/Island/IslandReelPanel.vue'
import ResultDetailDialog from '@/Components/Island/ResultDetailDialog.vue'
import { FROM_PLAYERS, NOBODY_SAID, NOT_RECORDED } from '@/island3d/fishTalk'
import { HOOK_WINDOW_SECONDS } from '@/island3d/fishingCast'

const props = defineProps({
  spot: { type: Object, default: null },
  open: { type: Boolean, default: false },
  speaker: { type: String, required: true },
  touch: { type: Boolean, default: false },
  // #216：這一戶所在的部落、可以問的魚（#253 起只有網袋的魚，每筆有 id、name、image_url、results、has_detail、netted、net_count）、已經問過的魚編號
  tribe: { type: String, required: true },
  fish: { type: Array, default: () => [] },
  // #253 被問的那條魚（不一定還在網袋裡）、圖鑑裡未軟刪除的魚有幾條（④ 網袋空時依它回答）
  asked: { type: Object, default: null },
  collectionTotal: { type: Number, default: 0 },
  heard: { type: Set, default: () => new Set() },
  tribes: { type: Array, required: true },
  resultOptions: { type: Object, required: true },
  unknownProcessingMethod: { type: String, required: true },
  // #232 海邊：beach 走進了海邊的範圍；caught 打開對話框時釣起的結果
  // { key, fish 那條魚（沒有任何魚為 null）, result 選了之後叔叔接著說的幾句（還沒選為 null）}（#243）；
  // beachActions「這條要帶回去嗎？」的按鈕 [{ key, label, disabled }]
  beach: { type: Boolean, default: false },
  // #233 規格修訂 3：上鉤了（甩竿後等到魚，橫條顯示「有魚上鉤了！」）；#241 起是拉竿窗口，有「拉竿」按鈕
  bite: { type: Boolean, default: false },
  // #241 拉線中（水邊橫條換成拉線面板）；beachResult 沒魚咬、魚跑掉的一次性提示 { title, hint }（沒有為 null）
  reeling: { type: Boolean, default: false },
  beachResult: { type: Object, default: null },
  // #233 規格修訂 4：水邊橫條的名稱（那一格的招牌：vanwa 或「釣點」）
  beachName: { type: String, default: '釣點' },
  caught: { type: Object, default: null },
  beachActions: { type: Array, default: null },
  // #243「這條要帶回去嗎？」下面的提示（帶回去的結果、被限流的倒數）；netFull 網袋滿了，水邊不能甩竿
  beachNotice: { type: String, default: null },
  // #247 照片下一行：釣起時記進圖鑑的結果（「記進圖鑑了（第 N 條）」等；不顯示為 null）
  catchNotice: { type: String, default: null },
  netFull: { type: Boolean, default: false },
  // #241 在釣點格寄居蟹旁邊（橫條由上層依優先序決定，見 Home 的 showsCrab）；bait 手上有一隻寄居蟹當餌
  crab: { type: Boolean, default: false },
  bait: { type: Boolean, default: false },
  // #232 ⑤ 家人的回答：{ line 家人說的話, rows 並排（這個部落有說法時；否則 null）, ownTribe 是不是玩家自己的部落,
  // recordLabel 回答下方的記錄按鈕「打開圖鑑寫」（#247 那條魚在圖鑑時；否則 null）,
  // busy 正在改記錄或被限流, notice 改記錄的錯誤或倒數,
  // netNotice #247 回答時從網袋拿出一格的結果（「沒從網袋拿出來」等；沒有為 null）}
  answer: { type: Object, default: null },
  // #243 問完家人後網袋變空了（#247 拿出確定成功、取回的網袋是空的）
  netEmptied: { type: Boolean, default: false },
  // #284 被問的魚在自己部落三題都有答（不是的話家人先請玩家寫）；writeStatus 是「先寫」那一步的狀態：
  // checking 重新取記錄中、writing 記錄視窗開著、incomplete 沒補齊、failed 讀不到記錄、null 還沒按
  askedWritten: { type: Boolean, default: true },
  writeStatus: { type: String, default: null },
  // #243 在叔叔旁邊（不在水邊）；uncleTalk 叔叔說的幾句 { key, lines }（沒在跟叔叔說話為 null）
  uncleNear: { type: Boolean, default: false },
  uncleTalk: { type: Object, default: null },
})
// change：在自己的部落把那一題改成多數 { question, value }；record：打開那條魚的記錄視窗；
// answered：家人的回答出現了（魚編號，#247 一次問答只發一次）
// grab：抓寄居蟹；hook：拉竿；reel-end：拉線的結果；reel-zone：拉線力道換區間（報讀念的字）（#241）
const emit = defineEmits([
  'activate',
  'answered',
  'ask',
  'beach-action',
  'change',
  'record',
  'retry-family',
  'leave-answer',
  'write',
  'write-cancel',
  'grab',
  'hook',
  'reel-end',
  'reel-zone',
])

// 玩家問「這是什麼？」的族語
const ASK = 'ikongo o ya?'
// #284 自己部落這條魚三題沒有都答：家人先請玩家寫，寫完才回答
const WRITE_FIRST = '這條魚你認得嗎？你先說說看，我再告訴你我們部落怎麼說。'
// 句子下面的小字：說明說的會記進圖鑑、不知道也可以
const WRITE_HINT = '你說的會記進你的圖鑑。不知道就選「我不知道」。'
const WRITE_UNREADABLE = '讀不到你的記錄。'
// #243 家人打完招呼的閒聊（原 #237）：③ 家人問、④ 玩家依網袋與圖鑑回答、⑤ 家人接話
const CHAT = '今天海很平靜，你去過海邊了嗎？'
const REPLY = {
  net: '有，我帶了幾條魚來。',
  collection: '去過了，可是沒帶魚回來。',
  none: '還沒有。',
}
const SHOW_FISH = '拿給我看看。'
const GO_TO_BEACH = '去海邊看看吧，找到了拿來給我看。'
const NET_EMPTIED = '網袋空了，再去海邊看看吧。'
const QUESTION_LABELS = { food_category: '分類', processing_method: '處理' }
// #233 釣點的水邊（取代 #232 公路上的海邊）
// #241 起甩竿要先有寄居蟹當餌
const FISHING_HINT = '手上有一隻寄居蟹。按『釣魚』朝海裡甩竿'
const NO_BAIT_HINT = '先在這裡的海邊抓一隻寄居蟹當餌'
const CAST_LABEL = '釣魚'
const NO_BAIT_LABEL = '先抓寄居蟹當餌'
// #241 寄居蟹的橫條
const CRAB = '寄居蟹'
const CRAB_HINT = '傳統的魚餌'
const CRAB_HELD_HINT = '手上已經有一隻了'
const GRAB_LABEL = '抓寄居蟹'
// 規格修訂 3：上鉤時橫條的提示；#241 拉竿
const BITE_NOTICE = '有魚上鉤了！'
const HOOK_HINT = '快按拉竿'
const HOOK_LABEL = '拉竿'
const HOOK_CELLS = 3
// #243 網袋滿時水邊橫條的提示（AC 5）
const NET_FULL_HINT = '網袋滿了，先回部落'
// #232 找到魚的對話；#247 釣魚的叔叔問要不要帶回去
const BEACH_LINES = {
  found: '你找到一條魚！',
  empty: '海裡現在沒有魚。',
  uncleAsk: '這條要帶回去嗎？',
}
// #243 海邊帶路的人的稱呼（族語稱呼之後再換）
const UNCLE = '釣魚的叔叔'
// 字一個一個跑時每個字的間隔（毫秒，規格修訂 3）
const TYPING_INTERVAL_MS = 50
// 對話的步驟：① 問好、② 你好、③ 選魚、④ 問、⑤ 講那條魚
// #243 ② 之後多了 chat 家人閒聊、reply 玩家回答，接著 pick 選魚（有魚）或 noFish 叫你去海邊；netEmptied 網袋空了
// #232 海邊：found 找到一條魚、empty 海裡沒有魚；#243 uncleAsk 問要不要帶回去、result 選了之後接著說（#247 規格修訂 1 都是玩家自己說）、
// uncleTalk 叔叔的教學或再找他聊
const STEPS = {
  greet: 'greet',
  hello: 'hello',
  chat: 'chat',
  reply: 'reply',
  noFish: 'noFish',
  netEmptied: 'netEmptied',
  pick: 'pick',
  ask: 'ask',
  write: 'write',
  answer: 'answer',
  found: 'found',
  empty: 'empty',
  uncleAsk: 'uncleAsk',
  result: 'result',
  uncleTalk: 'uncleTalk',
}
const bannerClass =
  'pointer-events-auto flex w-full max-w-xl flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-island bg-white px-4 py-2.5 text-left shadow-lg'
const actionButton =
  'flex min-h-touch-primary items-center justify-center rounded-island border-2 border-island-line bg-white px-4 text-elder-body font-bold'

// 有家人的地點、寄居蟹旁邊、釣點的水邊、叔叔旁邊才有提示（同時只會有一個）；跟叔叔說話時也有對話框
const active = computed(
  () =>
    Boolean(props.spot) || props.crab || props.beach || props.uncleNear || props.uncleTalk !== null
)
// 水邊的說明：網袋滿了優先，其次看手上有沒有餌（#241 AC 7）
const beachHint = computed(() => {
  if (props.netFull) return NET_FULL_HINT
  return props.bait ? FISHING_HINT : NO_BAIT_HINT
})
// 家人的橫條：電腦按空白鍵；觸控裝置點那位家人
const hint = computed(() => (props.touch ? '點一下對方' : '按空白鍵'))
// 玩家帶了什麼：網袋有魚、網袋空但圖鑑有魚、都沒有（軟刪除的魚不算；fish 只有網袋的魚）
const carrying = computed(() => {
  if (props.fish.length) return 'net'
  return props.collectionTotal ? 'collection' : 'none'
})

// 打開時的第一句：家人是 ① 問好；海邊依找到的結果
function firstStep() {
  if (props.uncleTalk) return STEPS.uncleTalk
  if (props.spot || !props.caught) return STEPS.greet
  if (props.caught.result) return STEPS.result
  if (!props.caught.fish) return STEPS.empty
  return STEPS.found
}

const step = ref(firstStep())
// result 這一步說到第幾句
const resultIndex = ref(0)
// uncleTalk 這一步說到第幾句
const uncleIndex = ref(0)
const askedId = ref(null)
// #253 被問的魚由 Home 另傳：拿出最後一格後它不在 fish（網袋）裡，回答的照片與按鈕還是要有
const askedFish = computed(() =>
  askedId.value !== null && props.asked?.id === askedId.value ? props.asked : null
)
const showsAskedPhoto = computed(
  () =>
    askedFish.value !== null &&
    (step.value === STEPS.ask || step.value === STEPS.write || step.value === STEPS.answer)
)
const detailOpen = ref(false)
// 「維持我的」收起來的題目（換一條魚問就重來）
const kept = ref(new Set())
const changeableRows = computed(() =>
  props.answer?.ownTribe && props.answer.rows
    ? props.answer.rows.filter((row) => row.differs && !kept.value.has(row.question))
    : []
)

function keep(question) {
  kept.value = new Set([...kept.value, question])
}
const whoSaidButton = ref(null)

// 這一步的那一句：①④ 玩家說、②③⑤ 家人說
// #247 規格修訂 1：海邊「這條要帶回去嗎？」與選了之後的話是玩家自己對自己說
// 這些步驟的動作都是下面的按鈕（選魚照片、說說看／問別條、帶回去／放回海裡），沒有「按一下往下」，也不顯示提示（#293）
const BUTTON_STEPS = [STEPS.pick, STEPS.write, STEPS.uncleAsk]
const PLAYER_STEPS = [STEPS.greet, STEPS.ask, STEPS.reply, STEPS.uncleAsk, STEPS.result]
const isPlayerStep = computed(() => PLAYER_STEPS.includes(step.value))
// 說話的人：家人是這一件的稱呼；叔叔的教學與再聊是「釣魚的叔叔」，找到魚、沒有魚是旁白
const UNCLE_STEPS = [STEPS.uncleTalk]
const npcName = computed(() => {
  if (UNCLE_STEPS.includes(step.value)) return UNCLE
  return props.spot ? props.spot.npc : null
})
const line = computed(() => {
  switch (step.value) {
    case STEPS.greet:
      return props.spot?.greeting ?? ''
    case STEPS.hello:
      return `${props.speaker}，你好`
    case STEPS.chat:
      return CHAT
    case STEPS.reply:
      return REPLY[carrying.value]
    case STEPS.pick:
      // #260 照片列沒有魚（按了「問別條」後網袋才被取回成空的）：叫你去海邊
      return props.fish.length ? SHOW_FISH : GO_TO_BEACH
    case STEPS.noFish:
      return GO_TO_BEACH
    case STEPS.netEmptied:
      return NET_EMPTIED
    case STEPS.ask:
      return ASK
    case STEPS.write:
      return props.writeStatus === 'failed' ? WRITE_UNREADABLE : WRITE_FIRST
    case STEPS.answer:
      return props.answer?.line ?? ''
    case STEPS.result:
      return props.caught?.result?.[resultIndex.value] ?? ''
    case STEPS.uncleTalk:
      return props.uncleTalk?.lines[uncleIndex.value] ?? ''
    default:
      return BEACH_LINES[step.value]
  }
})
// #284 先說這一步的小字（讀不到記錄時不顯示）；報讀區把句子與小字一起念
const writeHint = computed(() =>
  step.value === STEPS.write && props.writeStatus !== 'failed' ? WRITE_HINT : ''
)
const readerText = computed(() =>
  writeHint.value ? `${line.value} ${writeHint.value}` : line.value
)
const lineClass = computed(() => {
  if (isPlayerStep.value) return 'text-elder-name font-extrabold'
  return step.value === STEPS.answer ? 'text-elder-body' : 'text-elder-body font-bold'
})

// ── 字一個一個跑（規格修訂 3）──

// 以完整的字切開（擴充漢字、emoji、分解的韓文字不會只出現半個）；
// 瀏覽器不支援 Intl.Segmenter 時無法確定怎樣算一個字，就不跑字、整句直接出現
const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' })
    : null
const lineCharacters = computed(() =>
  segmenter ? Array.from(segmenter.segment(line.value), (part) => part.segment) : [line.value]
)
const typedCount = ref(0)
const typing = computed(() => typedCount.value < lineCharacters.value.length)
const shownLine = computed(() => lineCharacters.value.slice(0, typedCount.value).join(''))
let typingTimer = null

function stopTyping() {
  clearInterval(typingTimer)
  typingTimer = null
}

function finishTyping() {
  stopTyping()
  typedCount.value = lineCharacters.value.length
}

// 換一句就從頭跑；「減少動態效果」時整句直接出現
function startTyping() {
  stopTyping()
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  if (!props.open || reduced || !segmenter) {
    typedCount.value = lineCharacters.value.length
    return
  }
  typedCount.value = 0
  typingTimer = setInterval(() => {
    typedCount.value += 1
    if (!typing.value) stopTyping()
  }, TYPING_INTERVAL_MS)
}

watch([line, () => props.open], startTyping, { immediate: true })
onBeforeUnmount(stopTyping)

// #279 拉竿倒數條在「減少動態效果」時改成分格：每格是拉竿窗口的 1/3（0.5 秒），到點少一格
const hookReduced = ref(false)
const hookCellsLeft = ref(HOOK_CELLS)
let hookCellTimer = null

function stopHookCells() {
  clearInterval(hookCellTimer)
  hookCellTimer = null
}

function startHookCells() {
  stopHookCells()
  hookCellsLeft.value = HOOK_CELLS
  hookReduced.value = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  if (!hookReduced.value) return
  hookCellTimer = setInterval(
    () => {
      hookCellsLeft.value -= 1
      if (hookCellsLeft.value <= 0) stopHookCells()
    },
    (HOOK_WINDOW_SECONDS * 1000) / HOOK_CELLS
  )
}

watch(
  () => props.beach && props.bite,
  (inWindow) => (inWindow ? startHookCells() : stopHookCells()),
  { immediate: true }
)
onBeforeUnmount(stopHookCells)

// #285 回答步驟按「問別條」：先讓還沒回來的回答作廢，再回到選魚
function askAnother() {
  emit('leave-answer')
  step.value = STEPS.pick
}

function ask(id) {
  askedId.value = id
  kept.value = new Set()
  step.value = STEPS.ask
  emit('ask', id)
}

// 按一下就換到固定下一步的步驟；reply 依有沒有魚決定，見 stepAfter
const NEXT_STEP = {
  [STEPS.greet]: STEPS.hello,
  [STEPS.hello]: STEPS.chat,
  [STEPS.chat]: STEPS.reply,
  [STEPS.ask]: STEPS.answer,
  [STEPS.found]: STEPS.uncleAsk,
}

// 這一步之後的下一步；沒有下一步（要關掉）為 null
// #247 回答之後網袋空了（拿出確定成功）：家人接著說網袋空了，再按一下才關掉
function stepAfter(current) {
  if (current === STEPS.reply) return props.fish.length ? STEPS.pick : STEPS.noFish
  if (current === STEPS.ask && !props.askedWritten) return STEPS.write
  if (current === STEPS.answer && props.netEmptied) return STEPS.netEmptied
  return NEXT_STEP[current] ?? null
}

// 一步裡有好幾句的（叔叔接話、叔叔的教學或再聊）：還有下一句就往下並回傳 true
function nextLineInStep() {
  const lines = {
    [STEPS.result]: [resultIndex, props.caught?.result],
    [STEPS.uncleTalk]: [uncleIndex, props.uncleTalk?.lines],
  }[step.value]
  if (!lines || lines[0].value >= lines[1].length - 1) return false
  lines[0].value += 1
  return true
}

// 空白鍵或點對話框空白的地方：字還在跑就先整句顯示；否則同一步有下一句就往下、有下一步就換，都沒有就關掉
function next() {
  if (typing.value) {
    finishTyping()
    return
  }
  if (nextLineInStep()) return
  // #284 選魚、先說說看（#293 加海邊「這條要帶回去嗎？」）：要按按鈕才往下；點空白處、按空白鍵不做事，對話框不關（字還在跑時上面已先整句顯示）
  if (BUTTON_STEPS.includes(step.value)) return
  const following = stepAfter(step.value)
  if (!following) {
    emit('activate')
    return
  }
  step.value = following
  // 只在從 ④ 換到 ⑤ 時發一次：之後整句顯示、重繪、看並排都不會再換到這一步（#247 AC 8）
  if (following === STEPS.answer) emit('answered', askedId.value)
}
// #241 抓到寄居蟹後焦點移到水邊橫條的「釣魚」；「釣魚」不能按（網袋滿了）接不到焦點時移到水邊橫條（AC 15）。
// 不在水邊（橫條不在）時不動
// 沒魚咬、魚跑掉時也用它（按鈕不能按時移到橫條）
const castButton = ref(null)
const beachBanner = ref(null)
function focusCast() {
  if (castButton.value && !castButton.value.disabled) castButton.value.focus()
  else beachBanner.value?.focus()
}
// #241 浮標沉下時焦點移到「拉竿」（AC 15）
const hookButton = ref(null)
function focusHook() {
  hookButton.value?.focus()
}

// #284 Home 確認三題都有答了：接到家人的回答（已按「問別條」離開這一步就不接）（同 next() 從 ④ 換到 ⑤，發一次 answered）
function goAnswer() {
  if (step.value !== STEPS.write) return
  step.value = STEPS.answer
  emit('answered', askedId.value)
  // 補齊關窗後焦點移到家人的回答（報讀區），報讀軟體念出這一句
  nextTick(() => readerLine.value?.focus())
}
const readerLine = ref(null)
// 離開「先寫」這一步：還沒回來的重新取作廢
function skipWrite() {
  emit('write-cancel')
  step.value = STEPS.pick
}
const writeButton = ref(null)
// 關掉記錄視窗後沒補齊、或讀不到：焦點回到按鈕
watch(
  () => props.writeStatus,
  async (status) => {
    if (status !== 'incomplete' && status !== 'failed') return
    await nextTick()
    writeButton.value?.focus()
  }
)
defineExpose({ next, focusCast, focusHook, goAnswer })

// 關掉對話框或換到別的地方：下次從 ① 重新開始。
// 各值分開比對：caught 會跟著網袋、圖鑑重新算出新的物件，只有 key 換了才是換內容（#243）
watch(
  [
    () => props.open,
    () => props.spot,
    () => props.beach,
    () => props.caught?.key,
    () => props.uncleTalk?.key,
  ],
  () => {
    step.value = firstStep()
    resultIndex.value = 0
    uncleIndex.value = 0
    askedId.value = null
    detailOpen.value = false
  }
)

// 點裡面的按鈕不算
function onDialogClick(event) {
  if (!event.target.closest('button')) {
    next()
  }
}

// 關閉細節視窗後焦點回到「誰說的？」
async function closeDetail() {
  detailOpen.value = false
  await nextTick()
  whoSaidButton.value?.focus()
}
</script>

<style scoped>
/* #241 拉竿的倒數條：從滿到空，時間是拉竿窗口（style 給的 animation-duration） */
.island-hook-countdown {
  animation-name: island-hook-countdown;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}
@keyframes island-hook-countdown {
  from {
    width: 100%;
  }
  to {
    width: 0;
  }
}
</style>
