import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import FishGroupNameSuggestions from '@/Components/Admin/FishGroupNameSuggestions.vue'

const h = vi.hoisted(() => ({
  post: vi.fn(),
  del: vi.fn(),
  page: { props: { flash: {}, errors: {} } },
}))

vi.mock('@inertiajs/vue3', () => ({
  router: { post: h.post, delete: h.del },
  usePage: () => h.page,
}))

const cards = [
  {
    key: 'abc',
    name: 'abc',
    count: 3,
    fish: [
      { id: 11, name: 'abc', image_url: '/img/11.jpg' },
      { id: 12, name: 'abc', image_url: '/img/12.jpg' },
      { id: 13, name: 'xyz、abc', image_url: '/img/13.jpg' },
    ],
  },
  {
    key: 'xyz',
    name: 'xyz',
    count: 2,
    fish: [
      { id: 13, name: 'xyz、abc', image_url: '/img/13.jpg' },
      { id: 14, name: 'xyz', image_url: '/img/14.jpg' },
    ],
  },
]
const dismissed = [
  {
    id: 5,
    key: 'def',
    name: 'def',
    count: 2,
    fish: [
      { id: 21, name: 'def', image_url: '/img/21.jpg' },
      { id: 22, name: 'def、ghi', image_url: '/img/22.jpg' },
    ],
  },
  {
    id: 6,
    key: 'ghi',
    name: 'ghi',
    count: 2,
    fish: [
      { id: 22, name: 'def、ghi', image_url: '/img/22.jpg' },
      { id: 23, name: 'ghi', image_url: '/img/23.jpg' },
    ],
  },
]

const mountList = (props = {}) =>
  mount(FishGroupNameSuggestions, {
    props: { suggestions: cards, dismissed, ...props },
    attachTo: document.body,
  })

const cardEls = (w) => w.findAll('[data-testid="name-suggestion-card"]')
const createButton = (w, i = 0) => cardEls(w)[i].get('[data-testid="name-suggestion-create"]')
const thumbs = (w, i = 0) => cardEls(w)[i].findAll('[data-testid="name-suggestion-thumb"]')
const dismissButton = (w, i = 0) => cardEls(w)[i].get('[data-testid="name-suggestion-dismiss"]')
const zoomEl = (w, i = 0) => cardEls(w)[i].find('[data-testid="name-suggestion-zoom"]')
const dismissedCards = (w) => w.findAll('[data-testid="name-dismissed-card"]')
const dismissedThumb = (w, i, j) =>
  dismissedCards(w)[i].findAll('[data-testid="name-dismissed-thumb"]')[j]
const includeEl = (w, i = 0) => cardEls(w)[i].get('[data-testid="name-suggestion-include"]')

beforeEach(() => {
  h.post.mockReset()
  h.del.mockReset()
  h.page.props = reactive({ flash: {}, errors: {} })
  document.body.innerHTML = ''
})

