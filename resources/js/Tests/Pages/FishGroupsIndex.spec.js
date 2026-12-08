import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import Index from '@/Pages/FishGroups/Index.vue'
import { FISH_GROUP_EXPANSION_KEY } from '@/composables/useFishGroupExpansion'

vi.mock('@inertiajs/vue3', () => ({
  Head: { template: '<div />' },
  Link: { template: '<a :href="href"><slot /></a>', props: ['href'] },
}))

vi.mock('@/Layouts/FishAppLayout.vue', () => ({
  default: {
    name: 'FishAppLayout',
    props: ['pageTitle', 'mobileBackUrl', 'mobileBackText'],
    template: '<main><slot /></main>',
  },
}))

const fish = (id, name, tribal_classifications = []) => ({
  id,
  name,
  image_url: `https://img.example/${id}.jpg`,
  tribal_classifications,
})
const row = (tribe, food_category, processing_method) => ({
  tribe,
  food_category,
  processing_method,
})

const groups = [
  {
    id: 3,
    name: 'arayo',
    fish_count: 3,
    fish: [
      fish(31, 'arayo', [row('ivalino', 'oyod', '去魚鱗'), row('yayo', 'rahet', '')]),
      fish(32, 'sosowen'),
      fish(33, 'zz'),
    ],
  },
  { id: 7, name: 'ilek', fish_count: 1, fish: [fish(71, 'ilek', [row('iratay', '', '剝皮')])] },
]
const ungrouped = [fish(91, 'acipalapa'), fish(92, 'alilis')]

let reducedMotion = false

const mountIndex = (props = { groups, ungrouped, tribe_count: 6 }) =>
  mount(Index, { props, attachTo: document.body })

const get = (wrapper, testId) => wrapper.get(`[data-testid="${testId}"]`)
const card = (wrapper, id) => get(wrapper, `fish-card-${id}`)
const toggleOf = (wrapper, id) => card(wrapper, id).get('[data-testid="note-toggle"]')
const faceOf = (wrapper, id, face) => card(wrapper, id).get(`[data-testid="${face}-face"]`)
const front = (wrapper, id) => card(wrapper, id).attributes('data-front')
const announced = (wrapper) => get(wrapper, 'flip-announcer').text()
const ungroupedOpen = (wrapper) => get(wrapper, 'group-ungrouped').element.open
const toggleUngrouped = async (wrapper) => {
  const details = get(wrapper, 'group-ungrouped').element
  details.open = !details.open
  details.dispatchEvent(new Event('toggle'))
  await nextTick()
}
const stored = () => JSON.parse(sessionStorage.getItem(FISH_GROUP_EXPANSION_KEY))

// jsdom 沒有版面：給捲動區與卡片固定的畫面位置，再觸發 scroll。
// 捲動區本身離頁面左邊 pageOffset（版面的 px-4 等），卡片的畫面位置會隨捲動往左移，
// 程式要換算成「捲動區內容」的座標，不能直接用 offsetLeft（基準是有定位的祖先，不是捲動區）
const layoutRow = async (
  wrapper,
  groupId,
  { viewportWidth, scrollLeft, cardWidth, gap, pageOffset = 16 }
) => {
  const scroller = get(wrapper, `group-${groupId}`).get('[data-testid="row-scroller"]').element
  Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: viewportWidth })
  scroller.scrollLeft = scrollLeft
  scroller.getBoundingClientRect = () => ({ left: pageOffset, width: viewportWidth })
  scroller.querySelectorAll('[data-testid^="fish-card-"]').forEach((el, i) => {
    Object.defineProperty(el, 'offsetLeft', {
      configurable: true,
      value: pageOffset + i * (cardWidth + gap),
    })
    Object.defineProperty(el, 'offsetWidth', { configurable: true, value: cardWidth })
    el.getBoundingClientRect = () => ({
      left: pageOffset + i * (cardWidth + gap) - scroller.scrollLeft,
      width: cardWidth,
    })
  })
  scroller.scrollTo = vi.fn()
  scroller.dispatchEvent(new Event('scroll'))
  await nextTick()
  return scroller
}

