import { describe, it, expect, vi } from 'vitest'

// jsdom 缺少 matchMedia；Volume 載入時就會用到，所以要在 import 之前補上
vi.hoisted(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {},
    }),
  })
})
import { mount } from '@vue/test-utils'
import FishCard from '@/Components/FishList/FishCard.vue'

// 登入的田調人員：看得到播放鈕。Volume、LazyImage 都用真的，才驗得到實際的焦點與可及名稱
vi.mock('@inertiajs/vue3', () => ({
  Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
  usePage: () => ({ props: { auth: { user: { role: 'editor' } } } }),
}))

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'

// 簡化的可及名稱：略過 aria-hidden、圖片取 alt、有 aria-label 的控制項取 aria-label、其餘取文字
const accessibleName = (node) => {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent.trim()
  if (node.nodeType !== Node.ELEMENT_NODE) return ''
  if (node.getAttribute('aria-hidden') === 'true') return ''
  if (node.tagName === 'IMG') return node.getAttribute('alt') ?? ''
  if (node.getAttribute('aria-label')) return node.getAttribute('aria-label')
  return [...node.childNodes].map(accessibleName).join('')
}

const mountCard = (fish) =>
  mount(FishCard, { props: { fish: { id: 7, image_url: '/storage/images/fish.jpg', ...fish } }, attachTo: document.body })

describe('FishCard 的可及名稱與鍵盤停駐點', () => {
  it('有照片、有其他名稱：連結的可及名稱依序念出所有名稱，魚名不重複', () => {
    const wrapper = mountCard({ name: '甲、乙', names: ['甲', '乙'] })

    expect(wrapper.get('img').attributes('alt')).toBe('')
    // 名稱之間有只給報讀軟體的「，」，不會被念成一個名稱；視覺上名稱各佔一行
    expect(accessibleName(wrapper.get('a').element)).toBe('甲，乙')
    expect(wrapper.findAll('a [data-testid="item-title"], a [data-testid="item-other-name"]').map((el) => el.text())).toEqual(['甲', '乙'])
    wrapper.unmount()
  })

  it('有照片、只有一個名稱：連結的可及名稱只有魚名，一次', () => {
    const wrapper = mountCard({ name: '甲' })

    expect(accessibleName(wrapper.get('a').element)).toBe('甲')
    wrapper.unmount()
  })

  it('沒有音檔：整張卡片只有連結一個鍵盤停駐點，其他名稱不可聚焦', () => {
    const wrapper = mountCard({ name: '甲、乙' })

    expect(wrapper.element.querySelectorAll(FOCUSABLE)).toHaveLength(1)
    expect(wrapper.get('[data-testid="item-other-name"]').element.querySelector(FOCUSABLE)).toBeNull()
    wrapper.unmount()
  })

  it('有音檔：停駐點是連結加播放鈕共 2 個，有沒有其他名稱都一樣，播放鈕仍可用鍵盤操作', () => {
    const withMarker = mountCard({ name: '甲、乙', audio_url: '/storage/audio/a.mp3' })
    const withoutMarker = mountCard({ name: '甲', audio_url: '/storage/audio/a.mp3' })

    for (const wrapper of [withMarker, withoutMarker]) {
      const stops = [...wrapper.element.querySelectorAll(FOCUSABLE)]
      expect(stops).toHaveLength(2)
      expect(stops[0].tagName).toBe('A')
      expect(stops[1].getAttribute('role')).toBe('button')
      expect(stops[1].getAttribute('tabindex')).toBe('0')
    }
    withMarker.unmount()
    withoutMarker.unmount()
  })
})
