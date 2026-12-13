import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import CreateFishAudio from '@/Pages/CreateFishAudio.vue'
import FishAudioList from '@/Pages/FishAudioList.vue'
import EditAudio from '@/Pages/Fish/EditAudio.vue'
import { router } from '@inertiajs/vue3'

vi.mock('@inertiajs/vue3', () => ({
  Head: { template: '<div />' },
  Link: { props: ['href'], template: '<a :href="href"><slot /></a>' },
  router: { visit: vi.fn(), put: vi.fn(), delete: vi.fn() },
}))
vi.mock('@/Components/UI/Volume.vue', () => ({ default: { template: '<span data-testid="volume" />' } }))
vi.mock('@/utils/fishListCache', () => ({ markFishStale: vi.fn() }))

const Layout = { props: ['mobileBackUrl', 'mobileBackText'], template: '<main><slot /></main>' }
const stubs = { FishAppLayout: Layout, Volume: true }
const TRIBES = ['ivalino', 'imowrod', 'yayo']
const TRIBE_NAMES = { ivalino: [], imowrod: ['Rahet'], yayo: ['Mavaheng', 'Vaheng'] }
let wrapper
beforeEach(() => vi.clearAllMocks())
afterEach(() => wrapper?.unmount())

const create = (props = {}) =>
  (wrapper = mount(CreateFishAudio, {
    props: { fish: { id: 4, name: 'Rahet' }, names: ['Rahet'], tribes: TRIBES, tribeNames: TRIBE_NAMES, ...props },
    global: { stubs },
  }))

describe('新增發音：魚有部落名稱時先選部落再選該部落的名稱（#350 AC 12）', () => {
  it('不問「要錄哪個名稱」；選部落前提示先選部落', () => {
    create()
    expect(wrapper.text()).not.toContain('要錄哪個名稱')
    expect(wrapper.get('[data-testid="tribe-name-choice"]').text()).toContain('請先選部落')
  })

  it('選了部落只列出該部落的名稱', async () => {
    create()
    await wrapper.get('[data-tribe="yayo"]').trigger('click')
    expect(wrapper.findAll('[data-name]').map((b) => b.attributes('data-name'))).toEqual(['Mavaheng', 'Vaheng'])
    await wrapper.get('[data-tribe="imowrod"]').trigger('click')
    expect(wrapper.findAll('[data-name]').map((b) => b.attributes('data-name'))).toEqual(['Rahet'])
  })

  it('部落只有一個名稱就自動選；換到沒有該名稱的部落會清掉原本選的名稱', async () => {
    create()
    await wrapper.get('[data-tribe="imowrod"]').trigger('click')
    expect(wrapper.get('[data-name="Rahet"]').attributes('aria-checked')).toBe('true')
    await wrapper.get('[data-tribe="yayo"]').trigger('click')
    expect(wrapper.findAll('[data-name]').every((b) => b.attributes('aria-checked') === 'false')).toBe(true)
  })

  it('部落沒有名稱：顯示提示與設定連結，不能送出', async () => {
    create()
    await wrapper.get('[data-tribe="ivalino"]').trigger('click')
    const choice = wrapper.get('[data-testid="tribe-name-choice"]')
    expect(choice.text()).toContain('這個部落還沒有名稱，請先到部落名稱設定')
    expect(choice.get('a').attributes('href')).toBe('/fish/4/tribe-names')
    await wrapper.get('form').trigger('submit')
    expect(wrapper.get('[role="alert"]').text()).toContain('這個部落還沒有名稱')
  })

  it('名稱選項是單選群組：群組有名稱、選中狀態用 aria-checked', async () => {
    create()
    await wrapper.get('[data-tribe="yayo"]').trigger('click')
    const group = wrapper.get('[role="radiogroup"][aria-label="名稱"]')
    expect(group.findAll('[role="radio"]')).toHaveLength(2)
    await wrapper.get('[data-name="Vaheng"]').trigger('click')
    expect(wrapper.get('[data-name="Vaheng"]').attributes('aria-checked')).toBe('true')
    expect(wrapper.get('[data-name="Mavaheng"]').attributes('aria-checked')).toBe('false')
  })

  it('沒有部落名稱的魚（tribeNames 為 null）仍照舊先選名稱，不出現名稱單選', () => {
    create({ tribeNames: null, names: ['甲', '乙'], fish: { id: 4, name: '甲、乙' } })
    expect(wrapper.text()).toContain('要錄哪個名稱')
    expect(wrapper.find('[data-testid="tribe-name-choice"]').exists()).toBe(false)
  })
})