describe('FishGroupNameSuggestions 卡片', () => {
  it('標題帶張數，一次一張卡左右滑；每張卡顯示名稱、條數、縮圖（不寫魚名）與兩個按鈕', () => {
    const w = mountList()

    expect(w.get('[data-testid="name-suggestions-heading"]').text()).toBe('建議新增的總稱（2）')
    expect(w.get('[data-testid="name-suggestion-position"]').text()).toBe('第 1 張，共 2 張')
    expect(w.get('[data-testid="name-suggestion-scroller"]').classes()).toEqual(
      expect.arrayContaining(['overflow-x-auto', 'snap-x'])
    )
    const first = cardEls(w)[0]
    expect(first.attributes('role')).toBe('group')
    expect(first.attributes('aria-label')).toBe('第 1 張，共 2 張：abc')
    expect(first.get('h3').text()).toBe('abc')
    expect(first.text()).toContain('3 條魚叫這個名字')
    expect(thumbs(w)).toHaveLength(3)
    expect(thumbs(w)[0].get('img').attributes('alt')).toBe('')
    // 縮圖旁不寫魚名；魚名只在可及名稱裡
    expect(first.text()).not.toContain('xyz、abc')
    expect(createButton(w).attributes('aria-label')).toBe('建立總稱abc，加入 3 條')
    expect(createButton(w).text()).toBe('建立')
    expect(dismissButton(w).text()).toBe('略過')
  })

  it('縮圖按鈕的可及名稱含魚名、編號與是否勾選加入', () => {
    const w = mountList()

    expect(thumbs(w).map((t) => t.attributes('aria-label'))).toEqual([
      'abc，編號 11，已勾選加入',
      'abc，編號 12，已勾選加入',
      'xyz、abc，編號 13，已勾選加入',
    ])
    expect(thumbs(w)[0].attributes('aria-expanded')).toBe('false')
  })

  it('「略過」報讀念出名稱', () => {
    const w = mountList()

    expect(dismissButton(w, 1).attributes('aria-label')).toBe('略過xyz這個建議')
  })

  it('沒有建議時標題寫 0 並顯示說明，沒有卡片', () => {
    const w = mountList({ suggestions: [] })

    expect(w.get('[data-testid="name-suggestions-heading"]').text()).toBe('建議新增的總稱（0）')
    expect(w.text()).toContain('目前沒有建議新增的總稱')
    expect(w.find('[data-testid="name-suggestion-card"]').exists()).toBe(false)
  })

  it('已略過的建議用原生 details，每個名字一張卡：名稱、條數、縮圖與「加入推薦」，沒有勾選框與建立、略過', () => {
    const w = mountList()

    expect(w.get('details summary').text()).toBe('已略過的建議（2）')
    const cardsEl = dismissedCards(w)
    expect(cardsEl).toHaveLength(2)
    expect(cardsEl[0].text()).toContain('def')
    expect(cardsEl[0].text()).toContain('2 條魚叫這個名字')
    expect(cardsEl[0].text()).toContain('點圖放大，再點一次縮小')
    expect(cardsEl[0].attributes('aria-label')).toBe('第 1 張，共 2 張：def')
    expect(cardsEl[0].findAll('[data-testid="name-dismissed-thumb"]')).toHaveLength(2)
    expect(cardsEl[0].get('[data-testid="name-dismissed-restore"]').attributes('aria-label')).toBe(
      '將def加入推薦'
    )
    expect(cardsEl[0].get('[data-testid="name-dismissed-restore"]').text()).toBe('加入推薦')
    expect(cardsEl[0].text()).not.toContain('加入 ')
    expect(cardsEl[0].find('input[type="checkbox"]').exists()).toBe(false)
    expect(cardsEl[0].text()).not.toContain('建立')
    expect(cardsEl[0].text()).not.toContain('略過')
    expect(cardsEl[0].find('[data-testid="name-suggestion-create"]').exists()).toBe(false)
  })

  it('略過區縮圖不寫魚名、不因未勾選變淡；可及名稱帶完整魚名（含多個名字）與編號，不含勾選狀態', () => {
    const w = mountList()
    const thumb = dismissedCards(w)[0].findAll('[data-testid="name-dismissed-thumb"]')[1]

    expect(thumb.attributes('aria-label')).toBe('def、ghi，編號 22')
    expect(thumb.classes()).not.toContain('opacity-40')
    expect(thumb.text()).toBe('')
  })

  it('沒有略過的建議時寫「沒有略過的建議」', () => {
    const w = mountList({ dismissed: [] })

    expect(w.get('details summary').text()).toBe('已略過的建議（0）')
    expect(w.text()).toContain('沒有略過的建議')
    expect(dismissedCards(w)).toHaveLength(0)
  })
})

