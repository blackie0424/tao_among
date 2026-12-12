import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import Edit from '@/Pages/Admin/FishGroups/Edit.vue'

const h = vi.hoisted(() => ({
  put: vi.fn(),
  del: vi.fn(),
  reload: vi.fn(),
  visit: vi.fn(),
  page: { props: { flash: {} } },
  errors: {},
}))

vi.mock('@inertiajs/vue3', async () => {
  const { reactive } = await import('vue')
  return {
    Head: { template: '<div />' },
    router: { delete: h.del, reload: h.reload, visit: h.visit },
    usePage: () => h.page,
    useForm: (data) => {
      const form = reactive({ ...data, errors: { ...h.errors }, processing: false })
      form.put = (url, options) => h.put(url, options, form)
      form.clearErrors = () => {
        form.errors = {}
      }
      return form
    },
  }
})

vi.mock('@/Layouts/FishAppLayout.vue', () => ({
  default: {
    name: 'FishAppLayout',
    props: ['pageTitle', 'mobileBackUrl', 'mobileBackText', 'showFlash'],
    template: '<main><slot /></main>',
  },
}))

const group = { id: 7, name: '總稱甲' }
const fish = [
  { id: 11, name: '魚 A-1', image_url: '/img/11.jpg' },
  { id: 12, name: '魚 A-2', image_url: '/img/12.jpg' },
]

const mountEdit = (props = { group, fish }) =>
  mount(Edit, {
    props,
    attachTo: document.body,
    global: {
      stubs: {
        FishGroupSuggestions: {
          template: '<div data-testid="suggestions-stub" />',
          props: ['groupId', 'groupName', 'suggestions', 'excluded'],
          emits: ['adopted', 'recheck'],
        },
        FishGroupMemberPicker: {
          template: '<div data-testid="picker-stub" />',
          props: ['groupId', 'groupName'],
        },
      },
    },
  })

beforeEach(() => {
  h.put.mockReset()
  h.del.mockReset()
  h.reload.mockReset()
  h.visit.mockReset()
  h.page.props = { flash: {} }
  h.errors = {}
  document.body.innerHTML = ''
})