beforeEach(() => {
  sessionStorage.clear()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
  reducedMotion = false
  window.matchMedia = vi.fn((query) => ({
    matches: query.includes('reduce') && reducedMotion,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
})

afterEach(() => {
  delete window.matchMedia
})

describe('FishGroups/Index 每排（AC 1）', () => {
  it('標題、返回首頁；每個總稱一排，排序照後端，排內魚卡照後端順序', () => {
    const wrapper = mountIndex()

    expect(wrapper.get('h1').text()).toBe('依總稱分組')
    expect(wrapper.getComponent({ name: 'FishAppLayout' }).props()).toMatchObject({
      mobileBackUrl: '/',
      mobileBackText: '首頁',
    })
    const sections = wrapper.findAll('section[data-testid^="group-"]')
    expect(sections.map((s) => s.findAll('h2 span').map((el) => el.text()))).toEqual([
      ['arayo', '3 條'],
      ['ilek', '1 條'],
    ])
    expect(
      sections[0].findAll('[data-testid^="fish-card-"]').map((c) => c.attributes('data-testid'))
    ).toEqual(['fish-card-31', 'fish-card-32', 'fish-card-33'])
    expect(get(wrapper, 'group-3').get('[data-testid="row-scroller"]').classes()).toEqual(
      expect.arrayContaining(['overflow-x-auto', 'snap-x', 'snap-mandatory'])
    )
  })

  it('只有 1 條魚的排不顯示第 X–Y 條與上一條／下一條', () => {
    const wrapper = mountIndex()

    expect(get(wrapper, 'group-7').find('[data-testid="row-position"]').exists()).toBe(false)
    expect(get(wrapper, 'group-7').find('[data-testid="row-next"]').exists()).toBe(false)
  })

  it('開頭寫第 1 條、上一條停用；按下一條把第 2 張捲到開頭', async () => {
    const wrapper = mountIndex()
    const scroller = await layoutRow(wrapper, 3, {
      viewportWidth: 352,
      scrollLeft: 0,
      cardWidth: 304,
      gap: 12,
    })
    const section = get(wrapper, 'group-3')

    expect(section.get('[data-testid="row-position"]').text()).toBe('第 1 條，共 3 條')
    expect(section.get('[data-testid="row-prev"]').attributes('disabled')).toBeDefined()
    expect(section.get('[data-testid="row-next"]').attributes('disabled')).toBeUndefined()

    await section.get('[data-testid="row-next"]').trigger('click')
    expect(scroller.scrollTo).toHaveBeenCalledWith({ left: 316, behavior: 'smooth' })
  })

  it('捲到底時下一條停用；按上一條往回一張', async () => {
    const wrapper = mountIndex()
    const scroller = await layoutRow(wrapper, 3, {
      viewportWidth: 352,
      scrollLeft: 584,
      cardWidth: 304,
      gap: 12,
    })
    const section = get(wrapper, 'group-3')

    expect(section.get('[data-testid="row-position"]').text()).toBe('第 3 條，共 3 條')
    expect(section.get('[data-testid="row-next"]').attributes('disabled')).toBeDefined()

    await section.get('[data-testid="row-prev"]').trigger('click')
    expect(scroller.scrollTo).toHaveBeenCalledWith({ left: 316, behavior: 'smooth' })
  })

  it('寬畫面同時看到多張時寫範圍', async () => {
    const wrapper = mountIndex()
    await layoutRow(wrapper, 3, { viewportWidth: 900, scrollLeft: 0, cardWidth: 280, gap: 12 })

    expect(get(wrapper, 'group-3').get('[data-testid="row-position"]').text()).toBe(
      '第 1–3 條，共 3 條'
    )
    expect(
      get(wrapper, 'group-3').get('[data-testid="row-next"]').attributes('disabled')
    ).toBeDefined()
  })

  it('減少動態效果時上一條／下一條直接跳，不平滑捲動', async () => {
    reducedMotion = true
    const wrapper = mountIndex()
    const scroller = await layoutRow(wrapper, 3, {
      viewportWidth: 352,
      scrollLeft: 0,
      cardWidth: 304,
      gap: 12,
    })

    await get(wrapper, 'group-3').get('[data-testid="row-next"]').trigger('click')
    expect(scroller.scrollTo).toHaveBeenCalledWith({ left: 316, behavior: 'auto' })
  })
})

describe('FishGroups/Index 魚卡正面（AC 2）', () => {
  it('照片與魚名都連到帶 from 的魚頁；沒有發音按鈕', () => {
    const wrapper = mountIndex()
    const photo = faceOf(wrapper, 31, 'photo')
    const links = photo.findAll('a')

    expect(links.map((a) => a.attributes('href'))).toEqual([
      '/fish/31?from=fish-groups',
      '/fish/31?from=fish-groups',
    ])
    const img = links[0].get('img')
    expect(img.attributes('src')).toBe('https://img.example/31.jpg')
    expect(img.attributes('alt')).toBe('arayo')
    expect(img.classes()).toContain('h-[180px]')
    // 清理 #329：寬高屬性讓瀏覽器先保留位置，載入時版面不跳
    expect(img.attributes('width')).toBe('280')
    expect(img.attributes('height')).toBe('180')
    expect(links[1].text()).toBe('arayo')
    expect(links[1].classes()).toEqual(
      expect.arrayContaining(['truncate', 'font-serif', 'text-elder-name'])
    )
    expect(card(wrapper, 31).find('button[aria-label*="發音"]').exists()).toBe(false)
    expect(card(wrapper, 31).findAll('button')).toHaveLength(1)
  })
})

describe('FishGroups/Index 便利貼換位（AC 3）', () => {
  it('一開始照片在前；點露出的一條便利貼換到前面，再點換回', async () => {
    const wrapper = mountIndex()
    expect(front(wrapper, 31)).toBe('photo')

    await toggleOf(wrapper, 31).trigger('click')
    expect(front(wrapper, 31)).toBe('note')

    await toggleOf(wrapper, 31).trigger('click')
    expect(front(wrapper, 31)).toBe('photo')
  })

  it('整頁同時只有一張便利貼在前：跨排、跨未分組都會讓前一張換回', async () => {
    const wrapper = mountIndex()
    await toggleUngrouped(wrapper)

    await toggleOf(wrapper, 31).trigger('click')
    await toggleOf(wrapper, 71).trigger('click')
    expect(front(wrapper, 31)).toBe('photo')
    expect(front(wrapper, 71)).toBe('note')

    await toggleOf(wrapper, 92).trigger('click')
    expect(front(wrapper, 71)).toBe('photo')
    expect(front(wrapper, 92)).toBe('note')
  })

  it('收合未分組時裡面在前的便利貼換回，再展開也是照片在前', async () => {
    const wrapper = mountIndex()
    await toggleUngrouped(wrapper)
    await toggleOf(wrapper, 91).trigger('click')

    await toggleUngrouped(wrapper)
    await toggleUngrouped(wrapper)

    expect(front(wrapper, 91)).toBe('photo')
  })

  it('收合未分組不影響總稱排裡在前的便利貼', async () => {
    const wrapper = mountIndex()
    await toggleUngrouped(wrapper)
    await toggleOf(wrapper, 31).trigger('click')

    await toggleUngrouped(wrapper)

    expect(front(wrapper, 31)).toBe('note')
  })

  it('重新載入頁面一律照片在前（不記憶）', async () => {
    const wrapper = mountIndex()
    await toggleOf(wrapper, 31).trigger('click')
    wrapper.unmount()

    expect(front(mountIndex(), 31)).toBe('photo')
  })

  it('每排第一張做一次提示動作；未分組與其他張不做', () => {
    const wrapper = mountIndex()

    expect(card(wrapper, 31).classes()).toContain('note-hint')
    expect(card(wrapper, 32).classes()).not.toContain('note-hint')
    expect(card(wrapper, 71).classes()).toContain('note-hint')
    expect(card(wrapper, 91).classes()).not.toContain('note-hint')
  })

  it('減少動態效果時不做提示動作，換位不做動畫', () => {
    reducedMotion = true
    const wrapper = mountIndex()

    expect(card(wrapper, 31).classes()).not.toContain('note-hint')
    expect(faceOf(wrapper, 31, 'note').classes()).toContain('motion-reduce:transition-none')
  })

  it('同一排各卡等高、卡片不裁切內容', () => {
    const wrapper = mountIndex()
    const scroller = get(wrapper, 'group-3').get('[data-testid="row-scroller"]')

    expect(scroller.classes()).toContain('items-stretch')
    expect(faceOf(wrapper, 31, 'note').classes()).not.toContain('overflow-hidden')
    expect(faceOf(wrapper, 31, 'note').classes()).not.toContain('overflow-y-auto')
  })
})

describe('FishGroups/Index 便利貼內容（AC 4）', () => {
  it('標題、三欄表格只列有紀錄的部落，一欄空寫尚未紀錄，下方寫其他 N 個部落', () => {
    const wrapper = mountIndex()
    const note = faceOf(wrapper, 31, 'note')

    expect(note.get('[data-testid="note-title"]').text()).toBe('arayo的部落分類')
    expect(note.findAll('th').map((th) => th.text())).toEqual(['部落', '飲食分類', '處理方式'])
    expect(note.findAll('tbody tr').map((tr) => tr.findAll('td').map((td) => td.text()))).toEqual([
      ['ivalino', 'oyod', '去魚鱗'],
      ['yayo', 'rahet', '尚未紀錄'],
    ])
    expect(note.get('[data-testid="note-missing"]').text()).toBe('其他 4 個部落還沒有紀錄')
  })

  it('問號照原樣顯示、算有紀錄', () => {
    const wrapper = mountIndex({
      groups: [{ id: 1, name: 'g', fish_count: 1, fish: [fish(11, 'q', [row('yayo', '?', '?')])] }],
      ungrouped: [],
      tribe_count: 6,
    })
    const note = faceOf(wrapper, 11, 'note')

    expect(note.findAll('tbody td').map((td) => td.text())).toEqual(['yayo', '?', '?'])
    expect(note.get('[data-testid="note-missing"]').text()).toBe('其他 5 個部落還沒有紀錄')
  })

  it('6 個部落都有紀錄時不寫其他 N 個部落', () => {
    const tribes = ['ivalino', 'iranmeilek', 'imowrod', 'iratay', 'yayo', 'iraraley']
    const wrapper = mountIndex({
      groups: [],
      ungrouped: [
        fish(
          11,
          'full',
          tribes.map((t) => row(t, 'oyod', '不去魚鱗'))
        ),
      ],
      tribe_count: 6,
    })
    const note = faceOf(wrapper, 11, 'note')

    expect(note.findAll('tbody tr')).toHaveLength(6)
    expect(note.find('[data-testid="note-missing"]').exists()).toBe(false)
  })

  it('一個部落都沒有紀錄時只寫一句話', () => {
    const wrapper = mountIndex()
    const note = faceOf(wrapper, 32, 'note')

    expect(note.find('table').exists()).toBe(false)
    expect(note.find('[data-testid="note-missing"]').exists()).toBe(false)
    expect(note.get('[data-testid="note-empty"]').text()).toBe('還沒有任何部落的分類紀錄。')
  })
})

describe('FishGroups/Index 未分組（AC 5）', () => {
  it('放在所有總稱之後、預設收合，展開後是單欄魚卡', () => {
    const wrapper = mountIndex()
    const blocks = wrapper
      .findAll('[data-testid^="group-"]')
      .map((el) => el.attributes('data-testid'))

    expect(blocks).toEqual(['group-3', 'group-7', 'group-ungrouped'])
    expect(get(wrapper, 'group-ungrouped').get('summary').text()).toContain('未分組（2 條）')
    expect(ungroupedOpen(wrapper)).toBe(false)
    const list = get(wrapper, 'group-ungrouped').get('[data-testid="ungrouped-list"]')
    expect(list.classes()).toContain('grid')
    expect(list.findAll('[data-testid^="fish-card-"]')).toHaveLength(2)
  })

  it('展開狀態沿用 #318：寫入 sessionStorage、載入時還原', async () => {
    const wrapper = mountIndex()
    await toggleUngrouped(wrapper)
    expect(stored()).toEqual(['ungrouped'])
    wrapper.unmount()

    expect(ungroupedOpen(mountIndex())).toBe(true)
  })

  it('沒有任何總稱時顯示空狀態文字，仍列未分組；未分組 0 條時不出現', () => {
    const onlyLoose = mountIndex({ groups: [], ungrouped, tribe_count: 6 })
    expect(get(onlyLoose, 'groups-empty').text()).toBe('還沒有分組，田調人員建立後會出現在這裡')
    expect(onlyLoose.find('[data-testid="group-ungrouped"]').exists()).toBe(true)

    const noLoose = mountIndex({ groups, ungrouped: [], tribe_count: 6 })
    expect(noLoose.find('[data-testid="group-ungrouped"]').exists()).toBe(false)
  })
})

describe('FishGroups/Index 無障礙（AC 6）', () => {
  it('每排是有名稱的區塊，念「總稱，N 條」；未分組念「未分組，N 條」', () => {
    const wrapper = mountIndex()

    expect(get(wrapper, 'group-3').attributes('aria-label')).toBe('arayo，3 條')
    expect(get(wrapper, 'group-ungrouped').get('summary').attributes('aria-label')).toBe(
      '未分組，2 條'
    )
  })

  it('切換按鈕在兩面之外，換位後焦點留在同一個按鈕、文字跟著變，即時區念新內容', async () => {
    const wrapper = mountIndex()
    const button = toggleOf(wrapper, 31)

    expect(button.element.closest('[data-testid$="-face"]')).toBeNull()
    expect(button.attributes('aria-label')).toBe('看arayo的部落分類')
    expect(get(wrapper, 'flip-announcer').attributes('aria-live')).toBe('polite')

    button.element.focus()
    await button.trigger('click')
    expect(document.activeElement).toBe(toggleOf(wrapper, 31).element)
    expect(toggleOf(wrapper, 31).attributes('aria-label')).toBe('看arayo的照片')
    expect(announced(wrapper)).toBe('arayo的部落分類')

    await toggleOf(wrapper, 31).trigger('click')
    expect(document.activeElement).toBe(toggleOf(wrapper, 31).element)
    expect(toggleOf(wrapper, 31).attributes('aria-label')).toBe('看arayo的部落分類')
    expect(announced(wrapper)).toBe('arayo的照片')
  })

  it('後面那一面 aria-hidden 且 inert，前面那一面沒有', async () => {
    const wrapper = mountIndex()

    expect(faceOf(wrapper, 31, 'note').attributes('aria-hidden')).toBe('true')
    expect(faceOf(wrapper, 31, 'note').element.hasAttribute('inert')).toBe(true)
    expect(faceOf(wrapper, 31, 'photo').attributes('aria-hidden')).toBeUndefined()
    expect(faceOf(wrapper, 31, 'photo').element.hasAttribute('inert')).toBe(false)

    await toggleOf(wrapper, 31).trigger('click')
    expect(faceOf(wrapper, 31, 'photo').attributes('aria-hidden')).toBe('true')
    expect(faceOf(wrapper, 31, 'photo').element.hasAttribute('inert')).toBe(true)
    expect(faceOf(wrapper, 31, 'note').element.hasAttribute('inert')).toBe(false)
  })

  it('Tab 順序：前面那一面的連結在切換按鈕之前', () => {
    const wrapper = mountIndex()
    const focusables = [...card(wrapper, 31).element.querySelectorAll('a, button')]

    expect(focusables.map((el) => el.tagName)).toEqual(['A', 'A', 'BUTTON'])
  })

  it('開另一張時焦點留在剛按的按鈕，前一張換回不另外念', async () => {
    const wrapper = mountIndex()
    await toggleOf(wrapper, 31).trigger('click')

    toggleOf(wrapper, 32).element.focus()
    await toggleOf(wrapper, 32).trigger('click')

    expect(document.activeElement).toBe(toggleOf(wrapper, 32).element)
    expect(announced(wrapper)).toBe('sosowen的部落分類')
    expect(toggleOf(wrapper, 31).attributes('aria-label')).toBe('看arayo的部落分類')
  })

  it('Tab 走到畫面外的卡時，那一排捲到該卡', async () => {
    const wrapper = mountIndex()
    const scroller = await layoutRow(wrapper, 3, {
      viewportWidth: 352,
      scrollLeft: 0,
      cardWidth: 304,
      gap: 12,
    })

    await toggleOf(wrapper, 33).trigger('focusin')

    expect(scroller.scrollTo).toHaveBeenCalledWith({ left: 632, behavior: 'smooth' })
  })

  it('已捲動一張後 Tab 到第 3 張，捲到它在捲動區內容的開頭', async () => {
    const wrapper = mountIndex()
    const scroller = await layoutRow(wrapper, 3, {
      viewportWidth: 352,
      scrollLeft: 316,
      cardWidth: 304,
      gap: 12,
    })

    await toggleOf(wrapper, 33).trigger('focusin')

    expect(scroller.scrollTo).toHaveBeenCalledWith({ left: 632, behavior: 'smooth' })
  })

  it('Tab 到已完整可見的卡不捲動', async () => {
    const wrapper = mountIndex()
    const scroller = await layoutRow(wrapper, 3, {
      viewportWidth: 352,
      scrollLeft: 0,
      cardWidth: 304,
      gap: 12,
    })

    await toggleOf(wrapper, 31).trigger('focusin')

    expect(scroller.scrollTo).not.toHaveBeenCalled()
  })

  it('露出的一條只用圖示提示、不寫字，兩種狀態都一樣；報讀仍念按鈕名稱', async () => {
    const wrapper = mountIndex()

    expect(toggleOf(wrapper, 31).text()).toBe('')
    expect(toggleOf(wrapper, 31).get('svg').attributes('aria-hidden')).toBe('true')

    await toggleOf(wrapper, 31).trigger('click')
    expect(toggleOf(wrapper, 31).text()).toBe('')
    expect(toggleOf(wrapper, 31).find('svg').exists()).toBe(true)
  })

  it('上一條／下一條念出「上一條」「下一條」，觸控 48px', () => {
    const wrapper = mountIndex()
    const prev = get(wrapper, 'group-3').get('[data-testid="row-prev"]')
    const next = get(wrapper, 'group-3').get('[data-testid="row-next"]')

    expect(prev.text()).toBe('上一條')
    expect(next.text()).toBe('下一條')
    expect(prev.classes()).toContain('min-h-touch-secondary')
    // 清理 #329：可按時 hover 主色加深，停用時不套用
    for (const button of [prev, next]) {
      expect(button.classes()).toEqual(
        expect.arrayContaining(['enabled:hover:border-brand-dark', 'enabled:hover:text-brand-dark'])
      )
      expect(button.classes().some((c) => c.startsWith('hover:'))).toBe(false)
    }
    expect(toggleOf(wrapper, 31).classes()).toContain('min-h-touch-secondary')
  })
})

describe('FishGroups/Index 未分組展開狀態（沿用 #318）', () => {
  it('載入時還原上次展開，已刪除的總稱鍵忽略', () => {
    sessionStorage.setItem(FISH_GROUP_EXPANSION_KEY, JSON.stringify([3, 99, 'ungrouped']))

    expect(ungroupedOpen(mountIndex())).toBe(true)
  })

  it('存的內容壞掉時當作收合', () => {
    sessionStorage.setItem(FISH_GROUP_EXPANSION_KEY, '{not json')

    expect(ungroupedOpen(mountIndex())).toBe(false)
  })

  it('瀏覽器不能存時頁面照常可用，一律收合', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    const wrapper = mountIndex()
    expect(ungroupedOpen(wrapper)).toBe(false)

    await toggleUngrouped(wrapper)
    expect(ungroupedOpen(wrapper)).toBe(true)
  })

  it('舊紀錄讀得到、但新的寫不進去時，丟掉舊紀錄，回來時一律收合', async () => {
    sessionStorage.setItem(FISH_GROUP_EXPANSION_KEY, JSON.stringify(['ungrouped']))
    const wrapper = mountIndex()
    expect(ungroupedOpen(wrapper)).toBe(true)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    await toggleUngrouped(wrapper)
    wrapper.unmount()

    expect(ungroupedOpen(mountIndex())).toBe(false)
  })
})
