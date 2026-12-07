import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import FishGroupMemberPicker from '@/Components/Admin/FishGroupMemberPicker.vue'

const h = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }))

vi.mock('axios', () => ({ default: { get: h.get } }))
vi.mock('@inertiajs/vue3', () => ({ router: { post: h.post } }))

const OPTIONS_URL = '/admin/fish-groups/7/fish-options'
const ADD_URL = '/admin/fish-groups/7/fish'

const fishRows = [
  { id: 11, name: '魚 B-1', image_url: '/img/11.jpg', group_name: '總稱乙' },
  { id: 12, name: '魚 C-1', image_url: '/img/12.jpg', group_name: null },
  { id: 13, name: '魚 A-9', image_url: '/img/13.jpg', group_name: '總稱甲' },
]

const mountPicker = () =>
  mount(FishGroupMemberPicker, {
    props: { groupId: 7, groupName: '總稱甲' },
    attachTo: document.body,
  })

const search = async (wrapper, text) => {
  await wrapper.get('#member-search').setValue(text)
  await vi.advanceTimersByTimeAsync(400)
  await flushPromises()
}

beforeEach(() => {
  vi.useFakeTimers()
  h.get.mockReset()
  h.post.mockReset()
  h.get.mockResolvedValue({ data: { data: fishRows, has_more: false } })
  document.body.innerHTML = ''
})

afterEach(() => {
  vi.useRealTimers()
})

describe('FishGroupMemberPicker 搜尋', () => {
  it('還沒輸入時不查詢，提示輸入魚名', () => {
    const wrapper = mountPicker()

    expect(h.get).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('輸入魚名開始搜尋')
  })

  it('輸入後依名稱查詢，每條顯示名稱與「目前屬於」', async () => {
    const wrapper = mountPicker()

    await search(wrapper, 'tapez')

    expect(h.get).toHaveBeenCalledWith(OPTIONS_URL, { params: { q: 'tapez' } })
    const rows = wrapper.findAll('[data-testid="member-option"]')
    expect(rows.map((row) => row.text())).toEqual([
      expect.stringContaining('魚 B-1'),
      expect.stringContaining('魚 C-1'),
      expect.stringContaining('魚 A-9'),
    ])
    expect(rows[0].text()).toContain('目前：總稱乙')
    expect(rows[1].text()).toContain('目前：未分組')
    expect(rows[2].text()).toContain('已在這個總稱')
    expect(rows[2].get('input').attributes('disabled')).toBeDefined()
    expect(rows[0].get('img').attributes('alt')).toBe('')
  })

  it('沒有結果時寫出搜尋字；超過上限時提示輸入更多字', async () => {
    const wrapper = mountPicker()
    h.get.mockResolvedValueOnce({ data: { data: [], has_more: false } })
    await search(wrapper, 'zzz')
    expect(wrapper.text()).toContain('找不到名稱含有「zzz」的魚')

    h.get.mockResolvedValueOnce({ data: { data: fishRows, has_more: true } })
    await search(wrapper, 'veras')
    expect(wrapper.text()).toContain('還有更多，請輸入更多字')
  })

  it('搜尋失敗時用 role=alert 說明並保留輸入，按「再試一次」重新查詢', async () => {
    const wrapper = mountPicker()
    h.get.mockRejectedValueOnce(new Error('Network Error'))

    await search(wrapper, 'tapez')

    const alert = wrapper.get('[data-testid="member-search-failure"]')
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.text()).toContain('搜尋失敗，可能是網路中斷或逾時')
    expect(wrapper.get('#member-search').element.value).toBe('tapez')

    await wrapper.get('[data-testid="member-search-retry"]').trigger('click')
    await flushPromises()
    expect(h.get).toHaveBeenCalledTimes(2)
    expect(wrapper.findAll('[data-testid="member-option"]')).toHaveLength(3)
    expect(wrapper.get('[data-testid="member-search-failure"]').text()).toBe('')
  })
})

