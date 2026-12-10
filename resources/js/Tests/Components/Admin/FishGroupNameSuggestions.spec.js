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
const openButton = (w, i = 0) => cardEls(w)[i].get('[data-testid="name-suggestion-open"]')
const createButton = (w) => w.get('[data-testid="name-suggestion-create"]')
const boxes = (w) => w.findAll('[data-testid="name-suggestion-confirm"] input[type="checkbox"]')

beforeEach(() => {
  h.post.mockReset()
  h.del.mockReset()
  h.page.props = reactive({ flash: {}, errors: {} })
  document.body.innerHTML = ''
})

describe('FishGroupNameSuggestions 卡片', () => {
  it('標題帶張數，每張卡顯示名稱、條數、縮圖與兩個按鈕', () => {
    const w = mountList()

    expect(w.get('[data-testid="name-suggestions-heading"]').text()).toBe('建議新增的總稱（2）')
    const first = cardEls(w)[0]
    expect(first.get('h3').text()).toBe('abc')
    expect(first.text()).toContain('3 條魚叫這個名字')
    expect(first.findAll('img')).toHaveLength(3)
    expect(first.get('img').attributes('alt')).toBe('')
    expect(openButton(w).text()).toBe('開總稱並放入 3 條')
    expect(first.get('[data-testid="name-suggestion-dismiss"]').text()).toBe('不要這個建議')
  })

  it('收合的卡片每條魚都顯示縮圖、魚名與編號（同名魚靠編號分辨）', () => {
    const w = mountList()

    const rows = cardEls(w)[0].findAll('[data-testid="name-suggestion-fish-summary"]')
    expect(rows.map((r) => r.text())).toEqual(['abc編號 11', 'abc編號 12', 'xyz、abc編號 13'])
    expect(rows[0].get('img').attributes('alt')).toBe('')
  })

  it('「不要這個建議」報讀念出名稱', () => {
    const w = mountList()

    expect(
      cardEls(w)[1].get('[data-testid="name-suggestion-dismiss"]').attributes('aria-label')
    ).toBe('xyz不要這個建議')
  })

  it('沒有建議時標題寫 0 並顯示說明', () => {
    const w = mountList({ suggestions: [] })

    expect(w.get('[data-testid="name-suggestions-heading"]').text()).toBe('建議新增的總稱（0）')
    expect(w.text()).toContain('目前沒有建議新增的總稱')
    expect(w.find('[data-testid="name-suggestion-open"]').exists()).toBe(false)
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

describe('FishGroupNameSuggestions 展開與勾選', () => {
  it('展開後預設全勾、焦點在第一個勾選框，勾選框名稱含魚名與編號（同名魚分得出來）', async () => {
    const w = mountList()
    await openButton(w).trigger('click')
    await nextTick()

    expect(boxes(w).every((b) => b.element.checked)).toBe(true)
    expect(document.activeElement).toBe(boxes(w)[0].element)
    expect(boxes(w).map((b) => b.attributes('aria-label'))).toEqual([
      'abc，編號 11',
      'abc，編號 12',
      'xyz、abc，編號 13',
    ])
    expect(createButton(w).text()).toBe('建立總稱並放入已勾的 3 條')
  })

  it('勾選數用 aria-live 宣告；全取消時按鈕停用並用 aria-describedby 說明原因', async () => {
    const w = mountList()
    await openButton(w).trigger('click')
    const count = w.get('[data-testid="name-suggestion-count"]')

    expect(count.attributes('aria-live')).toBe('polite')
    await boxes(w)[0].setValue(false)
    expect(count.text()).toBe('已勾 2 條')
    expect(createButton(w).text()).toBe('建立總稱並放入已勾的 2 條')

    for (const box of boxes(w)) await box.setValue(false)
    const button = createButton(w)
    expect(button.attributes('disabled')).toBeDefined()
    expect(w.get(`#${button.attributes('aria-describedby')}`).text()).toBe('請至少勾一條')
  })

  it('取消後收起勾選框，焦點回到這張卡的「開總稱並放入」', async () => {
    const w = mountList()
    await openButton(w, 1).trigger('click')
    await w.get('[data-testid="name-suggestion-cancel"]').trigger('click')
    await nextTick()

    expect(w.find('[data-testid="name-suggestion-confirm"]').exists()).toBe(false)
    expect(document.activeElement).toBe(openButton(w, 1).element)
  })
})

describe('FishGroupNameSuggestions 建立', () => {
  const openAndCreate = async (w, uncheckFirst = false) => {
    await openButton(w).trigger('click')
    if (uncheckFirst) await boxes(w)[0].setValue(false)
    await createButton(w).trigger('click')
  }

  it('送出名稱與已勾的魚編號', async () => {
    const w = mountList()
    await openAndCreate(w, true)

    expect(h.post).toHaveBeenCalledTimes(1)
    expect(h.post.mock.calls[0][0]).toBe('/admin/fish-groups/name-suggestions')
    expect(h.post.mock.calls[0][1]).toEqual({ name: 'abc', fish_ids: [12, 13] })
  })

  it('有建立時收起卡片、焦點移到標題', async () => {
    const w = mountList()
    await openAndCreate(w)

    h.page.props.flash = { success: '已新增總稱「abc」，放入 3 條魚' }
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(w.find('[data-testid="name-suggestion-confirm"]').exists()).toBe(false)
    expect(document.activeElement).toBe(w.get('[data-testid="name-suggestions-heading"]').element)
  })

  it('跳過與重名訊息一則一行放在 role=alert 區；全部跳過時卡片留著、焦點移到標題', async () => {
    const w = mountList()
    await openAndCreate(w)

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
    expect(w.find('[data-testid="name-suggestion-confirm"]').exists()).toBe(true)
    expect(document.activeElement).toBe(w.get('[data-testid="name-suggestions-heading"]').element)
  })

  it('名稱過長等驗證錯誤顯示在同一區', async () => {
    const w = mountList()
    await openAndCreate(w)

    h.post.mock.calls[0][2].onError({ name: '名稱不能超過 50 個字' })
    await nextTick()

    expect(w.get('[data-testid="name-suggestion-skipped"]').text()).toBe('名稱不能超過 50 個字')
  })

  it('沒收到回應時顯示「還不確定」提示與「重新確認」，按下通知頁面重載', async () => {
    const w = mountList()
    await openAndCreate(w)

    h.post.mock.calls[0][2].onFinish()
    await nextTick()

    const region = w.get('[data-testid="name-suggestion-failure"]')
    expect(region.attributes('role')).toBe('alert')
    expect(region.text()).toContain('還不確定有沒有建立總稱')
    await region.get('button').trigger('click')
    expect(w.emitted('recheck')).toHaveLength(1)
  })
})

describe('FishGroupNameSuggestions 略過與恢復', () => {
  it('送出名字，成功後宣告並把焦點移到下一張卡的按鈕', async () => {
    const w = mountList()
    await cardEls(w)[0].get('[data-testid="name-suggestion-dismiss"]').trigger('click')

    expect(h.post.mock.calls[0][0]).toBe('/admin/fish-groups/name-suggestion-dismissals')
    expect(h.post.mock.calls[0][1]).toEqual({ name: 'abc' })

    await w.setProps({ suggestions: [cards[1]] }) // 重算後第一張消失，下一張補上來
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(w.get('[data-testid="name-suggestion-announce"]').text()).toBe('已略過abc')
    expect(document.activeElement).toBe(openButton(w, 0).element)
  })

  it('沒有下一張，或下一張在重算後不見了，焦點回到建議區標題', async () => {
    const w = mountList()
    await cardEls(w)[1].get('[data-testid="name-suggestion-dismiss"]').trigger('click')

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
    await cardEls(w)[0].get('[data-testid="name-suggestion-dismiss"]').trigger('click')

    await w.setProps({ suggestions: [three[2]] }) // 略過 abc，xyz 同時被別人處理，只剩 ghi
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(document.activeElement).toBe(w.get('[data-testid="name-suggestions-heading"]').element)
  })

  it('重算後排序變了，焦點仍跟著原本的下一張卡', async () => {
    const w = mountList({ suggestions: three })
    await cardEls(w)[0].get('[data-testid="name-suggestion-dismiss"]').trigger('click')

    await w.setProps({ suggestions: [three[2], three[1]] }) // ghi 排到 xyz 前面
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(document.activeElement).toBe(openButton(w, 1).element) // 第二張是 xyz
    expect(cardEls(w)[1].attributes('data-key')).toBe('xyz')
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
