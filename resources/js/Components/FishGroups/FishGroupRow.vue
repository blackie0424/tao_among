<template>
  <section
    :data-testid="`group-${group.id}`"
    :aria-label="`${group.name}，${group.fish.length} 條`"
    class="border-t border-rule py-4"
  >
    <h2 class="mb-3 flex items-baseline gap-3">
      <span class="font-serif text-elder-name font-bold text-elder-text">{{ group.name }}</span>
      <span class="text-elder-body text-elder-subtext">{{ group.fish.length }} 條</span>
    </h2>

    <div
      ref="scroller"
      data-testid="row-scroller"
      class="flex snap-x snap-mandatory items-stretch gap-3 overflow-x-auto pb-2"
      @scroll.passive="measure"
      @focusin="revealFocused"
    >
      <FishStackCard
        v-for="(item, index) in group.fish"
        :key="item.id"
        :fish="item"
        :tribe-count="tribeCount"
        :note-front="frontId === item.id"
        :hint="index === 0"
        :reduced-motion="reducedMotion"
        class="w-[calc(100%-48px)] flex-none snap-start sm:w-[280px]"
        @toggle="$emit('toggle', $event)"
      />
    </div>

    <div v-if="group.fish.length > 1" class="mt-2 flex items-center gap-3">
      <p data-testid="row-position" class="mr-auto text-elder-body text-elder-subtext">
        {{ position.label }}
      </p>
      <button
        type="button"
        data-testid="row-prev"
        class="min-h-touch-secondary border border-brand px-4 text-elder-body text-brand enabled:hover:border-brand-dark enabled:hover:text-brand-dark disabled:border-rule disabled:text-elder-subtext"
        :disabled="!position.canPrev"
        @click="scrollToLeft(position.prevLeft)"
      >
        上一條
      </button>
      <button
        type="button"
        data-testid="row-next"
        class="min-h-touch-secondary border border-brand px-4 text-elder-body text-brand enabled:hover:border-brand-dark enabled:hover:text-brand-dark disabled:border-rule disabled:text-elder-subtext"
        :disabled="!position.canNext"
        @click="scrollToLeft(position.nextLeft)"
      >
        下一條
      </button>
    </div>
  </section>
</template>

<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'
import FishStackCard from '@/Components/FishGroups/FishStackCard.vue'
import { isFullyVisible, rowPosition } from '@/utils/fishGroupRowPosition'

const props = defineProps({
  // { id, name, fish: [...] }
  group: { type: Object, required: true },
  tribeCount: { type: Number, required: true },
  // 整頁唯一「便利貼在前」的魚編號
  frontId: { type: Number, default: null },
  reducedMotion: { type: Boolean, default: false },
})

defineEmits(['toggle'])

const scroller = ref(null)
const cardElements = () => [...scroller.value.querySelectorAll('[data-testid^="fish-card-"]')]

// 卡在「捲動區內容」裡的位置：畫面位置減去捲動區的畫面位置，再加回已捲動的距離。
// 不用 offsetLeft：它的基準是有定位的祖先（版面），會帶進頁面左側的位移
const cardBox = (el) => {
  const rect = el.getBoundingClientRect()
  return {
    left: rect.left - scroller.value.getBoundingClientRect().left + scroller.value.scrollLeft,
    width: rect.width,
  }
}

const readLayout = () => ({
  viewportWidth: scroller.value.clientWidth,
  scrollLeft: scroller.value.scrollLeft,
  cards: cardElements().map(cardBox),
})

const position = ref(
  rowPosition({
    viewportWidth: 0,
    scrollLeft: 0,
    cards: props.group.fish.map(() => ({ left: 0, width: 0 })),
  })
)

const measure = () => {
  if (scroller.value) position.value = rowPosition(readLayout())
}

const scrollToLeft = (left) => {
  scroller.value.scrollTo({ left, behavior: props.reducedMotion ? 'auto' : 'smooth' })
}

// Tab 走到不完整可見的卡時，把那張捲到開頭
const revealFocused = (event) => {
  const cardEl = event.target.closest('[data-testid^="fish-card-"]')
  if (!cardEl) return
  const { clientWidth: viewportWidth, scrollLeft } = scroller.value
  const card = cardBox(cardEl)
  if (!isFullyVisible(card, scrollLeft, scrollLeft + viewportWidth)) scrollToLeft(card.left)
}

onMounted(() => {
  measure()
  window.addEventListener('resize', measure)
})

onBeforeUnmount(() => window.removeEventListener('resize', measure))
</script>