describe('管理發音頁：魚有部落名稱時依（部落、名稱）分組（#350 AC 14）', () => {
  const list = (props = {}) =>
    (wrapper = mount(FishAudioList, {
      props: {
        fish: { id: 4, name: 'Rahet' },
        tribes: TRIBES,
        tribeMode: true,
        tribeNames: TRIBE_NAMES,
        audioGroups: [
          { tribe: 'yayo', name: 'Mavaheng', audios: [] },
          { tribe: 'imowrod', name: 'Mavaheng', audios: [] },
        ],
        unassignedAudios: [],
        ...props,
      },
      global: { stubs },
    }))

  it('同名稱在不同部落是兩個分組，各有部落標籤與帶部落的新增連結', () => {
    list()
    const tags = wrapper.findAll('[data-testid="group-tribe"]').map((t) => t.text())
    expect(tags).toEqual(['yayo', 'imowrod'])
    const hrefs = wrapper.findAll('a').map((a) => a.attributes('href')).filter((h) => h?.includes('audio/create'))
    expect(hrefs).toEqual(['/fish/4/audio/create?name=Mavaheng&tribe=yayo', '/fish/4/audio/create?name=Mavaheng&tribe=imowrod'])
  })

  it('未對應的錄音顯示原本的部落與名稱，部落為空顯示「部落不明」', () => {
    list({ unassignedAudios: [{ id: 7, name: 'x.m4a', locate: null, spoken_name: 'Old', url: 'u' }] })
    expect(wrapper.get('[data-testid="unmatched-label"]').text()).toBe('部落不明／Old')
  })

  it('改派要同時選部落與名稱，名稱只列所選部落的；送出帶部落與名稱', async () => {
    list({ unassignedAudios: [{ id: 7, name: 'x.m4a', locate: null, spoken_name: 'Old', url: 'u' }] })
    const [tribeSelect, nameSelect] = wrapper.findAll('[data-testid="unassigned"] select')
    const button = wrapper.findAll('[data-testid="unassigned"] button').find((b) => b.text() === '改派')
    expect(button.attributes('disabled')).toBeDefined()

    await tribeSelect.setValue('yayo')
    expect(nameSelect.findAll('option').map((o) => o.text())).toEqual(['選名稱', 'Mavaheng', 'Vaheng'])
    await nameSelect.setValue('Vaheng')
    await button.trigger('click')

    expect(router.put).toHaveBeenCalledWith('/fish/4/audio/7/name', { name: 'Vaheng', tribe: 'yayo' })
  })
})

describe('編輯發音：魚有部落名稱時可同時改部落與名稱', () => {
  it('送出帶 name；沒有部落名稱的魚不帶', async () => {
    wrapper = mount(EditAudio, {
      props: { fish: { id: 4, name: 'Rahet' }, audio: { id: 9, locate: 'yayo', spoken_name: 'Mavaheng' }, tribes: TRIBES, tribeNames: TRIBE_NAMES },
      global: { stubs },
    })
    await wrapper.get('[data-tribe="yayo"]').trigger('click')
    await wrapper.get('[data-name="Vaheng"]').trigger('click')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(router.put).toHaveBeenCalledWith('/fish/4/audio/9', { tribe: 'yayo', name: 'Vaheng' }, expect.anything())
  })
})

