<template>
  <!-- 卡片內已有魚名文字，照片 alt 留空，報讀軟體才不會把魚名念兩次 -->
  <ItemCard
    :href="`/fish/${fish.id}`"
    :imageUrl="fish.display_image_url || fish.image_url"
    :title="displayName"
    imageAlt=""
    :hasOtherNames="hasOtherNames"
    :imageStyle="displayImgStyle"
    :audioUrl="hasAudioAccess ? fish.audio_url : null"
    :index="index"
    variant="fish"
    :gated="gated"
    @blocked="$emit('blocked', $event)"
  />
</template>

<script setup>
import ItemCard from '@/Components/UI/ItemCard.vue'
import { computed } from 'vue'
import { buildImageDisplayStyle } from '@/composables/useImageDisplayStyle'
import { usePage } from '@inertiajs/vue3'
import { canAccessAudio } from '@/constants/roles'
import { splitFishName } from '@/utils/fishSpellings'

const props = defineProps({
  fish: {
    type: Object,
    required: true,
  },
  index: {
    type: Number,
    default: 0,
  },
  gated: {
    type: Boolean,
    default: false,
  },
})

defineEmits(['blocked'])

const displayImgStyle = computed(() =>
  buildImageDisplayStyle(props.fish.display_image_position, props.fish.display_image_scale)
)

const UNNAMED_FISH = '未命名'
// 清單只顯示第一個名稱；還有其他名稱時，ItemCard 在後面接「…」
const names = computed(() => splitFishName(props.fish.name))
const displayName = computed(() => names.value[0] ?? UNNAMED_FISH)
const hasOtherNames = computed(() => names.value.length > 1)

const hasAudioAccess = computed(() => canAccessAudio(usePage().props.auth?.user?.role))
</script>
