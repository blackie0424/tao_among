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
      json: async () => ({ fish_name: { from: 'X', to: 'Aa、Bb' }, add: [{ tribe: 'yayo', name: 'Bb' }], remove: [{ tribe: 'iratay', name: 'Cc' }] }),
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
    expect(mockRouter.post).toHaveBeenCalledWith('/fish/7/tribe-names/backups/3/restore', {}, expect.anything())
    wrapper.unmount()
  })
})