describe('名稱與部落單選群組的鍵盤操作（#350 AC 21）', () => {
  it('方向鍵移動選取並把焦點帶過去，Tab 只停在選中的那一個', async () => {
    create()
    await wrapper.get('[data-tribe="yayo"]').trigger('click')
    const tribes = wrapper.findAll('[data-tribe]')
    expect(tribes.map((b) => b.attributes('tabindex'))).toEqual(['-1', '-1', '0'])

    await wrapper.get('[data-tribe="yayo"]').trigger('keydown', { key: 'ArrowLeft' })
    expect(wrapper.get('[data-tribe="imowrod"]').attributes('aria-checked')).toBe('true')

    const names = () => wrapper.findAll('[data-name]')
    expect(names().map((b) => b.attributes('tabindex'))).toEqual(['0'])
    await wrapper.get('[data-tribe="yayo"]').trigger('click')
    expect(names().map((b) => b.attributes('tabindex'))).toEqual(['0', '-1'])
    await names()[0].trigger('keydown', { key: 'ArrowDown' }) // 還沒選時，往後＝第一個
    expect(wrapper.get('[data-name="Mavaheng"]').attributes('aria-checked')).toBe('true')
    await wrapper.get('[data-name="Mavaheng"]').trigger('keydown', { key: 'ArrowDown' })
    expect(wrapper.get('[data-name="Vaheng"]').attributes('aria-checked')).toBe('true')
    await wrapper.get('[data-name="Vaheng"]').trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.get('[data-name="Mavaheng"]').attributes('aria-checked')).toBe('true') // 繞回第一個
  })
})

describe('管理發音頁：改派與未對應的主要發音', () => {
  const list = (props = {}) =>
    (wrapper = mount(FishAudioList, {
      props: { fish: { id: 4, name: 'Rahet' }, tribes: TRIBES, tribeMode: true, tribeNames: TRIBE_NAMES, audioGroups: [], unassignedAudios: [], ...props },
      global: { stubs },
    }))

  it('換部落後原本選的名稱不在新部落：名稱被清掉、改派按鈕不能按', async () => {
    list({ unassignedAudios: [{ id: 7, name: 'x.m4a', locate: null, spoken_name: 'Old', url: 'u' }] })
    const [tribeSelect, nameSelect] = wrapper.findAll('[data-testid="unassigned"] select')
    const button = () => wrapper.findAll('[data-testid="unassigned"] button').find((b) => b.text() === '改派')

    await tribeSelect.setValue('yayo')
    await nameSelect.setValue('Vaheng')
    expect(button().attributes('disabled')).toBeUndefined()

    await tribeSelect.setValue('imowrod') // imowrod 沒有 Vaheng
    expect(button().attributes('disabled')).toBeDefined()
    await button().trigger('click')
    expect(router.put).not.toHaveBeenCalled()
  })

  it('未對應的錄音（含部落不明）有名稱就能設為魚頁使用', async () => {
    list({ unassignedAudios: [{ id: 7, name: 'x.m4a', locate: null, spoken_name: 'Old', url: 'u' }, { id: 8, name: 'y.m4a', locate: 'yayo', spoken_name: null, url: 'u' }] })
    const buttons = wrapper.findAll('[data-testid="unassigned"] button').filter((b) => b.text() === '設為魚頁使用')
    expect(buttons).toHaveLength(1) // 沒有名稱的那段不能設

    await buttons[0].trigger('click')
    expect(router.put).toHaveBeenCalledWith('/fish/4/audio/7/set-base')
  })
})

describe('未對應錄音的主要標記不誤稱魚頁正在使用（#350 AC 14、15）', () => {
  it('只寫「此組的主要發音」，不顯示「魚頁目前使用」', () => {
    wrapper = mount(FishAudioList, {
      props: {
        fish: { id: 4, name: 'Rahet' },
        tribes: TRIBES,
        tribeMode: true,
        tribeNames: TRIBE_NAMES,
        audioGroups: [],
        unassignedAudios: [{ id: 7, name: 'x.m4a', locate: 'imowrod', spoken_name: 'Old', is_primary: true, url: 'u' }],
      },
      global: { stubs },
    })
    const unassigned = wrapper.get('[data-testid="unassigned"]')
    expect(unassigned.get('[data-testid="group-primary"]').text()).toBe('此組的主要發音')
    expect(unassigned.text()).not.toContain('魚頁目前使用')
    expect(unassigned.findAll('button').map((b) => b.text())).not.toContain('設為魚頁使用') // 已經是這組的主要發音
  })
})
