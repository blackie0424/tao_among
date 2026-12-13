<template>
  <Head :title="`${fish.name}・管理發音`" />

  <FishAppLayout
    :pageTitle="`${fish.name}・管理發音`"
    :mobileBackUrl="`/fish/${fish.id}?tab=audio`"
    mobileBackText="魚類資料"
  >
    <div class="mx-auto max-w-3xl">
      <h1 class="font-serif text-elder-title text-elder-text">{{ fish.name }}・管理發音</h1>

      <p v-if="audioGroups.length === 0" class="mt-6 text-elder-body text-elder-text">
        這隻魚還沒有名稱，請先
        <Link :href="`/fish/${fish.id}/edit`" class="text-brand underline">編輯名稱</Link>。
      </p>

      <section
        v-for="group in audioGroups"
        :key="groupKey(group)"
        class="mt-6 border-t border-rule pt-4"
        :data-testid="`name-group-${group.name}`"
      >
        <div class="flex items-center justify-between gap-3">
          <h2 class="font-serif text-elder-name font-bold text-elder-text">
            <span v-if="group.tribe" class="mr-2 font-sans text-elder-body font-normal capitalize text-elder-subtext" data-testid="group-tribe">{{ group.tribe }}</span
            >{{ group.name }}
          </h2>
          <Link
            :href="createUrl(group)"
            class="inline-flex min-h-touch-secondary items-center bg-brand px-4 text-elder-body font-bold text-white hover:bg-brand-dark"
          >
            ＋ 新增發音
          </Link>
        </div>
        <p v-if="group.audios.length === 0" class="mt-3 text-elder-body text-elder-subtext">還沒有錄音</p>
        <AudioClipRow
          v-for="audio in group.audios"
          :key="audio.id"
          :audio="audio"
          :fishId="fish.id"
          :tribes="tribes"
          :isCurrent="isCurrent(group, audio)"
        >
          <template v-if="canSetCurrent(group, audio)" #extra>
            <button
              type="button"
              class="min-h-touch-secondary text-elder-body text-brand underline"
              @click="setCurrent(audio)"
            >
              設為魚頁使用
            </button>
          </template>
        </AudioClipRow>
      </section>

      <section v-if="unassignedAudios.length" class="mt-6 border-t border-rule pt-4" data-testid="unassigned">
        <h2 class="text-elder-body font-bold text-elder-text">{{ tribeMode ? '未對應（部落與名稱）' : '未對應名稱' }}</h2>
        <AudioClipRow
          v-for="audio in unassignedAudios"
          :key="audio.id"
          :audio="audio"
          :fishId="fish.id"
          :tribes="tribes"
        >
          <template v-if="tribeMode" #extra>
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-elder-body text-elder-subtext" data-testid="unmatched-label">
                {{ audio.locate || '部落不明' }}／{{ audio.spoken_name || '沒有名稱' }}
              </span>
              <!-- 主要發音只代表這一組（部落、名稱）的主要一段；魚頁實際播哪一段要看這一組有沒有對上部落名稱 -->
              <span v-if="audio.is_primary" class="text-elder-aux text-elder-subtext" data-testid="group-primary">此組的主要發音</span>
              <button
                v-if="audio.spoken_name && !audio.is_primary"
                type="button"
                class="min-h-touch-secondary text-elder-body text-brand underline"
                @click="setCurrent(audio)"
              >
                設為魚頁使用
              </button>
              <select
                v-model="assignTribe[audio.id]"
                @change="syncAssignName(audio)"
                class="min-h-touch-secondary border border-rule-strong bg-paper-raised px-2 text-elder-body"
                aria-label="改派到部落"
              >
                <option :value="undefined" disabled>選部落</option>
                <option v-for="tribe in tribes" :key="tribe" :value="tribe">{{ tribe }}</option>
              </select>
              <select
                v-model="assignTo[audio.id]"
                class="min-h-touch-secondary border border-rule-strong bg-paper-raised px-2 text-elder-body"
                aria-label="改派到名稱"
              >
                <option :value="undefined" disabled>選名稱</option>
                <option v-for="name in namesFor(audio)" :key="name" :value="name">{{ name }}</option>
              </select>
              <button
                type="button"
                class="min-h-touch-secondary px-2 text-elder-body text-brand underline disabled:opacity-50"
                :disabled="!canAssign(audio)"
                @click="assign(audio)"
              >
                改派
              </button>
            </div>
          </template>
          <template v-else #extra>
            <div class="flex items-center gap-2">
              <select
                v-model="assignTo[audio.id]"
                class="min-h-touch-secondary border border-rule-strong bg-paper-raised px-2 text-elder-body"
                :aria-label="`把這段錄音指派到名稱`"
              >
                <option :value="undefined" disabled>選名稱</option>
                <option v-for="group in audioGroups" :key="group.name" :value="group.name">{{ group.name }}</option>
              </select>
              <button
                type="button"
                class="min-h-touch-secondary px-2 text-elder-body text-brand underline disabled:opacity-50"
                :disabled="!assignTo[audio.id]"
                @click="assign(audio)"
              >
                指派名稱
              </button>
            </div>
          </template>
        </AudioClipRow>
      </section>
    </div>
  </FishAppLayout>