describe('Admin/FishGroups/Edit 版面與成員', () => {
  it('用頁面內的提示、返回魚類分組列表，並把總稱交給加入魚元件', () => {
    const wrapper = mountEdit()
    const layout = wrapper.getComponent({ name: 'FishAppLayout' })

    expect(layout.props('showFlash')).toBe(false)
    expect(layout.props('mobileBackUrl')).toBe('/admin/fish-groups')
    expect(wrapper.get('[data-testid="picker-stub"]').exists()).toBe(true)
    expect(wrapper.getComponent('[data-testid="picker-stub"]').props()).toEqual({
      groupId: 7,
      groupName: '總稱甲',
    })
  })

  it('把推薦與已排除的魚交給推薦區，位置在底下的魚與加入魚之間', () => {
    const suggestions = [{ id: 31, name: 'abc', image_url: '/i.jpg', reason: '名字完全一樣' }]
    const excluded = [{ id: 32, name: 'abc x', image_url: '/j.jpg' }]
    const wrapper = mountEdit({ group, fish, suggestions, excluded })

    expect(wrapper.getComponent('[data-testid="suggestions-stub"]').props()).toEqual({
      groupId: 7,
      groupName: '總稱甲',
      suggestions,
      excluded,
    })
    const order = wrapper
      .findAll(
        '[data-testid="section-members"], [data-testid="suggestions-stub"], [data-testid="picker-stub"]'
      )
      .map((el) => el.attributes('data-testid'))
    expect(order).toEqual(['section-members', 'suggestions-stub', 'picker-stub'])
  })

  it('採用有加入魚時，焦點移到「底下的魚」標題', async () => {
    const wrapper = mountEdit()

    wrapper.getComponent('[data-testid="suggestions-stub"]').vm.$emit('adopted')
    await nextTick()
    await nextTick()

    expect(document.activeElement).toBe(wrapper.get('[data-testid="members-heading"]').element)
  })

  it('依序顯示標題、名稱、底下的魚、加入魚、刪除（單頁往下排）', () => {
    const order = mountEdit()
      .findAll(
        '[data-testid="section-name"], [data-testid="section-members"], [data-testid="picker-stub"], [data-testid="delete-group"]'
      )
      .map((el) => el.attributes('data-testid'))

    expect(order).toEqual(['section-name', 'section-members', 'picker-stub', 'delete-group'])
  })

  it('標題寫魚數；每條魚顯示縮圖（裝飾用）與名稱，「移出」的報讀念出魚名與總稱', () => {
    const wrapper = mountEdit()

    expect(wrapper.get('[data-testid="members-heading"]').text()).toBe('底下的魚（2）')
    const rows = wrapper.findAll('[data-testid="member-row"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('魚 A-1')
    expect(rows[0].get('img').attributes('alt')).toBe('')
    expect(rows[0].get('img').attributes('width')).toBe('56')
    expect(rows[0].get('img').attributes('height')).toBe('56')
    expect(rows[0].get('button').text()).toBe('移出')
    expect(rows[0].get('button').attributes('aria-label')).toBe('把魚 A-1移出總稱甲')
  })

  it('沒有魚時寫出空狀態，標題仍寫 0 條', () => {
    const wrapper = mountEdit({ group, fish: [] })

    expect(wrapper.get('[data-testid="members-heading"]').text()).toBe('底下的魚（0）')
    expect(wrapper.get('[data-testid="members-empty"]').text()).toContain('這個總稱底下還沒有魚')
  })
})

describe('Admin/FishGroups/Edit 移出', () => {
  const clickRemove = (wrapper, index) =>
    wrapper.findAll('[data-testid="member-row"] button')[index].trigger('click')

  it('按「移出」送出刪除請求', async () => {
    const wrapper = mountEdit()

    await clickRemove(wrapper, 0)

    expect(h.del.mock.calls[0][0]).toBe('/admin/fish-groups/7/fish/11')
  })

  it('移出後焦點移到下一條的「移出」，沒有下一條就移到標題', async () => {
    const wrapper = mountEdit()
    await clickRemove(wrapper, 0)

    await wrapper.setProps({ fish: [fish[1]] })
    await h.del.mock.calls[0][1].onSuccess()
    await nextTick()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="member-row"] button').element)

    await clickRemove(wrapper, 0)
    await wrapper.setProps({ fish: [] })
    await h.del.mock.calls[1][1].onSuccess()
    await nextTick()
    expect(document.activeElement).toBe(wrapper.get('[data-testid="members-heading"]').element)
  })

  it('斷線或逾時時顯示失敗原因（role=alert），魚仍在清單', async () => {
    const wrapper = mountEdit()
    await clickRemove(wrapper, 0)

    h.del.mock.calls[0][1].onFinish()
    await nextTick()

    expect(wrapper.get('[data-testid="remove-failure"]').attributes('role')).toBe('alert')
    expect(wrapper.get('[data-testid="remove-failure"]').text()).toContain('還不確定有沒有移出成功')
    expect(wrapper.findAll('[data-testid="member-row"]')).toHaveLength(2)
  })
})

describe('Admin/FishGroups/Edit 改名', () => {
  it('名稱欄帶入目前的名稱，送出時用輸入的名稱改名', async () => {
    const wrapper = mountEdit()
    expect(wrapper.get('#group-name').element.value).toBe('總稱甲')

    await wrapper.get('#group-name').setValue('總稱丁')
    await wrapper.get('#rename-form').trigger('submit')

    const [url, , form] = h.put.mock.calls[0]
    expect(url).toBe('/admin/fish-groups/7')
    expect(form.name).toBe('總稱丁')
  })

  it('驗證失敗時錯誤訊息連到名稱欄，焦點回到名稱欄', async () => {
    h.errors = { name: '這個名稱已經有了（不分大小寫）' }
    const wrapper = mountEdit()
    await wrapper.get('#rename-form').trigger('submit')
    wrapper.get('[data-testid="delete-group"]').element.focus()

    h.put.mock.calls[0][1].onError()
    await nextTick()

    const input = wrapper.get('#group-name')
    expect(input.attributes('aria-invalid')).toBe('true')
    expect(wrapper.get(`#${input.attributes('aria-describedby')}`).text()).toContain(
      '這個名稱已經有了'
    )
    expect(document.activeElement).toBe(input.element)
  })

  it('斷線或逾時時保留輸入並說明原因，可再按一次「改名」', async () => {
    const wrapper = mountEdit()
    await wrapper.get('#group-name').setValue('總稱丁')
    await wrapper.get('#rename-form').trigger('submit')

    h.put.mock.calls[0][1].onFinish()
    await nextTick()

    expect(wrapper.get('[data-testid="rename-failure"]').attributes('role')).toBe('alert')
    expect(wrapper.get('[data-testid="rename-failure"]').text()).toContain('還不確定有沒有改名成功')
    expect(wrapper.get('#group-name').element.value).toBe('總稱丁')
  })
})