describe('FishGroupMemberPicker 勾選與加入', () => {
  const pick = async (wrapper, ...ids) => {
    for (const id of ids) {
      await wrapper.get(`input[value="${id}"]`).setValue(true)
    }
  }

  it('沒有勾選時加入鈕停用並說明原因，已選數用 aria-live 宣告', async () => {
    const wrapper = mountPicker()
    await search(wrapper, 'tapez')

    const add = wrapper.get('[data-testid="member-add"]')
    expect(add.attributes('disabled')).toBeDefined()
    expect(wrapper.get(`#${add.attributes('aria-describedby')}`).text()).toContain(
      '請先勾選要加入的魚'
    )
    expect(wrapper.get('[data-testid="member-selected-count"]').attributes('aria-live')).toBe(
      'polite'
    )
    expect(wrapper.get('[data-testid="member-selected-count"]').text()).toBe('已選 0 條')
  })

  it('勾選後顯示「已選 N 條」與「加入已選的 N 條」', async () => {
    const wrapper = mountPicker()
    await search(wrapper, 'tapez')

    await pick(wrapper, 11, 12)

    expect(wrapper.get('[data-testid="member-selected-count"]').text()).toBe('已選 2 條')
    expect(wrapper.get('[data-testid="member-add"]').text()).toBe('加入已選的 2 條')
    expect(wrapper.get('[data-testid="member-add"]').attributes('disabled')).toBeUndefined()
  })

  it('送出時帶勾選的魚編號；成功後清掉勾選並重新查詢，讓「目前屬於」更新', async () => {
    const wrapper = mountPicker()
    await search(wrapper, 'tapez')
    await pick(wrapper, 11, 12)

    await wrapper.get('[data-testid="member-add"]').trigger('click')

    const [url, data, options] = h.post.mock.calls[0]
    expect(url).toBe(ADD_URL)
    expect(data).toEqual({ fish_ids: [11, 12] })

    options.onSuccess()
    options.onFinish()
    await flushPromises()
    expect(wrapper.get('[data-testid="member-selected-count"]').text()).toBe('已選 0 條')
    expect(h.get).toHaveBeenCalledTimes(2)
  })

  it('伺服器拒絕整批時顯示原因（role=alert），勾選保留', async () => {
    const wrapper = mountPicker()
    await search(wrapper, 'tapez')
    await pick(wrapper, 11)
    await wrapper.get('[data-testid="member-add"]').trigger('click')

    h.post.mock.calls[0][2].onError({ fish_ids: '這幾條魚已不存在，整批都沒有加入：魚 B-1' })
    h.post.mock.calls[0][2].onFinish()
    await flushPromises()

    const alert = wrapper.get('[data-testid="member-add-failure"]')
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.text()).toContain('這幾條魚已不存在，整批都沒有加入：魚 B-1')
    expect(wrapper.get('[data-testid="member-selected-count"]').text()).toBe('已選 1 條')
  })

  it('斷線或逾時時顯示失敗原因、勾選保留、可再按一次重試', async () => {
    const wrapper = mountPicker()
    await search(wrapper, 'tapez')
    await pick(wrapper, 11, 12)
    await wrapper.get('[data-testid="member-add"]').trigger('click')

    h.post.mock.calls[0][2].onFinish()
    await flushPromises()

    expect(wrapper.get('[data-testid="member-add-failure"]').text()).toContain(
      '沒有加入成功，可能是網路中斷或逾時'
    )
    expect(wrapper.get('[data-testid="member-selected-count"]').text()).toBe('已選 2 條')

    await wrapper.get('[data-testid="member-add"]').trigger('click')
    expect(h.post).toHaveBeenCalledTimes(2)
    expect(h.post.mock.calls[1][1]).toEqual({ fish_ids: [11, 12] })
    expect(wrapper.get('[data-testid="member-add-failure"]').text()).toBe('')
  })
})
