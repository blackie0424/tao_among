import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import ItemCard from '@/Components/UI/ItemCard.vue'

vi.mock('@inertiajs/vue3', () => ({
  Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
  usePage: () => ({ props: {} }),
}))
vi.mock('@/Components/UI/Volume.vue', () => ({
  default: { template: '<span data-testid="volume" />' },
}))

const mountFish = (props) =>
  mount(ItemCard, { props: { href: '/fish/1', title: '飛魚', variant: 'fish', ...props } })

// 真實 LazyImage：每次圖片 error 會依序 fallback（響應式 webp → 原始 webp → 原格式），最後才失敗
const failImageUntilPlaceholder = async (wrapper) => {
  for (let i = 0; i < 6; i++) {
    const img = wrapper.find('img')
    if (!img.exists()) return
    await img.trigger('error')
    await nextTick()
  }
}

describe('ItemCard fish 版', () => {
  it('圖高 190px、不用卡片陰影，魚名宋體 22px 且下方有細線', () => {
    const wrapper = mountFish({ imageUrl: '/fish.jpg' })

    expect(wrapper.get('[data-testid="item-image-wrapper"]').classes()).toContain('h-[190px]')
    expect(wrapper.html()).not.toContain('shadow')
    const name = wrapper.get('[data-testid="item-title"]')
    expect(name.classes()).toEqual(expect.arrayContaining(['font-serif', 'text-elder-name']))
    expect(name.element.closest('.border-b')).not.toBeNull()
  })

  it.each([null, ''])('圖片為 %j 時顯示 190px 佔位區塊', (imageUrl) => {
    const wrapper = mountFish({ imageUrl })

    const placeholder = wrapper.get('[data-testid="item-image-placeholder"]')
    expect(placeholder.classes()).toEqual(expect.arrayContaining(['h-[190px]', 'bg-rule']))
    expect(wrapper.find('img').exists()).toBe(false)
  })

  it('真實 LazyImage 最終載入失敗：改顯示佔位區塊，標題與連結仍在', async () => {
    const wrapper = mountFish({ imageUrl: '/storage/images/fish.jpg' })
    expect(wrapper.find('img').exists()).toBe(true)

    await failImageUntilPlaceholder(wrapper)

    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.get('[data-testid="item-image-placeholder"]').classes()).toContain('h-[190px]')
    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('飛魚')
    expect(wrapper.get('a').attributes('href')).toBe('/fish/1')
  })

  it('有發音時渲染發音鈕，顏色由 Volume 統一提供，不再另加魚清單專用的包裹', () => {
    const wrapper = mountFish({ imageUrl: '/a.jpg', audioUrl: '/a.mp3' })
    expect(wrapper.find('[data-testid="volume"]').exists()).toBe(true)
    expect(wrapper.find('.fish-volume').exists()).toBe(false)
  })

  it('沒有發音時不渲染發音鈕', () => {
    expect(mountFish({ imageUrl: '/a.jpg' }).find('[data-testid="volume"]').exists()).toBe(false)
  })

  it('圖片網址換掉後重新顯示圖片', async () => {
    const wrapper = mountFish({ imageUrl: '/storage/images/a.jpg' })
    await failImageUntilPlaceholder(wrapper)
    expect(wrapper.find('img').exists()).toBe(false)

    await wrapper.setProps({ imageUrl: '/storage/images/b.jpg' })

    expect(wrapper.find('img').exists()).toBe(true)
  })
})

describe('ItemCard 預設版（主題頁等）維持原樣式', () => {
  it('170px、白底陰影卡片，圖片失敗不換成佔位區塊', () => {
    const wrapper = mount(ItemCard, {
      props: { href: '/item/1', title: '主題', imageUrl: '/a.jpg' },
    })

    expect(wrapper.get('[data-testid="item-image-wrapper"]').classes()).toContain('h-[170px]')
    expect(wrapper.html()).toContain('shadow-md')
  })

  it('預設版的發音鈕同樣沒有專用包裹', () => {
    const wrapper = mount(ItemCard, {
      props: { href: '/item/1', title: '主題', audioUrl: '/a.mp3' },
    })
    expect(wrapper.find('.fish-volume').exists()).toBe(false)
  })
})

describe('ItemCard 需登入時攔截點擊（AC 7–9）', () => {
  const click = (wrapper) => {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    wrapper.get('a').element.dispatchEvent(event)
    return event
  }

  it('gated 時點擊被攔下（不導向詳細頁）並 emit blocked，帶出被點的連結', () => {
    const wrapper = mountFish({ imageUrl: '/a.jpg', gated: true })
    const event = click(wrapper)
    expect(event.defaultPrevented).toBe(true)
    expect(wrapper.emitted('blocked')).toHaveLength(1)
    expect(wrapper.emitted('blocked')[0][0]).toBe(wrapper.get('a').element)
  })

  it('不 gated（已開通）時不攔截、不 emit', () => {
    const wrapper = mountFish({ imageUrl: '/a.jpg' })
    const event = click(wrapper)
    expect(event.defaultPrevented).toBe(false)
    expect(wrapper.emitted('blocked')).toBeUndefined()
  })
})

