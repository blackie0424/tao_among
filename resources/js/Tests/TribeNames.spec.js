import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import TribeNames from '@/Pages/Fish/TribeNames.vue'

const mockRouter = vi.hoisted(() => ({ post: vi.fn(), put: vi.fn(), delete: vi.fn() }))

vi.mock('@inertiajs/vue3', () => ({
  Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
  router: mockRouter,
  usePage: () => ({ props: { errors: {} } }),
}))

const baseProps = {
  fish: { id: 7, name: 'Aa、Bb' },
  tribes: { yayo: [], imowrod: [] },
  canUseMainName: false,
  legacyNames: [{ name: 'Bb', tribes: ['yayo'] }],
  backups: [{ id: 3, created_at: '2026-12-13 10:00' }],
}

describe('TribeNames 歸類與還原', () => {
  beforeEach(() => vi.clearAllMocks())

  it('沒有舊名稱時不顯示舊名稱區，也沒有備份時不顯示還原區', () => {
    const wrapper = mount(TribeNames, { props: { ...baseProps, legacyNames: [], backups: [] } })
    expect(wrapper.find('[data-testid="legacy-names"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="backups"]').exists()).toBe(false)
  })

  it('舊名稱已歸到的部落預先勾選，尚未歸類的標示出來', () => {
    const wrapper = mount(TribeNames, { props: baseProps })
    const boxes = wrapper.findAll('[data-testid="legacy-names"] input[type="checkbox"]')
    expect(boxes.map((b) => [b.element.value, b.element.checked])).toEqual([['yayo', true], ['imowrod', false]])
    const none = mount(TribeNames, { props: { ...baseProps, legacyNames: [{ name: 'Bb', tribes: [] }] } })
    expect(none.get('[data-testid="legacy-names"]').text()).toContain('尚未歸類')
  })

  it('存歸類送出名稱與勾選的部落', async () => {
    const wrapper = mount(TribeNames, { props: baseProps })
    await wrapper.findAll('[data-testid="legacy-names"] input[type="checkbox"]')[1].setValue(true)
    await wrapper.get('[data-testid="legacy-names"] button').trigger('click')
    expect(mockRouter.post).toHaveBeenCalledWith('/fish/7/tribe-names/classify', { name: 'Bb', tribes: ['yayo', 'imowrod'] }, expect.anything())
  })

  it('還原前先列出差異並要求確認，確認才送出', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ token: 'tok-1', fish_name: { from: 'X', to: 'Aa、Bb' }, add: [{ tribe: 'yayo', name: 'Bb' }], remove: [{ tribe: 'iratay', name: 'Cc' }] }),
    })))
    const wrapper = mount(TribeNames, { props: baseProps, attachTo: document.body })
    await wrapper.get('[data-testid="backups"] button').trigger('click')
    await flushPromises()
    const dialog = wrapper.get('[data-testid="restore-dialog"]')
    expect(dialog.attributes('role')).toBe('dialog')
    expect(dialog.text()).toContain('「X」→「Aa、Bb」')
    expect(dialog.text()).toContain('新增：yayo　Bb')
    expect(dialog.text()).toContain('移除：iratay　Cc')
    expect(mockRouter.post).not.toHaveBeenCalled()
    expect(document.activeElement.id).toBe('restore-title')

    const confirm = dialog.findAll('button').find((b) => b.text() === '確認還原')
    await confirm.trigger('click')
    expect(mockRouter.post).toHaveBeenCalledWith('/fish/7/tribe-names/backups/3/restore', { preview_token: 'tok-1' }, expect.anything())
    wrapper.unmount()
  })

  it('預覽回來前沒有確認鈕，不能直接還原', async () => {
    let resolve
    vi.stubGlobal('fetch', vi.fn(() => new Promise((r) => { resolve = r })))
    const wrapper = mount(TribeNames, { props: baseProps, attachTo: document.body })
    await wrapper.get('[data-testid="backups"] button').trigger('click')
    const dialog = wrapper.get('[data-testid="restore-dialog"]')
    expect(dialog.text()).toContain('讀取差異中')
    expect(dialog.findAll('button').map((b) => b.text())).not.toContain('確認還原')
    expect(dialog.text()).not.toContain('沒有要改')
    resolve({ ok: true, json: async () => ({ token: 't', fish_name: null, add: [], remove: [] }) })
    await flushPromises()
    expect(dialog.findAll('button').map((b) => b.text())).toContain('確認還原')
    wrapper.unmount()
  })

  it('關閉後才回來的舊預覽不會重新打開視窗', async () => {
    let resolve
    vi.stubGlobal('fetch', vi.fn(() => new Promise((r) => { resolve = r })))
    const wrapper = mount(TribeNames, { props: baseProps, attachTo: document.body })
    await wrapper.get('[data-testid="backups"] button').trigger('click')
    await wrapper.get('[data-testid="restore-dialog"]').trigger('keydown.esc')
    resolve({ ok: true, json: async () => ({ token: 't', fish_name: null, add: [], remove: [] }) })
    await flushPromises()
    expect(wrapper.find('[data-testid="restore-dialog"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('還原失敗時在視窗內顯示錯誤，並收掉確認鈕', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ token: 't', fish_name: null, add: [], remove: [{ tribe: 'yayo', name: 'Z' }] }) })))
    mockRouter.post.mockImplementation((url, data, o) => o.onError?.({ backup: '資料在你預覽後有變動，請重新預覽再確認' }))
    const wrapper = mount(TribeNames, { props: baseProps, attachTo: document.body })
    await wrapper.get('[data-testid="backups"] button').trigger('click')
    await flushPromises()
    await wrapper.findAll('[data-testid="restore-dialog"] button').find((b) => b.text() === '確認還原').trigger('click')
    const dialog = wrapper.get('[data-testid="restore-dialog"]')
    expect(dialog.get('[role="alert"]').text()).toBe('資料在你預覽後有變動，請重新預覽再確認')
    expect(dialog.findAll('button').map((b) => b.text())).not.toContain('確認還原')
    mockRouter.post.mockReset()
    wrapper.unmount()
  })

  it('還原送出期間不能關視窗，失敗回來時才看得到錯誤', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ token: 't', fish_name: null, add: [], remove: [] }) })))
    let callbacks
    mockRouter.post.mockImplementation((url, data, o) => { callbacks = o })
    const wrapper = mount(TribeNames, { props: baseProps, attachTo: document.body })
    await wrapper.get('[data-testid="backups"] button').trigger('click')
    await flushPromises()
    await wrapper.findAll('[data-testid="restore-dialog"] button').find((b) => b.text() === '確認還原').trigger('click')

    await wrapper.get('[data-testid="restore-dialog"]').trigger('keydown.esc')
    const cancel = wrapper.findAll('[data-testid="restore-dialog"] button').find((b) => b.text() === '取消')
    expect(cancel.attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="restore-dialog"]').exists()).toBe(true)

    callbacks.onError({ backup: '還原失敗，資料沒有任何改動' })
    callbacks.onFinish()
    await flushPromises()
    expect(wrapper.get('[data-testid="restore-dialog"] [role="alert"]').text()).toBe('還原失敗，資料沒有任何改動')
    mockRouter.post.mockReset()
    wrapper.unmount()
  })

  it('舊的還原回呼不會動到後來新開的預覽', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ token: 't', fish_name: null, add: [], remove: [] }) })))
    let callbacks
    mockRouter.post.mockImplementation((url, data, o) => { callbacks = o })
    const wrapper = mount(TribeNames, { props: baseProps, attachTo: document.body })
    await wrapper.get('[data-testid="backups"] button').trigger('click')
    await flushPromises()
    await wrapper.findAll('[data-testid="restore-dialog"] button').find((b) => b.text() === '確認還原').trigger('click')
    callbacks.onFinish() // 請求結束（未成功也未報錯），視窗解鎖後關閉再重開
    await flushPromises()
    await wrapper.get('[data-testid="restore-dialog"]').trigger('keydown.esc')
    await wrapper.get('[data-testid="backups"] button').trigger('click')
    await flushPromises()

    callbacks.onError({ backup: '舊的錯誤' })
    await flushPromises()
    const dialog = wrapper.get('[data-testid="restore-dialog"]')
    expect(dialog.text()).not.toContain('舊的錯誤')
    expect(dialog.findAll('button').map((b) => b.text())).toContain('確認還原')
    mockRouter.post.mockReset()
    wrapper.unmount()
  })

  it('Tab 在視窗內循環，不會跑到遮罩後面', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ token: 't', fish_name: null, add: [], remove: [] }) })))
    const wrapper = mount(TribeNames, { props: baseProps, attachTo: document.body })
    await wrapper.get('[data-testid="backups"] button').trigger('click')
    await flushPromises()
    const buttons = wrapper.findAll('[data-testid="restore-dialog"] button')
    buttons[buttons.length - 1].element.focus()
    await wrapper.get('[data-testid="restore-dialog"]').trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(wrapper.get('#restore-title').element)
    await wrapper.get('[data-testid="restore-dialog"]').trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(buttons[buttons.length - 1].element)
    wrapper.unmount()
  })
})

