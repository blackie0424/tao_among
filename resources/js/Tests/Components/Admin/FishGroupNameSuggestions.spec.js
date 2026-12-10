import { describe, it, expect, vi, beforeEach } from 'vitest'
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
const dismissed = [{ id: 5, name: 'def', count: 2 }]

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
const switchEl = (w, i = 0) => cardEls(w)[i].get('[data-testid="name-suggestion-switch"]')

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
    expect(createButton(w).text()).toBe('開總稱並放入 3 條')
    expect(dismissButton(w).text()).toBe('不要這個建議')
  })

  it('縮圖按鈕的可及名稱含魚名、編號與是否放入', () => {
    const w = mountList()

    expect(thumbs(w).map((t) => t.attributes('aria-label'))).toEqual([
      'abc，編號 11，放入',
      'abc，編號 12，放入',
      'xyz、abc，編號 13，放入',
    ])
    expect(thumbs(w)[0].attributes('aria-expanded')).toBe('false')
  })

  it('「不要這個建議」報讀念出名稱', () => {
    const w = mountList()

    expect(dismissButton(w, 1).attributes('aria-label')).toBe('xyz不要這個建議')
  })

  it('沒有建議時標題寫 0 並顯示說明，沒有卡片', () => {
    const w = mountList({ suggestions: [] })

    expect(w.get('[data-testid="name-suggestions-heading"]').text()).toBe('建議新增的總稱（0）')
    expect(w.text()).toContain('目前沒有建議新增的總稱')
    expect(w.find('[data-testid="name-suggestion-card"]').exists()).toBe(false)
  })

  it('已略過的建議用原生 details，列出名稱、條數與「恢復」', () => {
    const w = mountList()

    expect(w.get('details summary').text()).toBe('已略過的建議（1）')
    const row = w.get('[data-testid="name-dismissed-row"]')
    expect(row.text()).toContain('def')
    expect(row.text()).toContain('2 條魚叫這個名字')
    expect(row.get('button').attributes('aria-label')).toBe('恢復def的建議')
  })

  it('沒有略過的建議時寫「沒有略過的建議」', () => {
    const w = mountList({ dismissed: [] })

    expect(w.get('details summary').text()).toBe('已略過的建議（0）')
    expect(w.text()).toContain('沒有略過的建議')
  })
})

describe('FishGroupNameSuggestions 點縮圖放大與放入開關', () => {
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

  it('放入開關：預設放入，切成不放入後縮圖變淡、按鈕條數減少並宣告', async () => {
    const w = mountList()
    await thumbs(w)[1].trigger('click')

    const sw = switchEl(w)
    expect(sw.attributes('role')).toBe('switch')
    expect(sw.attributes('aria-checked')).toBe('true')
    expect(sw.attributes('aria-label')).toBe('放入abc，編號 12')

    await sw.trigger('click')

    expect(switchEl(w).attributes('aria-checked')).toBe('false')
    expect(switchEl(w).text()).toBe('不放入')
    expect(thumbs(w)[1].attributes('aria-label')).toBe('abc，編號 12，不放入')
    expect(thumbs(w)[1].classes()).toContain('opacity-40')
    expect(createButton(w).text()).toBe('開總稱並放入 2 條')
    expect(cardEls(w)[0].get('[data-testid="name-suggestion-count"]').text()).toBe('放入 2 條')
    expect(cardEls(w)[0].get('[data-testid="name-suggestion-count"]').attributes('aria-live')).toBe(
      'polite'
    )
    expect(w.get('[data-testid="name-suggestion-announce"]').text()).toBe('放入 2 條')
  })

  it('全部不放入時按鈕停用，並用 aria-describedby 說明原因', async () => {
    const w = mountList()
    for (const index of [0, 1, 2]) {
      await thumbs(w)[index].trigger('click')
      await switchEl(w).trigger('click')
    }

    const button = createButton(w)
    expect(button.text()).toBe('開總稱並放入 0 條')
    expect(button.attributes('disabled')).toBeDefined()
    expect(w.get(`#${button.attributes('aria-describedby')}`).text()).toBe('請至少放入一條')
  })

  it('不同卡片的放入狀態互不影響（同一條魚出現在兩張卡）', async () => {
    const w = mountList()
    await thumbs(w, 0)[2].trigger('click')
    await switchEl(w, 0).trigger('click')

    expect(createButton(w, 0).text()).toBe('開總稱並放入 2 條')
    expect(createButton(w, 1).text()).toBe('開總稱並放入 2 條')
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
    await switchEl(w).trigger('click')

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
    await switchEl(w).trigger('click') // 取消 13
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

    expect(w.get('[data-testid="name-suggestion-announce"]').text()).toBe('已恢復def的建議')
    expect(document.activeElement).toBe(w.get('details summary').element)
  })
})
