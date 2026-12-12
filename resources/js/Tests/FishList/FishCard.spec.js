import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import FishCard from '@/Components/FishList/FishCard.vue'

vi.mock('@inertiajs/vue3', () => ({
  Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
  usePage: () => ({ props: { auth: { user: null } } }),
}))
vi.mock('@/Components/UI/LazyImage.vue', () => ({
  default: {
    props: ['src', 'alt'],
    template: '<img data-testid="item-image" :src="src" :alt="alt" />',
  },
}))
vi.mock('@/Components/UI/Volume.vue', () => ({ default: { template: '<span />' } }))

const mountCard = (fish) => mount(FishCard, { props: { fish: { id: 7, ...fish } } })

describe('FishCard 顯示值', () => {
  it('顯示魚名與照片，連到詳細頁', () => {
    const wrapper = mountCard({ name: '飛魚', image_url: '/fish.jpg' })

    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('飛魚')
    expect(wrapper.get('[data-testid="item-image"]').attributes('src')).toBe('/fish.jpg')
    expect(wrapper.get('a').attributes('href')).toBe('/fish/7')
  })

  it.each([null, undefined, '', '   '])('魚名為 %j 時顯示「未命名」', (name) => {
    const wrapper = mountCard({ name, image_url: '/fish.jpg' })

    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('未命名')
  })

  it('沒有照片時顯示佔位區塊，卡片仍可點', () => {
    const wrapper = mountCard({ name: '飛魚', image_url: null })

    expect(wrapper.find('[data-testid="item-image"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="item-image-placeholder"]').exists()).toBe(true)
    expect(wrapper.get('a').attributes('href')).toBe('/fish/7')
  })

  it('gated 時點擊 emit blocked，不 gated 時不會', () => {
    const gated = mount(FishCard, { props: { fish: { id: 7, name: '飛魚' }, gated: true } })
    gated.get('a').element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(gated.emitted('blocked')).toHaveLength(1)

    const open = mountCard({ name: '飛魚' })
    open.get('a').element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(open.emitted('blocked')).toBeUndefined()
  })
})

describe('FishCard 只顯示第一個名稱，有其他名稱時加「…」', () => {
  const otherNames = (wrapper) => wrapper.find('[data-testid="item-other-names"]')

  it('有 2 個以上不同名稱：名稱欄只有第一個，後面接「…」，報讀軟體念「還有其他名稱」', () => {
    const wrapper = mountCard({ name: '甲、乙、丙', image_url: '/fish.jpg' })

    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('甲')
    const marker = otherNames(wrapper)
    expect(marker.exists()).toBe(true)
    expect(marker.get('[aria-hidden="true"]').text()).toBe('…')
    expect(marker.text()).toContain('還有其他名稱')
    expect(wrapper.findAll('a')).toHaveLength(1)
  })

  it('「…」是綠色粗體、獨立在名稱欄外面，名稱被截斷時它不會跟著被截掉', () => {
    const wrapper = mountCard({ name: '一個非常非常長的名稱一個非常非常長的名稱、乙', image_url: '/fish.jpg' })

    const title = wrapper.get('[data-testid="item-title"]')
    const marker = otherNames(wrapper)
    expect(title.classes()).toContain('truncate')
    expect(title.element.contains(marker.element)).toBe(false)
    expect(marker.classes()).toEqual(expect.arrayContaining(['shrink-0', 'text-brand', 'font-bold']))
    expect(title.classes()).not.toContain('text-brand')
  })

  it.each(['甲', '甲、甲', '、甲', '甲、', ' 甲 、、 甲 '])(
    '魚名為 %j：只有一個名稱，顯示「甲」、沒有「…」',
    (name) => {
      const wrapper = mountCard({ name, image_url: '/fish.jpg' })

      expect(wrapper.get('[data-testid="item-title"]').text()).toBe('甲')
      expect(otherNames(wrapper).exists()).toBe(false)
    }
  )

  it.each(['、', ' 、 、 '])('魚名為 %j：拆完沒有名稱，顯示「未命名」、沒有「…」', (name) => {
    const wrapper = mountCard({ name, image_url: '/fish.jpg' })

    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('未命名')
    expect(otherNames(wrapper).exists()).toBe(false)
  })

  it('gated 時有「…」的卡片點擊仍 emit blocked', () => {
    const gated = mount(FishCard, { props: { fish: { id: 7, name: '甲、乙' }, gated: true } })
    gated.get('a').element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))

    expect(gated.emitted('blocked')).toHaveLength(1)
  })
})