describe('TribeNames 從魚名移除（#350 AC 19）', () => {
  beforeEach(() => vi.clearAllMocks())
  const removeButton = (wrapper, index = 0) => wrapper.findAll('[data-testid="remove-legacy"]')[index]

  it('還沒歸到任何部落的舊名稱：按鈕停用並說明原因，按了也不送出', async () => {
    const wrapper = mount(TribeNames, { props: { ...baseProps, legacyNames: [{ name: 'Bb', tribes: [] }] } })

    expect(removeButton(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="legacy-names"]').text()).toContain('先歸到至少一個部落才能移除')
    await removeButton(wrapper).trigger('click')
    expect(mockRouter.post).not.toHaveBeenCalled()
  })

  it('已歸到部落：確認後送出名稱；取消確認就不送', async () => {
    const wrapper = mount(TribeNames, { props: baseProps })
    expect(removeButton(wrapper).attributes('disabled')).toBeUndefined()

    vi.spyOn(window, 'confirm').mockReturnValueOnce(false)
    await removeButton(wrapper).trigger('click')
    expect(mockRouter.post).not.toHaveBeenCalled()

    vi.spyOn(window, 'confirm').mockReturnValueOnce(true)
    await removeButton(wrapper).trigger('click')
    expect(mockRouter.post).toHaveBeenCalledWith('/fish/7/tribe-names/remove-legacy', { name: 'Bb' }, expect.anything())
  })
})
