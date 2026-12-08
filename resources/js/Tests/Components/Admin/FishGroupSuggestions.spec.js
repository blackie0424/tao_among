import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import FishGroupSuggestions from '@/Components/Admin/FishGroupSuggestions.vue'

const h = vi.hoisted(() => ({
  post: vi.fn(),
  del: vi.fn(),
  page: { props: { flash: {}, errors: {} } },
}))

vi.mock('@inertiajs/vue3', () => ({
  router: { post: h.post, delete: h.del },
  usePage: () => h.page,
}))

const SUGGEST_URL = '/admin/fish-groups/7/suggestions'
const EXCLUDE_URL = '/admin/fish-groups/7/exclusions'

const suggestions = [
  { id: 11, name: 'abc', image_url: '/img/11.jpg', reason: '名字完全一樣' },
  { id: 12, name: 'xyz、abc', image_url: '/img/12.jpg', reason: '「abc」這個名字一樣' },
  { id: 13, name: 'abc def', image_url: '/img/13.jpg', reason: '名字裡有「abc」這個字' },
]
const excluded = [{ id: 21, name: 'abc gh', image_url: '/img/21.jpg' }]

const mountList = (props = {}) =>
  mount(FishGroupSuggestions, {
    props: { groupId: 7, groupName: 'abc', suggestions, excluded, ...props },
    attachTo: document.body,
  })

const rows = (wrapper) => wrapper.findAll('[data-testid="suggestion-row"]')
const adoptButton = (wrapper) => wrapper.get('[data-testid="suggestion-adopt"]')

beforeEach(() => {
  h.post.mockReset()
  h.del.mockReset()
  h.page.props = reactive({ flash: {}, errors: {} })
  document.body.innerHTML = ''
})

describe('FishGroupSuggestions 清單與勾選', () => {
  it('標題帶條數，每條顯示縮圖、魚名與對上原因，預設全勾', () => {
    const wrapper = mountList()

    expect(wrapper.get('[data-testid="suggestions-heading"]').text()).toBe(
      '可能也屬於這組的魚（3）'
    )
    expect(rows(wrapper).map((r) => r.text())).toEqual([
      expect.stringContaining('名字完全一樣'),
      expect.stringContaining('「abc」這個名字一樣'),
      expect.stringContaining('名字裡有「abc」這個字'),
    ])
    expect(rows(wrapper)[0].get('img').attributes('alt')).toBe('')
    const boxes = wrapper.findAll('input[type="checkbox"]')
    expect(boxes.every((b) => b.element.checked)).toBe(true)
    expect(adoptButton(wrapper).text()).toBe('採用已勾的 3 條')
  })

  it('勾選框的名稱帶魚名與原因，勾選數用 aria-live 宣告', async () => {
    const wrapper = mountList()
    const box = rows(wrapper)[1].get('input')

    expect(box.attributes('aria-label')).toBe('xyz、abc，「abc」這個名字一樣')
    expect(wrapper.get('[data-testid="suggestion-count"]').attributes('aria-live')).toBe('polite')
    await box.setValue(false)

    expect(wrapper.get('[data-testid="suggestion-count"]').text()).toBe('已勾 2 條')
    expect(adoptButton(wrapper).text()).toBe('採用已勾的 2 條')
  })

  it('全部取消勾選時按鈕停用，並用 aria-describedby 說明原因', async () => {
    const wrapper = mountList()
    for (const box of wrapper.findAll('input[type="checkbox"]')) await box.setValue(false)

    const button = adoptButton(wrapper)
    expect(button.attributes('disabled')).toBeDefined()
    const hint = wrapper.get(`#${button.attributes('aria-describedby')}`)
    expect(hint.text()).toBe('請至少勾一條')
  })

  it('沒有推薦時寫 0 條與說明，不顯示採用按鈕', () => {
    const wrapper = mountList({ suggestions: [] })

    expect(wrapper.get('[data-testid="suggestions-heading"]').text()).toBe(
      '可能也屬於這組的魚（0）'
    )
    expect(wrapper.text()).toContain('目前沒有名字對得上的未分組魚')
    expect(wrapper.find('[data-testid="suggestion-adopt"]').exists()).toBe(false)
  })
})

