<!-- filepath: resources/js/Components/FishDetailLeft.vue -->
<template>
  <div class="w-full flex flex-col items-center">
    <!-- 手機使用較小底距，桌面維持較大空間以保持排版 -->
    <div class="w-full relative overflow-hidden">
      <!-- 圖片區域：移除個別圓角，由外層容器控制。調整為 16:9 比例以完整呈現圖片 -->
      <div data-testid="fish-detail-photo" class="relative w-full aspect-video bg-paper-raised border border-rule-strong">
        <LazyImage
          :src="fish.display_image_url || fish.image_url"
          :alt="fish.name"
          wrapperClass="w-full h-full"
          imgClass="w-full h-full object-cover object-center"
          :imgStyle="displayImgStyle"
        />
      </div>

      <!-- 魚名與發音區塊 -->
      <div data-testid="fish-name-row" class="flex flex-wrap items-center gap-2 py-3 border-b border-rule">

         <!-- 魚名 + 發音（綁在一起，優先佔據空間） -->
         <div class="flex min-w-0 items-center gap-3 flex-grow">
           <!-- 多個拼字：拼字後面接著它的播放鈕（拼字 ▶ 拼字 ▶），沒有錄音的拼字只顯示文字 -->
           <h1 v-if="spellingItems.length" class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 break-words font-serif text-elder-title font-bold text-elder-text tracking-tight">
             <span v-for="({ spelling, audio, tags }, index) in spellingItems" :key="spelling" class="inline-flex min-w-0 flex-wrap items-center gap-1">
               <span v-if="index > 0" class="sr-only">、</span>
               <span data-testid="spelling" class="min-w-0 break-words">{{ spelling }}</span>
               <!-- 名稱所屬的部落（田調人員與管理者才有）：標籤是文字，各自播那一組（部落、名稱）的錄音 -->
               <template v-for="tag in tags" :key="tag.tribe">
                 <span data-testid="tribe-tag" class="rounded border border-rule px-1 font-sans text-elder-aux font-normal capitalize text-elder-subtext">{{ tag.tribe }}</span>
                 <Volume v-if="tag.audio" :audioUrl="tag.audio.url" :audioId="tag.audio.id" />
               </template>
               <Volume v-if="!tags.length && audio" :audioUrl="audio.url" :audioId="audio.id" />
             </span>
           </h1>
           <!-- 後端給了名稱清單（主要名稱＋舊名稱＋部落名稱）但沒有標籤與錄音（一般使用者）：名稱照樣全部列出 -->
           <h1 v-else-if="payloadNames.length" class="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 break-words font-serif text-elder-title font-bold text-elder-text tracking-tight">
             <span v-for="(name, index) in payloadNames" :key="name" class="inline-flex min-w-0 items-center">
               <span v-if="index > 0" class="sr-only">、</span>
               <span data-testid="spelling" class="min-w-0 break-words">{{ name }}</span>
             </span>
           </h1>
           <h1 v-else class="min-w-0 break-words font-serif text-elder-title font-bold text-elder-text tracking-tight">{{ fish.name }}</h1>

           <!-- Audio Player -->
           <div v-if="showSingleAudio" class="flex-shrink-0">
               <Volume :audioUrl="singleAudioUrl" />
           </div>
         </div>

          <!-- 麥克風（新增發音）- 同一行最右邊，空間不足時換行；魚名沒有任何拼字時無法新增，不顯示 -->
          <div v-if="hasAudioAccess && spellings.length" class="ml-auto flex items-center gap-1 flex-shrink-0">
             <!-- 錄音入口：存檔後回魚頁（from=fish），多拼字在新增頁先選拼字 -->
             <Link :href="`/fish/${fish.id}/audio/create?from=fish`" class="inline-flex items-center justify-center min-w-touch-secondary min-h-touch-secondary rounded-full text-brand hover:text-brand-dark hover:bg-paper-raised transition" title="新增發音" aria-label="新增發音">
                <svg class="w-6 h-6" aria-hidden="true" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"></path></svg>
             </Link>
          </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import Volume from '@/Components/UI/Volume.vue'
import { pickNameRows } from '@/utils/fishSpellings'
import LazyImage from '@/Components/UI/LazyImage.vue'
import { usePage, Link } from '@inertiajs/vue3'
import { computed } from 'vue'
import { buildImageDisplayStyle } from '@/composables/useImageDisplayStyle'
import { canAccessAudio } from '@/constants/roles'

const props = defineProps({
  fish: Object,
})

const page = usePage()
const user = computed(() => page.props.auth?.user)
const hasAudioAccess = computed(() => canAccessAudio(user.value?.role))

// 每個名稱一列（見 pickNameRows）：名稱有部落標籤時，名稱後面接著每個標籤與它那一組的播放鈕；
// 沒有標籤時，多個名稱是「名稱 ▶ 名稱 ▶」，只有一個名稱是魚名旁一個鈕。
// 所有名稱都對不到錄音（舊資料尚未對應）時，回退到魚的目前發音檔。
const rows = computed(() => pickNameRows(hasAudioAccess.value ? props.fish : { ...props.fish, audios: [] }))
const spellings = computed(() => rows.value.map((row) => row.name))
// 後端組好的名稱（fish.names）：顯示名稱不依賴標籤與錄音，一般使用者也看得到全部名稱
const payloadNames = computed(() => (Array.isArray(props.fish?.names) ? props.fish.names.map((item) => item.name) : []))
const hasTags = computed(() => rows.value.some((row) => row.tags.length > 0))
const hasAnyRecording = computed(() => rows.value.some((row) => row.audio || row.tags.some((tag) => tag.audio)))
// [{ spelling, audio, tags }]：audio 為 null 表示這個名稱沒有錄音；有標籤時標籤一律顯示（即使還沒有錄音）
const spellingItems = computed(() => {
  const useRows = hasTags.value || (rows.value.length > 1 && hasAnyRecording.value)
  if (!useRows) return []
  return rows.value.map((row) => ({ spelling: row.name, audio: row.audio, tags: row.tags }))
})
const singleAudioUrl = computed(() => {
  if (!hasAudioAccess.value) return null
  if (spellingItems.value.length > 0) return null // 已改成各名稱（與各部落標籤）一個鈕
  return rows.value.find((row) => row.audio)?.audio.url ?? props.fish?.audio_url ?? null
})
const showSingleAudio = computed(() => !!singleAudioUrl.value)

const displayImgStyle = computed(() =>
  buildImageDisplayStyle(
    props.fish?.display_capture_record?.image_position,
    props.fish?.display_capture_record?.image_scale,
  )
)
</script>
