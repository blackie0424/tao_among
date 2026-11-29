<template>
  <!-- #238 網袋圖示（設計稿 N1：藍白條紋束口網袋）：袋裡畫出與格數相同的魚影，網目與條紋疊在魚上；
       滿了袋口露出魚尾。count 為 null（讀不到網袋）時不畫魚 -->
  <svg viewBox="0 0 48 48" aria-hidden="true">
    <path d="M17 6 L12 40 M31 6 L36 40" stroke="#c9b99a" stroke-width="2" fill="none" />
    <path
      d="M14 16 Q24 12 34 16 L37 34 Q24 46 11 34 Z"
      fill="#fff"
      stroke="#12394a"
      stroke-width="1.8"
    />
    <g
      v-for="fish in shownFish"
      :key="fish.transform"
      data-testid="net-icon-fish"
      :transform="fish.transform"
    >
      <path :d="fish.body" :fill="fish.color" />
    </g>
    <path v-if="full" data-testid="net-icon-tail" d="M33 15 l4 -6 l1 6 Z" fill="#d9534f" />
    <path d="M13.3 21 Q24 18 34.7 21 L35.4 25 Q24 22 12.6 25 Z" fill="#2f6fd0" opacity="0.75" />
    <path d="M12 29.5 Q24 27 36 29.5 L36.6 33 Q24 30.5 11.4 33 Z" fill="#2f6fd0" opacity="0.75" />
    <path
      d="M18 15 L15 38 M24 14 V41 M30 15 L33 38"
      stroke="#12394a"
      stroke-width="0.6"
      opacity="0.5"
    />
    <path d="M14 16 Q24 12 34 16" stroke="#5bc0eb" stroke-width="3" fill="none" />
  </svg>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  // 網袋格數；null＝讀不到網袋
  count: { type: Number, default: null },
  capacity: { type: Number, required: true },
})

// 第 1、2、3 條魚影的位置與顏色（照設計稿六甲）
const FISH = [
  {
    transform: 'translate(24 33)',
    body: 'M-9 0 Q-2 -5 6 0 Q-2 5 -9 0 Z M6 0 l4 -3 v6 Z',
    color: '#5a7f8c',
  },
  {
    transform: 'translate(20 25) rotate(-12)',
    body: 'M-8 0 Q-2 -4.5 5 0 Q-2 4.5 -8 0 Z M5 0 l3.5 -3 v6 Z',
    color: '#e08a3c',
  },
  {
    transform: 'translate(29 22) rotate(18)',
    body: 'M-7 0 Q-1 -4 5 0 Q-1 4 -7 0 Z M5 0 l3 -2.5 v5 Z',
    color: '#d9534f',
  },
]

const shownFish = computed(() => FISH.slice(0, props.count ?? 0))
const full = computed(() => props.count !== null && props.count >= props.capacity)
</script>