describe('FishGroupSuggestions 採用', () => {
  it('送出已勾的魚編號', async () => {
    const wrapper = mountList()
    await rows(wrapper)[0].get('input').setValue(false)

    await adoptButton(wrapper).trigger('click')

    expect(h.post).toHaveBeenCalledTimes(1)
    expect(h.post.mock.calls[0][0]).toBe(SUGGEST_URL)
    expect(h.post.mock.calls[0][1]).toEqual({ fish_ids: [12, 13] })
  })

  it('有加入（K≥1）時通知頁面把焦點移到「底下的魚」', async () => {
    const wrapper = mountList()
    await adoptButton(wrapper).trigger('click')

    h.page.props.flash = { success: '已加入 3 條魚' }
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(wrapper.emitted('adopted')).toHaveLength(1)
  })

  it('K 為 0 時焦點移到推薦區標題，並顯示「沒有加入」訊息', async () => {
    const wrapper = mountList()
    await adoptButton(wrapper).trigger('click')

    h.page.props.flash = { error: '勾選的魚都已經在這個總稱裡' }
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(wrapper.emitted('adopted')).toBeUndefined()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="suggestions-heading"]').element)
  })

  it('跳過訊息一則一行，放在 role=alert 區', async () => {
    const wrapper = mountList()
    await adoptButton(wrapper).trigger('click')

    h.page.props.flash = { success: '已加入 1 條魚' }
    h.post.mock.calls[0][2].onError({
      skipped:
        '這幾條魚已不存在，沒有加入：編號 9\n這幾條已不符合推薦（改名或已排除），沒有加入：abc',
    })
    await nextTick()

    const region = wrapper.get('[data-testid="suggestion-skipped"]')
    expect(region.attributes('role')).toBe('alert')
    expect(region.findAll('p').map((p) => p.text())).toEqual([
      '這幾條魚已不存在，沒有加入：編號 9',
      '這幾條已不符合推薦（改名或已排除），沒有加入：abc',
    ])
    expect(wrapper.emitted('adopted')).toHaveLength(1)
  })

  it('沒收到回應時顯示「還不確定」並可重新確認', async () => {
    const wrapper = mountList()
    await adoptButton(wrapper).trigger('click')

    h.post.mock.calls[0][2].onFinish()
    await nextTick()

    const notice = wrapper.get('[data-testid="suggestion-failure"]')
    expect(notice.text()).toContain('還不確定有沒有採用成功')
    expect(notice.text()).toContain('3 條還在')
    await notice.get('[data-testid="failure-recheck"]').trigger('click')
    expect(wrapper.emitted('recheck')).toHaveLength(1)
  })
})

describe('FishGroupSuggestions 不是這組', () => {
  it('按鈕名稱帶魚名與總稱，送出魚編號', async () => {
    const wrapper = mountList()
    const button = rows(wrapper)[1].get('[data-testid="suggestion-exclude"]')

    expect(button.attributes('aria-label')).toBe('xyz、abc不是abc這組')
    await button.trigger('click')

    expect(h.post.mock.calls[0][0]).toBe(EXCLUDE_URL)
    expect(h.post.mock.calls[0][1]).toEqual({ fish_id: 12 })
  })

  it('成功後焦點移到下一條的勾選框並宣告；沒有下一條就移到標題', async () => {
    const wrapper = mountList()
    await rows(wrapper)[0].get('[data-testid="suggestion-exclude"]').trigger('click')

    await wrapper.setProps({ suggestions: suggestions.slice(1) })
    h.post.mock.calls[0][2].onSuccess()
    await nextTick()

    expect(document.activeElement).toBe(rows(wrapper)[0].get('input').element)
    expect(wrapper.get('[data-testid="suggestion-announce"]').text()).toBe('已排除abc')

    await rows(wrapper)[1].get('[data-testid="suggestion-exclude"]').trigger('click')
    await wrapper.setProps({ suggestions: suggestions.slice(1, 2) })
    h.post.mock.calls[1][2].onSuccess()
    await nextTick()

    expect(document.activeElement).toBe(wrapper.get('[data-testid="suggestions-heading"]').element)
  })
})

describe('FishGroupSuggestions 已排除的魚', () => {
  it('用原生 details，預設收起，summary 帶條數', () => {
    const wrapper = mountList()
    const details = wrapper.get('details')

    expect(details.attributes('open')).toBeUndefined()
    expect(details.get('summary').text()).toBe('已排除的魚（1）')
    expect(details.text()).toContain('abc gh')
  })

  it('沒有排除時寫「沒有排除的魚」', () => {
    const wrapper = mountList({ excluded: [] })

    expect(wrapper.get('summary').text()).toBe('已排除的魚（0）')
    expect(wrapper.text()).toContain('沒有排除的魚')
  })

  it('恢復推薦：名稱帶魚名，送 DELETE，成功後焦點回 summary 並宣告', async () => {
    const wrapper = mountList()
    const button = wrapper.get('[data-testid="exclusion-restore"]')

    expect(button.attributes('aria-label')).toBe('恢復推薦abc gh')
    await button.trigger('click')
    expect(h.del.mock.calls[0][0]).toBe(`${EXCLUDE_URL}/21`)

    h.del.mock.calls[0][1].onSuccess()
    await nextTick()

    expect(document.activeElement).toBe(wrapper.get('summary').element)
    expect(wrapper.get('[data-testid="suggestion-announce"]').text()).toBe('已恢復推薦abc gh')
  })

  it('排除或恢復沒收到回應時顯示「還不確定」', async () => {
    const wrapper = mountList()
    await wrapper.get('[data-testid="exclusion-restore"]').trigger('click')

    h.del.mock.calls[0][1].onFinish()
    await nextTick()

    expect(wrapper.get('[data-testid="exclusion-failure"]').text()).toContain('還不確定有沒有恢復')
  })
})