describe('FishGroupNameSuggestions 點縮圖放大與加入勾選框', () => {
  it('點縮圖在卡片裡展開大圖與編號，焦點留在那顆縮圖；再點大圖縮回並還焦點', async () => {
    const w = mountList()
    expect(zoomEl(w).exists()).toBe(false)

    await thumbs(w)[1].trigger('click')
    expect(zoomEl(w).text()).toContain('編號 12')
    expect(zoomEl(w).get('img').attributes('src')).toBe('/img/12.jpg')
    expect(thumbs(w)[1].attributes('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(thumbs(w)[1].element)

    await zoomEl(w).get('button').trigger('click') // 大圖本身是「縮小編號 12」按鈕
    expect(zoomEl(w).exists()).toBe(false)
    expect(document.activeElement).toBe(thumbs(w)[1].element)
  })

  it('大圖按鈕的可及名稱是「縮小編號 N」；再點同一張縮圖也縮回', async () => {
    const w = mountList()
    await thumbs(w)[0].trigger('click')

    expect(zoomEl(w).get('button').attributes('aria-label')).toBe('縮小編號 11')
    await thumbs(w)[0].trigger('click')
    expect(zoomEl(w).exists()).toBe(false)
  })

  it('同時只展開一條：點另一條就換過去；按 Esc 縮回並還焦點', async () => {
    const w = mountList()
    await thumbs(w)[0].trigger('click')
    await thumbs(w)[2].trigger('click')

    expect(zoomEl(w).text()).toContain('編號 13')
    expect(thumbs(w)[0].attributes('aria-expanded')).toBe('false')

    await cardEls(w)[0].trigger('keydown.esc')
    expect(zoomEl(w).exists()).toBe(false)
    expect(document.activeElement).toBe(thumbs(w)[2].element)
  })

  it('加入勾選框：預設勾選，取消後縮圖變淡、按鈕條數減少並宣告', async () => {
    const w = mountList()
    await thumbs(w)[1].trigger('click')

    const box = includeEl(w)
    expect(box.attributes('type')).toBe('checkbox')
    expect(box.element.checked).toBe(true)
    expect(box.attributes('aria-label')).toBe('加入abc，編號 12')
    expect(zoomEl(w).text()).toContain('加入') // 旁邊的文字只顯示「加入」
    expect(zoomEl(w).text()).not.toContain('放入')
    expect(zoomEl(w).find('[role="switch"]').exists()).toBe(false)

    await box.setValue(false)

    expect(includeEl(w).element.checked).toBe(false)
    expect(thumbs(w)[1].attributes('aria-label')).toBe('abc，編號 12，未勾選加入')
    expect(thumbs(w)[1].classes()).toContain('opacity-40')
    expect(createButton(w).attributes('aria-label')).toBe('建立總稱abc，加入 2 條')
    expect(cardEls(w)[0].get('[data-testid="name-suggestion-count"]').text()).toBe('加入 2 條')
    expect(cardEls(w)[0].get('[data-testid="name-suggestion-count"]').attributes('aria-live')).toBe(
      'polite'
    )
    expect(w.get('[data-testid="name-suggestion-announce"]').text()).toBe('加入 2 條')
  })

  it('全部取消加入時按鈕停用，並用 aria-describedby 說明原因', async () => {
    const w = mountList()
    for (const index of [0, 1, 2]) {
      await thumbs(w)[index].trigger('click')
      await includeEl(w).trigger('click')
    }

    const button = createButton(w)
    expect(button.attributes('aria-label')).toBe('建立總稱abc，加入 0 條')
    expect(button.attributes('disabled')).toBeDefined()
    expect(w.get(`#${button.attributes('aria-describedby')}`).text()).toBe('請至少加入一條')
  })

  it('不同卡片的加入狀態互不影響（同一條魚出現在兩張卡）', async () => {
    const w = mountList()
    await thumbs(w, 0)[2].trigger('click')
    await includeEl(w, 0).trigger('click')

    expect(createButton(w).attributes('aria-label')).toBe('建立總稱abc，加入 2 條')
    expect(createButton(w, 1).attributes('aria-label')).toBe('建立總稱xyz，加入 2 條')
  })
})

describe('FishGroupNameSuggestions 焦點順序與重算後的狀態', () => {
  const tabStops = (w, i = 0) =>
    [...cardEls(w)[i].element.querySelectorAll('button, input')].filter(
      (b) => b.getAttribute('tabindex') !== '-1' && !b.disabled
    )

  it('展開縮圖後 Tab 順序是：被點的縮圖 → 加入勾選框 → 下一張縮圖 → 建立按鈕', async () => {
    const w = mountList()
    await thumbs(w)[0].trigger('click')

    const stops = tabStops(w)
    expect(stops[0]).toBe(thumbs(w)[0].element)
    expect(stops[1]).toBe(includeEl(w).element)
    expect(stops[2]).toBe(thumbs(w)[1].element)
    expect(stops[3]).toBe(thumbs(w)[2].element)
    expect(stops[4]).toBe(createButton(w).element)
    // 大圖用滑鼠點或按 Esc 縮回，不放進 Tab 順序
    expect(zoomEl(w).get('button').attributes('tabindex')).toBe('-1')
  })

  it('取消的魚暫時從卡片消失、之後又回來，不會還是取消勾選', async () => {
    const w = mountList()
    await thumbs(w)[2].trigger('click')
    await includeEl(w).trigger('click')
    expect(createButton(w).attributes('aria-label')).toBe('建立總稱abc，加入 2 條')

    await w.setProps({ suggestions: [{ ...cards[0], fish: cards[0].fish.slice(0, 2) }, cards[1]] })
    await w.setProps({ suggestions: cards })

    expect(createButton(w).attributes('aria-label')).toBe('建立總稱abc，加入 3 條')
    expect(thumbs(w)[2].attributes('aria-label')).toBe('xyz、abc，編號 13，已勾選加入')
    expect(zoomEl(w).exists()).toBe(false)
  })

  it('整張卡消失後再出現，取消與放大狀態都已清掉', async () => {
    const w = mountList()
    await thumbs(w)[0].trigger('click')
    await includeEl(w).trigger('click')

    await w.setProps({ suggestions: [cards[1]] })
    await w.setProps({ suggestions: cards })

    expect(createButton(w).attributes('aria-label')).toBe('建立總稱abc，加入 3 條')
    expect(zoomEl(w).exists()).toBe(false)
  })

  it('名字含雙引號與反斜線的卡，展開、Esc 縮回與略過後的焦點都正常', async () => {
    const odd = {
      key: 'a"b\\c',
      name: 'a"b\\c',
      count: 2,
      fish: [
        { id: 31, name: 'a"b\\c', image_url: '/img/31.jpg' },
        { id: 32, name: 'a"b\\c', image_url: '/img/32.jpg' },
      ],
    }
    const w = mountList({ suggestions: [odd, cards[0]] })

    await thumbs(w)[1].trigger('click')
    expect(zoomEl(w).text()).toContain('編號 32')
    expect(document.activeElement).toBe(thumbs(w)[1].element)
    await cardEls(w)[0].trigger('keydown.esc')
    expect(zoomEl(w).exists()).toBe(false)
    expect(document.activeElement).toBe(thumbs(w)[1].element)

    await dismissButton(w, 0).trigger('click')
    await w.setProps({ suggestions: [cards[0]] })
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()
    expect(document.activeElement).toBe(createButton(w, 0).element)
  })
})

describe('FishGroupNameSuggestions 建議變動後重新測量左右導覽', () => {
  it('原本沒有建議、從已略過恢復成兩張後，「下一張」會捲到第二張的位置', async () => {
    const scrollTo = vi.fn()
    const originals = {}
    const define = (proto, name, getter) => {
      originals[name] = Object.getOwnPropertyDescriptor(proto, name)
      Object.defineProperty(proto, name, { configurable: true, get: getter })
    }
    Element.prototype.scrollTo = scrollTo
    define(HTMLElement.prototype, 'clientWidth', () => 330)
    define(HTMLElement.prototype, 'offsetWidth', () => 280)
    define(HTMLElement.prototype, 'offsetLeft', function () {
      return [...this.parentElement.children].indexOf(this) * 300
    })

    try {
      const w = mountList({ suggestions: [] })
      await w.setProps({ suggestions: cards })
      await nextTick()
      await nextTick()

      const next = w.get('[data-testid="name-suggestion-next"]')
      expect(next.attributes('disabled')).toBeUndefined()
      await next.trigger('click')
      expect(scrollTo).toHaveBeenCalledWith({ left: 300, behavior: 'smooth' })
    } finally {
      delete Element.prototype.scrollTo
      for (const [name, descriptor] of Object.entries(originals)) {
        if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor)
        else delete HTMLElement.prototype[name]
      }
    }
  })
})
describe('FishGroupNameSuggestions 建立（一次按完成）', () => {
  it('按一次就送出名稱與全部的魚編號，沒有第二個確認步驟', async () => {
    const w = mountList()

    await createButton(w).trigger('click')

    expect(h.post).toHaveBeenCalledTimes(1)
    expect(h.post.mock.calls[0][0]).toBe('/admin/fish-groups/name-suggestions')
    expect(h.post.mock.calls[0][1]).toEqual({ name: 'abc', fish_ids: [11, 12, 13] })
  })

  it('只送出沒被取消的魚', async () => {
    const w = mountList()
    await thumbs(w)[0].trigger('click')
    await includeEl(w).trigger('click')

    await createButton(w).trigger('click')

    expect(h.post.mock.calls[0][1]).toEqual({ name: 'abc', fish_ids: [12, 13] })
  })

  it('有建立時焦點移到標題，並丟掉這張卡的放大與取消狀態', async () => {
    const w = mountList()
    await thumbs(w)[0].trigger('click')
    await createButton(w).trigger('click')

    h.page.props.flash = { success: '已新增總稱「abc」，放入 3 條魚' }
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(zoomEl(w).exists()).toBe(false)
    expect(document.activeElement).toBe(w.get('[data-testid="name-suggestions-heading"]').element)
  })

  it('跳過與重名訊息一則一行放在 role=alert 區；卡片留著、焦點移到標題', async () => {
    const w = mountList()
    await createButton(w).trigger('click')

    h.post.mock.calls[0][2].onError({
      skipped: '這幾條已經在別的總稱，沒有加入：abc\n這幾條魚已不存在，沒有加入：編號 9',
    })
    await nextTick()

    const region = w.get('[data-testid="name-suggestion-skipped"]')
    expect(region.attributes('role')).toBe('alert')
    expect(region.findAll('p').map((p) => p.text())).toEqual([
      '這幾條已經在別的總稱，沒有加入：abc',
      '這幾條魚已不存在，沒有加入：編號 9',
    ])
    expect(cardEls(w)).toHaveLength(2)
    expect(document.activeElement).toBe(w.get('[data-testid="name-suggestions-heading"]').element)
  })

  it('名稱過長等驗證錯誤顯示在同一區', async () => {
    const w = mountList()
    await createButton(w).trigger('click')

    h.post.mock.calls[0][2].onError({ name: '名稱不能超過 50 個字' })
    await nextTick()

    expect(w.get('[data-testid="name-suggestion-skipped"]').text()).toBe('名稱不能超過 50 個字')
  })

  it('沒收到回應時顯示「還不確定」提示與「重新確認」，按下通知頁面重載', async () => {
    const w = mountList()
    await createButton(w).trigger('click')

    h.post.mock.calls[0][2].onFinish()
    await nextTick()

    const region = w.get('[data-testid="name-suggestion-failure"]')
    expect(region.attributes('role')).toBe('alert')
    expect(region.text()).toContain('還不確定有沒有建立總稱')
    await region.get('button').trigger('click')
    expect(w.emitted('recheck')).toHaveLength(1)
  })

  it('重算後取消的魚不在卡片裡了，就不會被送出', async () => {
    const w = mountList()
    await thumbs(w)[2].trigger('click')
    await includeEl(w).trigger('click') // 取消加入 13
    await w.setProps({
      suggestions: [{ ...cards[0], count: 2, fish: cards[0].fish.slice(0, 2) }, cards[1]],
    })

    await createButton(w).trigger('click')

    expect(h.post.mock.calls[0][1]).toEqual({ name: 'abc', fish_ids: [11, 12] })
  })
})

describe('FishGroupNameSuggestions 左右滑與位置', () => {
  it('「上一張」「下一張」在最前面時只有下一張能按', () => {
    const w = mountList()

    expect(w.get('[data-testid="name-suggestion-prev"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="name-suggestion-next"]').attributes('disabled')).toBeUndefined()
  })

  it('只有一張卡時位置寫「第 1 張，共 1 張」', () => {
    const w = mountList({ suggestions: [cards[0]] })

    expect(w.get('[data-testid="name-suggestion-position"]').text()).toBe('第 1 張，共 1 張')
  })
})

describe('FishGroupNameSuggestions 略過與恢復', () => {
  it('送出名字，成功後宣告並把焦點移到下一張卡的按鈕', async () => {
    const w = mountList()
    await dismissButton(w, 0).trigger('click')

    expect(h.post.mock.calls[0][0]).toBe('/admin/fish-groups/name-suggestion-dismissals')
    expect(h.post.mock.calls[0][1]).toEqual({ name: 'abc' })

    await w.setProps({ suggestions: [cards[1]] }) // 重算後第一張消失，下一張補上來
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(w.get('[data-testid="name-suggestion-announce"]').text()).toBe('已略過abc')
    expect(document.activeElement).toBe(createButton(w, 0).element)
  })

  it('沒有下一張，或下一張在重算後不見了，焦點回到建議區標題', async () => {
    const w = mountList()
    await dismissButton(w, 1).trigger('click')

    await w.setProps({ suggestions: [cards[0]] })
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(w.get('[data-testid="name-suggestion-announce"]').text()).toBe('已略過xyz')
    expect(document.activeElement).toBe(w.get('[data-testid="name-suggestions-heading"]').element)
  })

  const three = [
    ...cards,
    {
      key: 'ghi',
      name: 'ghi',
      count: 2,
      fish: [{ id: 21, name: 'ghi', image_url: '/img/21.jpg' }],
    },
  ]

  it('原本的下一張卡在重算後不見了，焦點回到標題，不落到別張卡', async () => {
    const w = mountList({ suggestions: three }) // abc、xyz、ghi
    await dismissButton(w, 0).trigger('click')

    await w.setProps({ suggestions: [three[2]] }) // 略過 abc，xyz 同時被別人處理，只剩 ghi
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(document.activeElement).toBe(w.get('[data-testid="name-suggestions-heading"]').element)
  })

  it('重算後排序變了，焦點仍跟著原本的下一張卡', async () => {
    const w = mountList({ suggestions: three })
    await dismissButton(w, 0).trigger('click')

    await w.setProps({ suggestions: [three[2], three[1]] }) // ghi 排到 xyz 前面
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(cardEls(w)[1].attributes('data-key')).toBe('xyz')
    expect(document.activeElement).toBe(createButton(w, 1).element) // 第二張是 xyz
  })

  it('恢復：送出紀錄編號，成功後宣告並把焦點移到「已略過的建議」summary', async () => {
    const w = mountList()
    await w.get('[data-testid="name-dismissed-restore"]').trigger('click')

    expect(h.del.mock.calls[0][0]).toBe('/admin/fish-groups/name-suggestion-dismissals/5')
    h.del.mock.calls[0][1].onSuccess()
    await nextTick()

    expect(w.get('[data-testid="name-suggestion-announce"]').text()).toBe('已將def加入推薦')
    expect(document.activeElement).toBe(w.get('details summary').element)
  })
})

describe('FishGroupNameSuggestions 略過區點縮圖放大', () => {
  it('點縮圖在略過卡裡展開大圖與編號，旁邊沒有勾選框；焦點留在縮圖，Esc 縮回並還焦點', async () => {
    const w = mountList()
    const thumb = dismissedThumb(w, 0, 1)
    await thumb.trigger('click')

    const zoom = dismissedCards(w)[0].get('[data-testid="name-dismissed-zoom"]')
    expect(zoom.text()).toContain('編號 22')
    expect(zoom.find('input[type="checkbox"]').exists()).toBe(false)
    expect(zoom.get('button').attributes('aria-label')).toBe('縮小編號 22')
    expect(zoom.get('button').attributes('tabindex')).toBe('-1')
    expect(thumb.attributes('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(thumb.element)

    await dismissedCards(w)[0].trigger('keydown', { key: 'Escape' })
    expect(dismissedCards(w)[0].find('[data-testid="name-dismissed-zoom"]').exists()).toBe(false)
    expect(document.activeElement).toBe(thumb.element)
  })

  it('同時只展開一條：點同一區另一條就換過去', async () => {
    const w = mountList()
    await dismissedThumb(w, 0, 0).trigger('click')
    await dismissedThumb(w, 1, 1).trigger('click')

    expect(w.findAll('[data-testid="name-dismissed-zoom"]')).toHaveLength(1)
    expect(dismissedCards(w)[1].find('[data-testid="name-dismissed-zoom"]').exists()).toBe(true)
  })

  it('兩區各自一條：先展開建議區的、再展開略過區的，兩條都維持；Esc 只縮自己那一區', async () => {
    const w = mountList()
    await thumbs(w, 0)[0].trigger('click')
    await dismissedThumb(w, 0, 0).trigger('click')

    expect(w.findAll('[data-testid="name-suggestion-zoom"]')).toHaveLength(1)
    expect(w.findAll('[data-testid="name-dismissed-zoom"]')).toHaveLength(1)

    await dismissedCards(w)[0].trigger('keydown', { key: 'Escape' })
    expect(w.findAll('[data-testid="name-dismissed-zoom"]')).toHaveLength(0)
    expect(w.findAll('[data-testid="name-suggestion-zoom"]')).toHaveLength(1)
  })

  it('Tab 順序：展開後焦點在被點的縮圖，大圖按鈕不進 Tab 順序，卡上只有縮圖與「恢復」可聚焦', async () => {
    const w = mountList()
    await dismissedThumb(w, 0, 0).trigger('click')

    const focusable = [...dismissedCards(w)[0].element.querySelectorAll('button, input, a')].filter(
      (el) => el.getAttribute('tabindex') !== '-1'
    )
    expect(focusable.map((el) => el.dataset.testid)).toEqual([
      'name-dismissed-thumb',
      'name-dismissed-thumb',
      'name-dismissed-restore',
    ])
  })
})

describe('FishGroupNameSuggestions 略過區左右滑（收起時寬度為 0）', () => {
  let scrollTo
  let widths
  const originals = {}
  const define = (name, getter) => {
    originals[name] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: getter })
  }

  beforeEach(() => {
    scrollTo = vi.fn()
    widths = { client: 0, offset: 0 } // 收起的 details：沒有版面，寬度都是 0
    Element.prototype.scrollTo = scrollTo
    define('clientWidth', () => widths.client)
    define('offsetWidth', () => widths.offset)
    define('offsetLeft', function () {
      return [...this.parentElement.children].indexOf(this) * 300
    })
  })

  afterEach(() => {
    delete Element.prototype.scrollTo
    for (const [name, descriptor] of Object.entries(originals)) {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, name, descriptor)
      else delete HTMLElement.prototype[name]
    }
  })

  const open = async (w) => {
    widths.client = 330
    widths.offset = 280
    w.get('details').element.open = true
    await w.get('details').trigger('toggle')
    await nextTick()
  }

  it('位置寫「第 1 張，共 2 張」；打開後重新測量，「下一張」捲到第二張的位置', async () => {
    const w = mountList()
    expect(w.get('[data-testid="name-dismissed-position"]').text()).toBe('第 1 張，共 2 張')

    await open(w)
    const next = w.get('[data-testid="name-dismissed-next"]')
    expect(next.attributes('disabled')).toBeUndefined()
    expect(w.get('[data-testid="name-dismissed-prev"]').attributes('disabled')).toBeDefined()
    await next.trigger('click')

    expect(scrollTo).toHaveBeenCalledWith({ left: 300, behavior: 'smooth' })
  })

  describe.each([
    ['偏好減少動態效果', true, 'auto'],
    ['沒有設定偏好', false, 'smooth'],
  ])('%s', (_name, reduce, behavior) => {
    afterEach(() => {
      delete window.matchMedia
    })

    it(`「下一張」捲動用 behavior: '${behavior}'`, async () => {
      window.matchMedia = vi.fn((query) => ({ matches: reduce && query.includes('reduce') }))
      const w = mountList()
      await open(w)
      await w.get('[data-testid="name-dismissed-next"]').trigger('click')

      expect(scrollTo).toHaveBeenCalledWith({ left: 300, behavior })
    })
  })

  it('收起期間張數變少再打開：位置與上下張按鈕依新張數重算，不超過總張數', async () => {
    const w = mountList()
    await w.setProps({ dismissed: [dismissed[0]] })
    await nextTick()
    await open(w)

    expect(w.get('[data-testid="name-dismissed-position"]').text()).toBe('第 1 張，共 1 張')
    expect(w.get('[data-testid="name-dismissed-prev"]').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="name-dismissed-next"]').attributes('disabled')).toBeDefined()
  })

  it('收起期間變成 0 張：再打開寫「沒有略過的建議」，沒有左右導覽', async () => {
    const w = mountList()
    await w.setProps({ dismissed: [] })
    await open(w)

    expect(w.text()).toContain('沒有略過的建議')
    expect(w.find('[data-testid="name-dismissed-position"]').exists()).toBe(false)
  })
})

