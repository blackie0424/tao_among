import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import Index from '@/Pages/Admin/FishGroups/Index.vue'

const h = vi.hoisted(() => ({
  post: vi.fn(),
  reload: vi.fn(),
  page: { props: { flash: {} } },
  errors: {},
}))

vi.mock('@inertiajs/vue3', async () => {
  const { reactive } = await import('vue')
  return {
    Head: { template: '<div />' },
    router: { reload: h.reload },
    Link: {
      template: '<a :href="href" :aria-label="$attrs[\'aria-label\']"><slot /></a>',
      props: ['href'],
    },
    usePage: () => h.page,
    useForm: (data) => {
      const form = reactive({ ...data, errors: { ...h.errors }, processing: false })
      form.post = (url, options) => h.post(url, options, form)
      form.reset = () => {
        form.name = ''
      }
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

const groups = [
  { id: 1, name: '總稱甲', fish_count: 3 },
  { id: 2, name: '總稱乙', fish_count: 0 },
]

const mountIndex = (props = { groups }) => mount(Index, { props, attachTo: document.body })

beforeEach(() => {
  h.post.mockReset()
  h.reload.mockReset()
  h.page.props = { flash: {} }
  h.errors = {}
  document.body.innerHTML = ''
})

describe('Admin/FishGroups/Index 列表', () => {
  it('每列顯示總稱名稱與魚數，0 條另寫「還沒有魚」', () => {
    const rows = mountIndex().findAll('[data-testid="fish-group-row"]')

    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('總稱甲')
    expect(rows[0].text()).toContain('3 條')
    expect(rows[0].text()).not.toContain('還沒有魚')
    expect(rows[1].text()).toContain('總稱乙')
    expect(rows[1].text()).toContain('0 條')
    expect(rows[1].text()).toContain('還沒有魚')
  })

  it('每列的「編輯」連到該總稱的編輯頁，報讀念出總稱名稱', () => {
    const links = mountIndex().findAll('[data-testid="fish-group-row"] a')

    expect(links.map((link) => link.attributes('href'))).toEqual([
      '/admin/fish-groups/1/edit',
      '/admin/fish-groups/2/edit',
    ])
    expect(links[0].text()).toBe('編輯')
    expect(links[0].attributes('aria-label')).toBe('編輯總稱甲')
  })

  it('沒有任何總稱時顯示空狀態', () => {
    const wrapper = mountIndex({ groups: [] })

    expect(wrapper.find('[data-testid="fish-group-row"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="fish-groups-empty"]').text()).toContain('還沒有任何總稱')
  })

  it('用頁面內的提示，關掉版面內建的全域提示，返回工作區', () => {
    const layout = mountIndex().getComponent({ name: 'FishAppLayout' })

    expect(layout.props('showFlash')).toBe(false)
    expect(layout.props('mobileBackUrl')).toBe('/workspace')
  })
})

describe('Admin/FishGroups/Index 建議新增的總稱', () => {
  const name_suggestions = [
    { key: 'abc', name: 'abc', count: 2, fish: [{ id: 1, name: 'abc', image_url: '/1.jpg' }] },
  ]
  const dismissed_suggestions = [
    {
      id: 5,
      key: 'def',
      name: 'def',
      count: 2,
      fish: [{ id: 2, name: 'def', image_url: '/2.jpg' }],
    },
  ]

  it('建議區放在「新增總稱」按鈕之前，列出卡片與已略過的建議', () => {
    const wrapper = mountIndex({ groups, name_suggestions, dismissed_suggestions })
    const html = wrapper.html()

    expect(wrapper.get('[data-testid="name-suggestions-heading"]').text()).toBe(
      '建議新增的總稱（1）'
    )
    expect(wrapper.findAll('[data-testid="name-suggestion-card"]')).toHaveLength(1)
    expect(wrapper.get('[data-testid="name-dismissed-card"]').text()).toContain('def')
    expect(html.indexOf('name-suggestions-heading')).toBeLessThan(html.indexOf('new-group-toggle'))
  })

  it('「重新確認」重新載入建議與總稱列表，成功後清掉提示', async () => {
    const wrapper = mountIndex({ groups, name_suggestions, dismissed_suggestions })
    const done = vi.fn()

    wrapper.getComponent({ name: 'FishGroupNameSuggestions' }).vm.$emit('recheck', done)

    expect(h.reload).toHaveBeenCalledTimes(1)
    const options = h.reload.mock.calls[0][0]
    expect(options.only).toEqual(['groups', 'name_suggestions', 'dismissed_suggestions'])
    options.onSuccess()
    expect(done).toHaveBeenCalled()
  })

  it('沒帶建議資料時照常顯示，建議區寫 0 條', () => {
    const wrapper = mountIndex()

    expect(wrapper.get('[data-testid="name-suggestions-heading"]').text()).toBe(
      '建議新增的總稱（0）'
    )
  })
})

describe('Admin/FishGroups/Index 提示（status 與 alert）', () => {
  it('提示區一開始就存在且是空的，讓報讀軟體能收到之後的變化', () => {
    const wrapper = mountIndex()

    expect(wrapper.get('[role="status"]').text()).toBe('')
    expect(wrapper.get('[role="alert"]').text()).toBe('')
  })

  it('成功訊息放在 role=status，失敗訊息放在 role=alert', () => {
    h.page.props = { flash: { success: '已新增總稱「總稱丙」', error: '這個總稱已不存在' } }
    const wrapper = mountIndex()

    expect(wrapper.get('[role="status"]').text()).toBe('已新增總稱「總稱丙」')
    expect(wrapper.get('[role="alert"]').text()).toBe('這個總稱已不存在')
  })
})

describe('Admin/FishGroups/Index 新增總稱表單', () => {
  const toggle = (wrapper) => wrapper.get('[data-testid="new-group-toggle"]')

  it('「新增總稱」是按鈕，一開始收合，並指向表單', () => {
    const wrapper = mountIndex()

    expect(toggle(wrapper).element.tagName).toBe('BUTTON')
    expect(toggle(wrapper).text()).toContain('新增總稱')
    expect(toggle(wrapper).attributes('aria-expanded')).toBe('false')
    expect(toggle(wrapper).attributes('aria-controls')).toBe('new-group-form')
    expect(wrapper.find('#new-group-form').exists()).toBe(false)
  })

  it('展開後 aria-expanded 變 true，焦點移到名稱欄', async () => {
    const wrapper = mountIndex()

    await toggle(wrapper).trigger('click')
    await nextTick()

    expect(toggle(wrapper).attributes('aria-expanded')).toBe('true')
    expect(wrapper.find('#new-group-form').exists()).toBe(true)
    expect(document.activeElement).toBe(wrapper.get('#new-group-name').element)
  })

  it('名稱輸入欄有 name 屬性', async () => {
    const wrapper = mountIndex()

    await toggle(wrapper).trigger('click')
    await nextTick()

    expect(wrapper.get('#new-group-name').attributes('name')).toBe('name')
  })

  it('按 Esc 或「取消」收合，焦點還給「新增總稱」按鈕', async () => {
    const wrapper = mountIndex()

    await toggle(wrapper).trigger('click')
    await wrapper.get('#new-group-form').trigger('keydown', { key: 'Escape' })
    await nextTick()
    expect(wrapper.find('#new-group-form').exists()).toBe(false)
    expect(document.activeElement).toBe(toggle(wrapper).element)

    await toggle(wrapper).trigger('click')
    await wrapper.get('[data-testid="new-group-cancel"]').trigger('click')
    await nextTick()
    expect(wrapper.find('#new-group-form').exists()).toBe(false)
    expect(document.activeElement).toBe(toggle(wrapper).element)
  })

  it('送出時用輸入的名稱建立總稱', async () => {
    const wrapper = mountIndex()
    await toggle(wrapper).trigger('click')

    await wrapper.get('#new-group-name').setValue('總稱丙')
    await wrapper.get('#new-group-form').trigger('submit')

    expect(h.post).toHaveBeenCalledTimes(1)
    const [url, , form] = h.post.mock.calls[0]
    expect(url).toBe('/admin/fish-groups')
    expect(form.name).toBe('總稱丙')
  })

  it('建立成功後收合表單，焦點還給「新增總稱」按鈕', async () => {
    const wrapper = mountIndex()
    await toggle(wrapper).trigger('click')
    await wrapper.get('#new-group-form').trigger('submit')

    h.post.mock.calls[0][1].onSuccess()
    await nextTick()

    expect(wrapper.find('#new-group-form').exists()).toBe(false)
    expect(document.activeElement).toBe(toggle(wrapper).element)
  })

  it('驗證失敗時錯誤訊息用 aria-describedby 連到名稱欄，焦點回到名稱欄', async () => {
    h.errors = { name: '這個名稱已經有了（不分大小寫）' }
    const wrapper = mountIndex()
    await toggle(wrapper).trigger('click')
    await wrapper.get('#new-group-form').trigger('submit')
    wrapper.get('[data-testid="new-group-toggle"]').element.focus()

    h.post.mock.calls[0][1].onError()
    await nextTick()

    const input = wrapper.get('#new-group-name')
    expect(input.attributes('aria-invalid')).toBe('true')
    const message = wrapper.get(`#${input.attributes('aria-describedby')}`)
    expect(message.text()).toContain('這個名稱已經有了（不分大小寫）')
    expect(document.activeElement).toBe(input.element)
  })

  describe('斷線或逾時', () => {
    const FAILURE_START = '還不確定有沒有建立成功'

    // 請求結束時既沒有成功、也沒有驗證錯誤，就是斷線、逾時或伺服器錯誤
    const finishWithoutResult = (callIndex = 0) => h.post.mock.calls[callIndex][1].onFinish()

    it('顯示失敗原因（role=alert），表單保持開啟、輸入的名稱還在', async () => {
      const wrapper = mountIndex()
      await toggle(wrapper).trigger('click')
      await wrapper.get('#new-group-name').setValue('總稱丙')
      await wrapper.get('#new-group-form').trigger('submit')

      finishWithoutResult()
      await nextTick()

      expect(wrapper.get('[data-testid="new-group-failure"]').attributes('role')).toBe('alert')
      expect(wrapper.get('[data-testid="new-group-failure"]').text()).toContain(FAILURE_START)
      expect(wrapper.get('[data-testid="new-group-failure"]').text()).toContain('可能已經建立')
      expect(wrapper.get('[data-testid="new-group-failure"]').text()).not.toContain(
        '沒有建立成功，'
      )
      expect(wrapper.find('#new-group-form').exists()).toBe(true)
      expect(wrapper.get('#new-group-name').element.value).toBe('總稱丙')
    })

    it('可以重試：再按「建立」會用同一個名稱再送一次，並清掉上一次的失敗訊息', async () => {
      const wrapper = mountIndex()
      await toggle(wrapper).trigger('click')
      await wrapper.get('#new-group-name').setValue('總稱丙')
      await wrapper.get('#new-group-form').trigger('submit')
      finishWithoutResult(0)
      await nextTick()

      await wrapper.get('#new-group-form').trigger('submit')
      await nextTick()

      expect(h.post).toHaveBeenCalledTimes(2)
      expect(h.post.mock.calls[1][2].name).toBe('總稱丙')
      expect(wrapper.find('[data-testid="new-group-failure"] p').exists()).toBe(false)

      h.post.mock.calls[1][1].onSuccess()
      h.post.mock.calls[1][1].onFinish()
      await nextTick()
      expect(wrapper.find('#new-group-form').exists()).toBe(false)
    })

    it('「重新確認」重新載入列表，名稱還在，確認後清掉提示', async () => {
      const wrapper = mountIndex()
      await toggle(wrapper).trigger('click')
      await wrapper.get('#new-group-name').setValue('總稱丙')
      await wrapper.get('#new-group-form').trigger('submit')
      finishWithoutResult()
      await nextTick()

      await wrapper
        .get('[data-testid="new-group-failure"] [data-testid="failure-recheck"]')
        .trigger('click')

      expect(h.reload.mock.calls[0][0]).toMatchObject({ only: ['groups'] })
      h.reload.mock.calls[0][0].onSuccess()
      await nextTick()
      expect(wrapper.find('[data-testid="new-group-failure"] p').exists()).toBe(false)
      expect(wrapper.get('#new-group-name').element.value).toBe('總稱丙')
    })

    it('成功或驗證失敗後的結束不算斷線，不顯示失敗訊息', async () => {
      const wrapper = mountIndex()
      await toggle(wrapper).trigger('click')
      await wrapper.get('#new-group-form').trigger('submit')
      h.post.mock.calls[0][1].onError()
      h.post.mock.calls[0][1].onFinish()
      await nextTick()

      expect(wrapper.find('[data-testid="new-group-failure"] p').exists()).toBe(false)
    })

    it('收合表單後再展開，不留著舊的失敗訊息', async () => {
      const wrapper = mountIndex()
      await toggle(wrapper).trigger('click')
      await wrapper.get('#new-group-form').trigger('submit')
      finishWithoutResult()
      await nextTick()

      await wrapper.get('[data-testid="new-group-cancel"]').trigger('click')
      await toggle(wrapper).trigger('click')
      await nextTick()

      expect(wrapper.find('[data-testid="new-group-failure"] p').exists()).toBe(false)
    })
  })
})