describe('Admin/FishGroups/Edit 刪除總稱', () => {
  const openDialog = async (wrapper) => {
    await wrapper.get('[data-testid="delete-group"]').trigger('click')
    await nextTick()
  }

  it('按「刪除這個總稱」開啟確認視窗，寫明底下有幾條魚，焦點在「取消」', async () => {
    const wrapper = mountEdit()
    wrapper.get('[data-testid="delete-group"]').element.focus()

    await openDialog(wrapper)

    expect(wrapper.get('[role="alertdialog"]').text()).toContain('底下 2 條魚會變成未分組')
    expect(document.activeElement).toBe(wrapper.get('[data-testid="delete-cancel"]').element)
  })

  it('按 Esc 取消，視窗關閉並把焦點還給「刪除這個總稱」', async () => {
    const wrapper = mountEdit()
    wrapper.get('[data-testid="delete-group"]').element.focus()
    await openDialog(wrapper)

    await wrapper.get('[role="alertdialog"]').trigger('keydown', { key: 'Escape' })
    await nextTick()

    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[data-testid="delete-group"]').element)
    expect(h.del).not.toHaveBeenCalled()
  })

  it('確認後送出刪除；斷線時視窗保持開啟並說明原因，可重試', async () => {
    const wrapper = mountEdit()
    await openDialog(wrapper)

    await wrapper.get('[data-testid="delete-confirm"]').trigger('click')
    expect(h.del.mock.calls[0][0]).toBe('/admin/fish-groups/7')

    h.del.mock.calls[0][1].onFinish()
    await nextTick()
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="delete-failure"]').text()).toContain('還不確定有沒有刪除成功')

    await wrapper.get('[data-testid="delete-confirm"]').trigger('click')
    expect(h.del).toHaveBeenCalledTimes(2)
  })
})

describe('Admin/FishGroups/Edit 回應遺失時的重新確認', () => {
  it('移出：提示不說「沒有成功」，「重新確認」重新載入這個總稱與成員', async () => {
    const wrapper = mountEdit()
    await wrapper.findAll('[data-testid="member-row"] button')[0].trigger('click')
    h.del.mock.calls[0][1].onFinish()
    await nextTick()

    const notice = wrapper.get('[data-testid="remove-failure"]')
    expect(notice.text()).toContain('操作有可能已經完成')
    expect(notice.text()).not.toContain('沒有移出成功，')

    await notice.get('[data-testid="failure-recheck"]').trigger('click')
    expect(h.reload.mock.calls[0][0]).toMatchObject({
      only: ['group', 'fish', 'suggestions', 'excluded'],
    })
  })

  it('改名：「重新確認」重新載入，輸入的名稱還在', async () => {
    const wrapper = mountEdit()
    await wrapper.get('#group-name').setValue('總稱丁')
    await wrapper.get('#rename-form').trigger('submit')
    h.put.mock.calls[0][1].onFinish()
    await nextTick()

    await wrapper
      .get('[data-testid="rename-failure"] [data-testid="failure-recheck"]')
      .trigger('click')

    expect(h.reload).toHaveBeenCalledTimes(1)
    expect(wrapper.get('#group-name').element.value).toBe('總稱丁')
  })

  it('刪除：伺服器可能已經刪掉，所以引導回列表確認，不去重新載入已不存在的編輯頁', async () => {
    const wrapper = mountEdit()
    await wrapper.get('[data-testid="delete-group"]').trigger('click')
    await wrapper.get('[data-testid="delete-confirm"]').trigger('click')
    h.del.mock.calls[0][1].onFinish()
    await nextTick()

    expect(wrapper.get('[data-testid="delete-failure"]').text()).toContain('總稱有可能已經刪除')
    await wrapper
      .get('[data-testid="delete-failure"] [data-testid="failure-recheck"]')
      .trigger('click')

    expect(h.visit).toHaveBeenCalledWith('/admin/fish-groups')
    expect(h.reload).not.toHaveBeenCalled()
  })
})