describe('FishGroupNameSuggestions 恢復後兩區的結果', () => {
  const restoreFirst = async (w) => {
    await dismissedCards(w)[0].get('[data-testid="name-dismissed-restore"]').trigger('click')
    h.del.mock.calls[0][1].onSuccess()
    await nextTick()
  }

  it('恢復後仍符合資格：略過區少一張、建議區多一張，張數同步，宣告與焦點照舊', async () => {
    const w = mountList()
    await restoreFirst(w)
    await w.setProps({
      dismissed: [dismissed[1]],
      suggestions: [...cards, { ...dismissed[0], id: undefined }],
    })
    await nextTick()

    expect(w.get('details summary').text()).toBe('已略過的建議（1）')
    expect(dismissedCards(w)).toHaveLength(1)
    expect(w.get('[data-testid="name-suggestions-heading"]').text()).toBe('建議新增的總稱（3）')
    expect(cardEls(w)).toHaveLength(3)
    expect(w.get('[data-testid="name-suggestion-announce"]').text()).toBe('已將def加入推薦')
    expect(document.activeElement).toBe(w.get('details summary').element)
  })

  it('恢復時名字已不再符合（別人同時分組、刪除或建了同名總稱）：兩區都沒有，不當成錯誤', async () => {
    const w = mountList()
    await restoreFirst(w)
    await w.setProps({ dismissed: [dismissed[1]] })
    await nextTick()

    expect(dismissedCards(w)).toHaveLength(1)
    expect(cardEls(w)).toHaveLength(2)
    expect(w.find('[data-testid="name-suggestion-failure"] button').exists()).toBe(false)
    expect(w.get('[data-testid="name-suggestion-announce"]').text()).toBe('已將def加入推薦')
  })
})