describe('ItemCard 照片說明（imageAlt）', () => {
  it('不傳時照片說明維持魚名，魚類列表與主題頁不受影響', () => {
    const wrapper = mountFish({ imageUrl: '/fish.jpg' })

    expect(wrapper.get('img').attributes('alt')).toBe('飛魚')
  })

  it('傳空字串時照片說明為空，連結的無障礙名稱只剩魚名一次', () => {
    const wrapper = mountFish({ imageUrl: '/fish.jpg', imageAlt: '' })

    expect(wrapper.get('img').attributes('alt')).toBe('')
    expect(wrapper.get('[data-testid="item-title"]').text()).toBe('飛魚')
  })
})

describe('ItemCard 載入中提示的報讀（只在 imageAlt 設定時隱藏）', () => {
  const loadingHint = (wrapper) => wrapper.find('.absolute.inset-0')

  it('不傳 imageAlt（魚類列表、主題頁）：載入中提示維持原樣，不隱藏', () => {
    const wrapper = mountFish({ imageUrl: '/fish.jpg' })

    expect(wrapper.text()).toContain('資料載入中...')
    expect(loadingHint(wrapper).attributes('aria-hidden')).toBeUndefined()
  })

  it('傳 imageAlt=""（同組的魚卡）：載入中提示對報讀隱藏', () => {
    const wrapper = mountFish({ imageUrl: '/fish.jpg', imageAlt: '' })

    expect(loadingHint(wrapper).attributes('aria-hidden')).toBe('true')
  })
})

describe('ItemCard 照片框寬高比（imageAspect）', () => {
  const frame = (wrapper) => wrapper.get('[data-testid="item-image-wrapper"]')

  it('不傳時照片框固定 190px 高（魚類列表、主題頁不變）', () => {
    const wrapper = mountFish({ imageUrl: '/fish.jpg' })

    expect(frame(wrapper).classes()).toContain('h-[190px]')
    expect(frame(wrapper).classes().some((c) => c.startsWith('aspect-'))).toBe(false)
  })

  it('傳入比例時，照片框與佔位區塊改用該比例、不再固定 190px 高', () => {
    const withImage = mountFish({ imageUrl: '/fish.jpg', imageAspect: 'aspect-[358/190]' })
    const placeholder = mountFish({ imageUrl: null, imageAspect: 'aspect-[358/190]' })

    expect(frame(withImage).classes()).toContain('aspect-[358/190]')
    expect(frame(withImage).classes()).not.toContain('h-[190px]')
    const hole = placeholder.get('[data-testid="item-image-placeholder"]')
    expect(hole.classes()).toContain('aspect-[358/190]')
    expect(hole.classes()).not.toContain('h-[190px]')
  })
})

describe('ItemCard 其他名稱（otherNames，#350 AC 20）', () => {
  it('fish 版：主要名稱 22px 宋體粗體；其他名稱每個一行、18px 次要字色，沒有「…」', () => {
    const wrapper = mountFish({ imageUrl: '/fish.jpg', otherNames: ['Bb', 'Cc'] })

    const title = wrapper.get('[data-testid="item-title"]')
    expect(title.text()).toBe('飛魚')
    expect(title.classes()).toEqual(expect.arrayContaining(['font-serif', 'text-elder-name', 'font-bold']))
    const others = wrapper.findAll('[data-testid="item-other-name"]')
    expect(others.map((o) => o.text())).toEqual(['Bb', 'Cc'])
    for (const other of others) {
      expect(other.classes()).toEqual(expect.arrayContaining(['text-elder-body', 'text-elder-subtext']))
      expect(other.element.tagName).toBe('DIV') // 每個名稱獨佔一行
    }
    expect(wrapper.text()).not.toContain('…')
  })

  it('名稱過長時換行，不截斷', () => {
    const wrapper = mountFish({ imageUrl: '/fish.jpg', title: '一個非常非常長的名稱'.repeat(5), otherNames: ['另一個非常長的名稱'.repeat(5)] })

    expect(wrapper.get('[data-testid="item-title"]').classes()).toContain('break-words')
    expect(wrapper.get('[data-testid="item-title"]').classes()).not.toContain('truncate')
    expect(wrapper.get('[data-testid="item-other-name"]').classes()).toContain('break-words')
  })

  it('沒傳 otherNames：只有主要名稱，有發音鈕時仍在卡片最右邊', () => {
    const wrapper = mountFish({ imageUrl: '/fish.jpg', audioUrl: '/a.mp3' })

    expect(wrapper.find('[data-testid="item-other-name"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="volume"]').exists()).toBe(true)
  })
})
