import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import Index from '@/Pages/FishGroups/Index.vue'
import { FISH_GROUP_EXPANSION_KEY } from '@/composables/useFishGroupExpansion'

vi.mock('@inertiajs/vue3', () => ({
  Head: { template: '<div />' },
  Link: { template: '<a :href="href"><slot /></a>', props: ['href'] },
}))

vi.mock('@/Layouts/FishAppLayout.vue', () => ({
  default: {
    name: 'FishAppLayout',
    props: ['pageTitle', 'mobileBackUrl', 'mobileBackText'],
    template: '<main><slot /></main>',
  },
}))

const fish = (id, name) => ({ id, name, image_url: `https://img.example/${id}.jpg` })

const groups = [
  { id: 3, name: 'arayo', fish_count: 2, fish: [fish(31, 'arayo'), fish(32, 'sosowen')] },
  { id: 7, name: 'ilek', fish_count: 1, fish: [fish(71, 'ilek')] },
]
const ungrouped = [fish(91, 'acipalapa'), fish(92, 'alilis')]

const mountIndex = (props = { groups, ungrouped }) =>
  mount(Index, { props, attachTo: document.body })

const sectionOf = (wrapper, testId) => wrapper.get(`[data-testid="${testId}"]`)
const isOpen = (wrapper, testId) => sectionOf(wrapper, testId).element.open
const toggle = async (wrapper, testId) => {
  const details = sectionOf(wrapper, testId).element
  details.open = !details.open
  details.dispatchEvent(new Event('toggle'))
  await nextTick()
}
const stored = () => JSON.parse(sessionStorage.getItem(FISH_GROUP_EXPANSION_KEY))

beforeEach(() => {
  sessionStorage.clear()
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

describe('FishGroups/Index 樹狀頁', () => {
  it('標題、返回首頁，每個總稱一列寫名稱與 N 條，預設全部收合', () => {
    const wrapper = mountIndex()

    expect(wrapper.get('h1').text()).toBe('依總稱分組')
    expect(wrapper.getComponent({ name: 'FishAppLayout' }).props()).toMatchObject({
      mobileBackUrl: '/',
      mobileBackText: '首頁',
    })
    const summaries = wrapper.findAll('summary').map((s) =>
      s
        .findAll('span')
        .map((span) => span.text())
        .join(' ')
    )
    expect(summaries).toEqual(['arayo 2 條', 'ilek 1 條', '未分組（2 條）'])
    expect(isOpen(wrapper, 'group-3')).toBe(false)
    expect(isOpen(wrapper, 'group-7')).toBe(false)
    expect(isOpen(wrapper, 'group-ungrouped')).toBe(false)
  })

  it('展開後列出魚：縮圖是裝飾、魚名連到帶 from 的魚頁', () => {
    const wrapper = mountIndex()
    const links = sectionOf(wrapper, 'group-3').findAll('a')

    expect(links.map((a) => a.text())).toEqual(['arayo', 'sosowen'])
    expect(links[0].attributes('href')).toBe('/fish/31?from=fish-groups')
    const img = links[0].get('img')
    expect(img.attributes('alt')).toBe('')
    expect(img.attributes('src')).toBe('https://img.example/31.jpg')
    expect(img.attributes('loading')).toBe('lazy')
    expect(
      sectionOf(wrapper, 'group-ungrouped')
        .findAll('a')
        .map((a) => a.attributes('href'))
    ).toEqual(['/fish/91?from=fish-groups', '/fish/92?from=fish-groups'])
  })

  it('報讀：每列 summary 念出名稱與條數，展開狀態由原生 details 提供', () => {
    const wrapper = mountIndex()
    const summary = sectionOf(wrapper, 'group-3').get('summary')

    expect(summary.attributes('aria-label')).toBe('arayo，2 條')
    expect(sectionOf(wrapper, 'group-ungrouped').get('summary').attributes('aria-label')).toBe(
      '未分組，2 條'
    )
  })

  it('沒有任何總稱時顯示空狀態文字，仍列未分組', () => {
    const wrapper = mountIndex({ groups: [], ungrouped })

    expect(wrapper.get('[data-testid="groups-empty"]').text()).toBe(
      '還沒有分組，田調人員建立後會出現在這裡'
    )
    expect(wrapper.find('[data-testid="group-ungrouped"]').exists()).toBe(true)
  })

  it('未分組 0 條時整列不出現', () => {
    const wrapper = mountIndex({ groups, ungrouped: [] })

    expect(wrapper.find('[data-testid="group-ungrouped"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="groups-empty"]').exists()).toBe(false)
  })
})

describe('FishGroups/Index 展開狀態', () => {
  it('展開或收合就寫入，總稱用編號、未分組用專用鍵', async () => {
    const wrapper = mountIndex()

    await toggle(wrapper, 'group-7')
    await toggle(wrapper, 'group-ungrouped')
    expect(stored()).toEqual([7, 'ungrouped'])

    await toggle(wrapper, 'group-7')
    expect(stored()).toEqual(['ungrouped'])
  })

  it('載入時還原上次展開的，已刪除的總稱忽略', () => {
    sessionStorage.setItem(FISH_GROUP_EXPANSION_KEY, JSON.stringify([3, 99, 'ungrouped']))

    const wrapper = mountIndex()

    expect(isOpen(wrapper, 'group-3')).toBe(true)
    expect(isOpen(wrapper, 'group-7')).toBe(false)
    expect(isOpen(wrapper, 'group-ungrouped')).toBe(true)
  })

  it('存的內容壞掉時當作全部收合', () => {
    sessionStorage.setItem(FISH_GROUP_EXPANSION_KEY, '{not json')

    const wrapper = mountIndex()

    expect(isOpen(wrapper, 'group-3')).toBe(false)
  })

  it('瀏覽器不能存時頁面照常可用，一律收合', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    const wrapper = mountIndex()
    expect(isOpen(wrapper, 'group-3')).toBe(false)

    await toggle(wrapper, 'group-3')
    expect(isOpen(wrapper, 'group-3')).toBe(true)
  })

  it('舊紀錄讀得到、但新的寫不進去時，丟掉舊紀錄，回來時一律收合', async () => {
    sessionStorage.setItem(FISH_GROUP_EXPANSION_KEY, JSON.stringify([3, 7]))
    const wrapper = mountIndex()
    expect(isOpen(wrapper, 'group-3')).toBe(true)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })

    await toggle(wrapper, 'group-3')
    wrapper.unmount()

    const back = mountIndex()
    expect(isOpen(back, 'group-3')).toBe(false)
    expect(isOpen(back, 'group-7')).toBe(false)
  })
})
