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

describe('FishCard 顯示這條魚的所有名稱（#350 AC 20，取代 #348 的只顯示第一個加「…」）', () => {
  const otherNames = (wrapper) => wrapper.findAll('[data-testid="item-other-name"]').map((o) => o.text())

  it('後端給了 names：主要名稱在標題，其他名稱各一行，沒有「…」', () => {
    const wrapper = mountCard({ name: '甲、乙', names: ['甲', '乙', '丙'], image_url: '/fish.jpg' })

    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('甲')
    expect(otherNames(wrapper)).toEqual(['乙', '丙'])
    expect(wrapper.text()).not.toContain('…')
    expect(wrapper.findAll('a')).toHaveLength(1)
  })

  it('沒有 names（舊資料或快取）：用魚名拆出的名稱，全部列出', () => {
    const wrapper = mountCard({ name: '甲、乙、丙', image_url: '/fish.jpg' })

    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('甲')
    expect(otherNames(wrapper)).toEqual(['乙', '丙'])
  })

  it.each(['甲', '甲、甲', '、甲', '甲、', ' 甲 、、 甲 '])('魚名為 %j：只有一個名稱，顯示「甲」、沒有其他名稱', (name) => {
    const wrapper = mountCard({ name, image_url: '/fish.jpg' })

    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('甲')
    expect(otherNames(wrapper)).toEqual([])
  })

  it.each(['、', ' 、 、 '])('魚名為 %j：拆完沒有名稱，顯示「未命名」', (name) => {
    const wrapper = mountCard({ name, image_url: '/fish.jpg' })

    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('未命名')
    expect(otherNames(wrapper)).toEqual([])
  })

  it('主要名稱是空的、只有部落名稱：第一個部落名稱當標題', () => {
    const wrapper = mountCard({ name: '', names: ['Only', 'Two'], image_url: '/fish.jpg' })

    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('Only')
    expect(otherNames(wrapper)).toEqual(['Two'])
  })

  it('gated 時有其他名稱的卡片點擊仍 emit blocked', () => {
    const gated = mount(FishCard, { props: { fish: { id: 7, name: '甲、乙' }, gated: true } })
    gated.get('a').element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))

    expect(gated.emitted('blocked')).toHaveLength(1)
  })
})