</template>

<script setup>
import { reactive } from 'vue'
import { Head, Link, router } from '@inertiajs/vue3'
import FishAppLayout from '@/Layouts/FishAppLayout.vue'
import AudioClipRow from '@/Components/FishAudio/AudioClipRow.vue'
import { chooseRecording } from '@/utils/fishSpellings'

const props = defineProps({
  fish: { type: Object, required: true },
  audioGroups: { type: Array, default: () => [] },
  unassignedAudios: { type: Array, default: () => [] },
  tribes: { type: Array, default: () => [] },
  // 魚有部落名稱時為 true：依（部落、名稱）分組，未對應要同時選部落與名稱
  tribeMode: { type: Boolean, default: false },
  tribeNames: { type: Object, default: null },
})

const assignTo = reactive({})
const assignTribe = reactive({})

const groupKey = (group) => `${group.tribe ?? ''}|${group.name}`
const createUrl = (group) =>
  `/fish/${props.fish.id}/audio/create?name=${encodeURIComponent(group.name)}` +
  (group.tribe ? `&tribe=${encodeURIComponent(group.tribe)}` : '')
// 改派時名稱只能選所選部落的名稱
const namesFor = (audio) => props.tribeNames?.[assignTribe[audio.id]] ?? []
// 換部落後，原本選的名稱不在新部落就清掉（選單不再列它，按鈕也不能送出舊值）
function syncAssignName(audio) {
  if (!namesFor(audio).includes(assignTo[audio.id])) assignTo[audio.id] = undefined
}
const canAssign = (audio) => !!assignTribe[audio.id] && namesFor(audio).includes(assignTo[audio.id])

// 魚頁目前使用的那一段（主要發音，維持現狀；是否調整見 #174）

// 一個拼字有兩段以上錄音才需要指定魚頁用哪一段：標示指定的那段（沒指定就是最早的一段），其他段可以指定。
// 只有一段錄音的拼字不顯示標示也不顯示按鈕；未對應名稱的錄音要先指派名稱。
const needsChoice = (group) => group.audios.length >= 2
const isCurrent = (group, audio) => needsChoice(group) && chooseRecording(group.audios)?.id === audio.id
const canSetCurrent = (group, audio) => needsChoice(group) && !isCurrent(group, audio)

function setCurrent(audio) {
  router.put(`/fish/${props.fish.id}/audio/${audio.id}/set-base`)
}

function assign(audio) {
  const payload = { name: assignTo[audio.id] }
  if (props.tribeMode) payload.tribe = assignTribe[audio.id]
  router.put(`/fish/${props.fish.id}/audio/${audio.id}/name`, payload)
}
</script>
