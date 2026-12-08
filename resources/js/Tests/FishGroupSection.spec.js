import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import FishGroupSection from '@/Components/FishDetail/FishGroupSection.vue'

vi.mock('@inertiajs/vue3', () => ({
  Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
  usePage: () => ({ props: {} }),
}))
vi.mock('@/Components/UI/Volume.vue', () => ({
  default: { template: '<span data-testid="volume" />' },
}))

const makeGroup = (fish, overrides = {}) => ({ id: 7, name: '飛魚類', fish, ...overrides })
const photoFish = (id, name, extra = {}) => ({
  id,
  name,
  image_url: `/img/${id}.jpg`,
  display_image_position: null,
  display_image_scale: null,
  ...extra,
})

const mountSection = (group, props = {}) =>
  mount(FishGroupSection, { props: { group, canManage: false, ...props } })

// 報讀軟體念的連結名稱：連結內文字加上照片的 alt（aria-hidden 的區塊不念）
const accessibleName = (link) => {
  const parts = []
  const walk = (node) => {
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent.trim())
    if (node.nodeType !== Node.ELEMENT_NODE || node.getAttribute('aria-hidden') === 'true') return
    if (node.tagName === 'IMG') parts.push(node.getAttribute('alt') ?? '')
    node.childNodes.forEach(walk)
  }
  walk(link)
  return parts.filter(Boolean).join(' ')
}

describe('FishGroupSection 內容', () => {
  it('標題是「總稱：<名稱>」，說明的 N 是其他魚的條數（不含自己）', () => {
    const wrapper = mountSection(
      makeGroup([photoFish(2, '甲'), photoFish(3, '乙'), photoFish(4, '丙')])
    )

    const heading = wrapper.get('h2')
    expect(heading.text()).toBe('總稱：飛魚類')
    expect(wrapper.get('[data-testid="group-summary"]').text()).toBe(
      '同屬總稱「飛魚類」的還有 3 條魚（不一定是同一種）'
    )
  })

  it('只有一條魚時改寫說明，不出現「還有 0 條」，也沒有卡片區', () => {
    const wrapper = mountSection(makeGroup([]))

    expect(wrapper.get('[data-testid="group-summary"]').text()).toBe(
      '總稱「飛魚類」底下目前只有這一條魚'
    )
    expect(wrapper.text()).not.toContain('還有 0 條')
    expect(wrapper.find('[data-testid="group-fish-grid"]').exists()).toBe(false)
    expect(wrapper.findAll('a')).toHaveLength(0)
  })

  it('兩欄照片卡依傳入順序排列，每張連到 /fish/{編號}，同名的魚各一張', () => {
    const wrapper = mountSection(
      makeGroup([photoFish(2, '同名'), photoFish(9, '同名'), photoFish(5, '乙')])
    )

    const grid = wrapper.get('[data-testid="group-fish-grid"]')
    expect(grid.classes()).toContain('grid-cols-2')
    expect(grid.findAll('a').map((a) => a.attributes('href'))).toEqual([
      '/fish/2',
      '/fish/9',
      '/fish/5',
    ])
  })

  it('照片位置與縮放套在卡片照片上', () => {
    const wrapper = mountSection(
      makeGroup([photoFish(2, '甲', { display_image_position: 'top', display_image_scale: 1.5 })])
    )

    const style = wrapper.get('img').attributes('style')
    expect(style).toContain('object-position: top')
    expect(style).toContain('scale(1.5)')
  })
})

describe('FishGroupSection 管理入口', () => {
  it('有管理權限時，上方有「管理分組」連到該總稱的後台編輯頁', () => {
    const wrapper = mountSection(makeGroup([photoFish(2, '甲')]), { canManage: true })

    const link = wrapper.get('[data-testid="tab-edit-actions"] a')
    expect(link.text()).toBe('管理分組')
    expect(link.attributes('href')).toBe('/admin/fish-groups/7/edit')
  })

  it('沒有管理權限時看不到「管理分組」', () => {
    const wrapper = mountSection(makeGroup([photoFish(2, '甲')]), { canManage: false })

    expect(wrapper.find('[data-testid="tab-edit-actions"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('管理分組')
  })
})

describe('FishGroupSection 無障礙', () => {
  it('有照片的卡片（真實 LazyImage）：載入中與載入完成，連結名稱都只念一次魚名', async () => {
    const wrapper = mountSection(makeGroup([photoFish(2, '甲')]))
    const link = wrapper.get('[data-testid="group-fish-grid"] a')

    expect(wrapper.get('img').attributes('alt')).toBe('')
    // 載入中：「資料載入中...」的提示不能進連結名稱
    expect(wrapper.text()).toContain('資料載入中...')
    expect(accessibleName(link.element)).toBe('甲')

    await wrapper.get('img').trigger('load')
    expect(wrapper.text()).not.toContain('資料載入中...')
    expect(accessibleName(link.element)).toBe('甲')
  })

  it('無照片的卡片：佔位區 aria-hidden，連結名稱同樣只有魚名一次', () => {
    const wrapper = mountSection(makeGroup([photoFish(2, '乙', { image_url: null })]))

    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.get('[data-testid="item-image-placeholder"]').attributes('aria-hidden')).toBe(
      'true'
    )
    expect(accessibleName(wrapper.get('[data-testid="group-fish-grid"] a').element)).toBe('乙')
  })

  it('「管理分組」在第一張卡片之前，Tab 順序先管理再卡片', () => {
    const wrapper = mountSection(makeGroup([photoFish(2, '甲'), photoFish(3, '乙')]), {
      canManage: true,
    })

    expect(wrapper.findAll('a').map((a) => a.attributes('href'))).toEqual([
      '/admin/fish-groups/7/edit',
      '/fish/2',
      '/fish/3',
    ])
  })
})

describe('FishGroupSection 照片框比例', () => {
  it('兩欄、照片框用固定寬高比（手機版魚類列表卡片 358×190），有照片與無照片都一樣', () => {
    const wrapper = mountSection(
      makeGroup([photoFish(2, '甲'), photoFish(3, '乙', { image_url: null })])
    )

    const [withPhoto] = wrapper.findAll('[data-testid="item-image-wrapper"]')
    const placeholder = wrapper.get('[data-testid="item-image-placeholder"]')
    expect(wrapper.get('[data-testid="group-fish-grid"]').classes()).toContain('grid-cols-2')
    expect(withPhoto.classes()).toContain('aspect-[358/190]')
    expect(placeholder.classes()).toContain('aspect-[358/190]')
    expect(withPhoto.classes()).not.toContain('h-[190px]')
  })
})
