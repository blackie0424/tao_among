import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, enableAutoUnmount } from '@vue/test-utils'
import Fish from '@/Pages/Fish.vue'
import TribalClassificationSummary from '@/Components/TribalClassification/TribalClassificationSummary.vue'
import { nextTick } from 'vue'
import CaptureRecordSection from '@/Components/CaptureRecord/CaptureRecordSection.vue'
import FishGridLayout from '@/Layouts/FishGridLayout.vue'

// jsdom 缺少 matchMedia，補上 stub
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
})

enableAutoUnmount(afterEach)

const mockUsePage = vi.fn(() => ({ props: { auth: { user: null } } }))

// Mock Inertia
vi.mock('@inertiajs/vue3', () => ({
  Head: { template: '<div />' },
  Link: { template: '<a :href="href"><slot /></a>', props: ['href'] },
  usePage: () => mockUsePage(),
  router: { delete: vi.fn() },
}))

// Mock Layout 元件，避免遞迴渲染
vi.mock('@/Layouts/FishAppLayout.vue', () => ({
  default: {
    name: 'FishAppLayout',
    template: '<div><slot /></div>',
    props: [
      'pageTitle',
      'mobileBackUrl',
      'mobileBackText',
      'showBottomNav',
      'stickyMobile',
      'showMobileTitle',
    ],
  },
}))

vi.mock('@/Components/UI/Volume.vue', () => ({
  default: { template: '<div />', props: ['audioUrl'] },
}))

vi.mock('@/Layouts/FishGridLayout.vue', () => ({
  default: {
    template: `
      <div>
        <slot name="middle" />
        <slot name="bottom" />
      </div>
    `,
  },
}))

vi.mock('@/Components/TribalClassification/TribalClassificationSummary.vue', () => ({
  default: {
    template: '<div />',
    props: ['classifications', 'tribes', 'fishId'],
  },
}))

vi.mock('@/Components/FishKnowledge/FishAdvancedKnowledgeSection.vue', () => ({
  default: {
    template: '<div data-testid="fish-advanced-knowledge-section" />',
    props: ['fishNotes', 'isEditor', 'user'],
  },
}))

vi.mock('@/Components/ReferenceKnowledge/ReferenceKnowledgeSection.vue', () => ({
  default: {
    template: '<div data-testid="reference-knowledge-section" />',
    props: ['referenceKnowledge', 'isEditor', 'user'],
  },
}))

vi.mock('@/Components/FishResponses/FishResponses.vue', () => ({
  default: {
    name: 'FishResponses',
    template: '<div data-testid="fish-responses" />',
    props: ['fishId', 'options', 'summary', 'mine', 'responders'],
  },
}))

const makeFish = (overrides = {}) => ({
  id: 1,
  name: '鯛魚',
  image: 'tuna.jpg',
  image_url: 'https://example.com/tuna.jpg',
  ...overrides,
})

const mountFish = (propsData = {}) =>
  mount(Fish, {
    attachTo: document.body,
    props: {
      fish: makeFish(),
      tribalClassifications: [],
      captureRecords: [],
      fishNotes: {},
      referenceKnowledge: [],
      tribes: [],
      ...propsData,
    },
  })

describe('地方知識只出現在地方知識分頁', () => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/fish/1')
    mockUsePage.mockReturnValue({ props: { auth: { user: null } } })
  })

  it('基本 section 在有資料或無資料時都不含地方知識摘要', () => {
    for (const tribalClassifications of [[], [{ tribe: '測試部落', food_category: '測試分類' }]]) {
      const wrapper = mountFish({ tribalClassifications, tribes: ['測試部落'] })
      const basic = wrapper.get('[data-testid="basic-tab"]')
      expect(basic.isVisible()).toBe(true)
      expect(Object.keys(wrapper.getComponent(FishGridLayout).vm.$slots)).toEqual([])
      expect(basic.findComponent(TribalClassificationSummary).exists()).toBe(false)
      expect(basic.text()).not.toContain('尚未紀錄')
      wrapper.unmount()
    }
  })

  it('摘要整頁只有一個、保留傳值與 v-show，且支援直接開啟地方知識分頁', async () => {
    const tribalClassifications = [{ tribe: '測試部落', food_category: '測試分類' }]
    const tribes = ['測試部落']
    const wrapper = mountFish({ tribalClassifications, tribes })
    expect(wrapper.findAllComponents(TribalClassificationSummary)).toHaveLength(1)
    const local = wrapper.get('[data-testid="local-tab"]')
    const summary = local.getComponent(TribalClassificationSummary)
    expect(local.isVisible()).toBe(false)
    expect(summary.props()).toEqual({ classifications: tribalClassifications, tribes, fishId: 1 })
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '地方知識')
      .trigger('click')
    expect(local.isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="basic-tab"]').isVisible()).toBe(false)
    expect(local.getComponent(TribalClassificationSummary).vm).toBe(summary.vm)
    expect(new URLSearchParams(window.location.search).get('tab')).toBe('local')
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '基本')
      .trigger('click')
    expect(local.isVisible()).toBe(false)
    expect(local.getComponent(TribalClassificationSummary).vm).toBe(summary.vm)
    wrapper.unmount()

    window.history.replaceState({}, '', '/fish/1?tab=local')
    const direct = mountFish({ tribes })
    await nextTick()
    expect(direct.get('[data-testid="local-tab"]').isVisible()).toBe(true)
    expect(
      direct.get('[data-testid="basic-tab"]').findComponent(TribalClassificationSummary).exists()
    ).toBe(false)
    expect(direct.findAllComponents(TribalClassificationSummary)).toHaveLength(1)
    expect(direct.getComponent(TribalClassificationSummary).props()).toEqual({
      classifications: [],
      tribes,
      fishId: 1,
    })
    direct.unmount()
    window.history.replaceState({}, '', '/fish/1')
  })
})

// ──────────────────────────────────────────────
// 詳細頁導覽行為
// ──────────────────────────────────────────────
describe('詳細頁導覽行為', () => {
  it('固定返回魚類列表且手機不 sticky、不顯示魚名標題', () => {
    const wrapper = mountFish()
    const layout = wrapper.getComponent({ name: 'FishAppLayout' })
    expect(layout.props()).toMatchObject({
      mobileBackUrl: '/fishs',
      mobileBackText: '魚類列表',
      stickyMobile: false,
      showMobileTitle: false,
    })
  })

  describe('從依總稱分組頁進來（#318）', () => {
    afterEach(() => window.history.replaceState({}, '', '/fish/1'))

    const backProps = (wrapper) => {
      const { mobileBackUrl, mobileBackText } = wrapper
        .getComponent({ name: 'FishAppLayout' })
        .props()
      return { mobileBackUrl, mobileBackText }
    }

    it('網址帶 from=fish-groups 時返回鈕回首頁的依總稱看法，切換分頁後仍是', async () => {
      window.history.replaceState({}, '', '/fish/1?from=fish-groups')
      const wrapper = mountFish()
      expect(backProps(wrapper)).toEqual({
        mobileBackUrl: '/?view=fish_groups',
        mobileBackText: '依總稱分組',
      })

      await wrapper
        .findAll('button')
        .find((button) => button.text() === '地方知識')
        .trigger('click')

      const params = new URLSearchParams(window.location.search)
      expect(params.get('from')).toBe('fish-groups')
      expect(params.get('tab')).toBe('local')
      wrapper.unmount()
      expect(backProps(mountFish())).toEqual({
        mobileBackUrl: '/?view=fish_groups',
        mobileBackText: '依總稱分組',
      })
    })

    it.each([
      ['沒帶 from', '/fish/1'],
      ['from 是其他值', '/fish/1?from=https://evil.example'],
      ['from 大小寫不同', '/fish/1?from=Fish-Groups'],
    ])('%s時維持返回魚類列表', (_name, url) => {
      window.history.replaceState({}, '', url)
      expect(backProps(mountFish())).toEqual({
        mobileBackUrl: '/fishs',
        mobileBackText: '魚類列表',
      })
    })
  })

  it('分頁列在手機固定 top-0、桌機維持 top-20', () => {
    const wrapper = mountFish()
    const tabBar = wrapper.find('.sticky')
    expect(tabBar.classes()).toContain('top-0')
    expect(tabBar.classes()).toContain('lg:top-20')
  })

  it('分頁列固定時底色為紙色，不是灰色', () => {
    const tabBar = mountFish().find('.sticky')
    expect(tabBar.classes()).toContain('bg-paper')
    expect(tabBar.classes()).not.toContain('bg-gray-50')
  })

  it('分頁按鈕使用長者內文字級與次要觸控高度', () => {
    const wrapper = mountFish()
    const tabs = wrapper
      .findAll('button')
      .filter((button) => ['基本', '地方知識', '捕獲紀錄'].includes(button.text()))
    expect(tabs).not.toHaveLength(0)
    expect(tabs.every((tab) => tab.classes().includes('text-elder-body'))).toBe(true)
    expect(tabs.every((tab) => tab.classes().includes('min-h-touch-secondary'))).toBe(true)
  })

  it.each([null, ''])('魚名為空且沒有發音網址時以輔助文字色顯示尚無發音資料：%j', (audioUrl) => {
    mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'editor' } } } })
    const wrapper = mountFish({ fish: makeFish({ name: '', audio_url: audioUrl }) })
    const audioTab = wrapper.findAll('button').find((button) => button.text() === '發音')
    return audioTab.trigger('click').then(() => {
      expect(wrapper.get('p').text()).toBe('尚無發音資料')
      expect(wrapper.get('p').classes()).toContain('text-elder-subtext')
    })
  })

  it('有發音網址時不顯示尚無發音資料', async () => {
    mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'editor' } } } })
    const wrapper = mountFish({ fish: makeFish({ audio_url: '/audio.mp3' }) })
    await wrapper
      .findAll('button')
      .find((button) => button.text() === '發音')
      .trigger('click')
    expect(wrapper.text()).not.toContain('尚無發音資料')
  })
})

// ──────────────────────────────────────────────
// isEditor computed
// ──────────────────────────────────────────────
describe('isEditor', () => {
  it('user 為 null 時，isEditor 應為 false', () => {
    mockUsePage.mockReturnValue({ props: { auth: { user: null } } })
    const wrapper = mountFish()
    expect(wrapper.vm.isEditor).toBe(false)
  })

  it('editor 時應渲染文獻知識區塊', () => {
    mockUsePage.mockReturnValue({ props: { auth: { user: { id: 1, role: 'editor' } } } })
    const wrapper = mountFish()
    expect(wrapper.find('[data-testid="reference-knowledge-section"]').exists()).toBe(true)
  })
})

describe('發音功能依角色顯示', () => {
  it.each([
    ['guest', false],
    ['viewer', false],
    ['editor', true],
    ['admin', true],
  ])('%s 的發音頁籤顯示為 %s', (role, expected) => {
    mockUsePage.mockReturnValue({ props: { auth: { user: { id: 1, role } } } })

    const wrapper = mountFish({ fish: makeFish({ audio_url: 'https://example.com/audio.m4a' }) })

    expect(wrapper.text().includes('發音')).toBe(expected)
  })
})

const expectedActions = [
  ['basic', '基本', [['編輯名稱', '/fish/1/edit'], ['部落名稱', '/fish/1/tribe-names']]],
  ['local', '地方知識', [['編輯地方知識', '/fish/1/tribal-classifications/create']]],
  ['advanced', '進階知識', [['管理進階知識', '/fish/1/knowledge-list']]],
  ['reference', '文獻知識', [['管理文獻知識', '/fish/1/reference-knowledge']]],
  [
    'capture',
    '捕獲紀錄',
    [
      ['新增捕獲紀錄', '/fish/1/capture-records/batch-create'],
      ['管理捕獲紀錄', '/fish/1/capture-records'],
    ],
  ],
  ['audio', '發音', [['管理發音', '/fish/1/audio-list']]],
]
const readActions = (section) =>
  section
    .get('[data-testid="tab-edit-actions"]')
    .findAll('a')
    .map((a) => [a.text(), a.attributes('href')])

describe.each(['editor', 'admin'])('%s 分頁編輯入口', (role) => {
  beforeEach(() => {
    window.history.replaceState({}, '', '/fish/1')
    mockUsePage.mockReturnValue({ props: { auth: { user: { role } } } })
  })
  it.each(expectedActions)(
    '%s 入口在 section 頂部且文字與目的地正確',
    async (_key, label, expected) => {
      const wrapper = mountFish({ captureRecords: [{ id: 23, image_url: '/test.jpg' }] })
      await wrapper
        .findAll('button')
        .find((b) => b.text() === label)
        .trigger('click')
      const section = wrapper
        .findAll('section')
        .find((s) => s.isVisible() && s.find('[data-testid="tab-edit-actions"]').exists())
      expect(section).toBeTruthy()
      const actionContainer =
        _key === 'basic' ? section.get('[data-testid="basic-management-actions"]') : section
      expect(section.element.firstElementChild.dataset.testid).toBe(
        _key === 'basic' ? 'basic-management-actions' : 'tab-edit-actions'
      )
      expect(readActions(actionContainer)).toEqual(expected)
      if (_key === 'capture')
        expect(section.get('a[href="/fish/1/capture-records/23/edit"]').text()).toBe('編輯')
    }
  )
})

describe('分頁入口權限與空狀態', () => {
  it.each([null, { role: 'guest' }, { role: 'viewer' }])(
    '%j 的入口與紀錄卡編輯在 DOM 中不存在',
    async (user) => {
      window.history.replaceState({}, '', '/fish/1')
      mockUsePage.mockReturnValue({ props: { auth: { user } } })
      const wrapper = mountFish({ captureRecords: [{ id: 23, image_url: '/test.jpg' }] })
      expect(wrapper.find('[data-testid="tab-edit-actions"]').exists()).toBe(false)
      expect(wrapper.findAll('a')).toHaveLength(0)
      expect(wrapper.findAll('button').map((b) => b.text())).toEqual([
        '基本',
        '地方知識',
        '捕獲紀錄',
      ])
      expect(wrapper.getComponent(CaptureRecordSection).props()).toMatchObject({
        fishId: 1,
        canEdit: false,
      })
      await wrapper
        .findAll('button')
        .find((b) => b.text() === '捕獲紀錄')
        .trigger('click')
      expect(wrapper.text()).not.toContain('編輯')
    }
  )
  it('editor 空資料時五個分頁仍有入口，直接連入捕獲分頁也可用', async () => {
    window.history.replaceState({}, '', '/fish/1?tab=capture')
    mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'editor' } } } })
    const wrapper = mountFish()
    await nextTick()
    expect(wrapper.get('a[href="/fish/1/capture-records/batch-create"]').isVisible()).toBe(true)
    for (const [_key, label, expected] of expectedActions.slice(1)) {
      await wrapper
        .findAll('button')
        .find((b) => b.text() === label)
        .trigger('click')
      const section = wrapper
        .findAll('section')
        .find((s) => s.isVisible() && s.find('[data-testid="tab-edit-actions"]').exists())
      expect(readActions(section)).toEqual(expected)
    }
    expect(wrapper.getComponent(CaptureRecordSection).props()).toMatchObject({
      fishId: 1,
      canEdit: true,
    })
  })
  it('魚頁沒有集中式編輯入口', () => {
    mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'editor' } } } })
    const wrapper = mountFish()
    expect(wrapper.text()).not.toContain('編輯這筆資料')
    expect(wrapper.findAll('[data-testid="tab-edit-actions"]')).toHaveLength(6)
    expect(wrapper.find('aside').exists()).toBe(false)
  })
})

it('編輯入口為主色底線連結，高度至少 56px', () => {
  mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'editor' } } } })
  const wrapper = mountFish()
  const links = wrapper.findAll('[data-testid="tab-edit-actions"] a')
  expect(links.length).toBeGreaterThan(0)
  for (const link of links) {
    expect(link.classes()).toEqual(
      expect.arrayContaining(['text-brand', 'underline', 'min-h-touch-primary', 'text-elder-body'])
    )
    expect(link.classes().join(' ')).not.toMatch(/blue|bg-white|border-/)
  }
})

it('合併與刪除維持紅色，字級 18px、至少 48px 高、圓角與其他按鈕一致', () => {
  mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'editor' } } } })
  const danger = mountFish().get('[aria-label="魚類刪除與合併"]')
  const merge = danger.get('a')
  const del = danger.get('button')
  expect(merge.classes()).toContain('text-red-700')
  expect(del.classes()).toContain('bg-red-600')
  for (const el of [merge, del]) {
    expect(el.classes()).toEqual(
      expect.arrayContaining(['text-elder-body', 'min-h-touch-secondary', 'rounded-lg'])
    )
  }
})

it('基本 tab 頂部將合併與刪除排在編輯名稱後方並保留間隔', async () => {
  mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'editor' } } } })
  const wrapper = mountFish()
  const basic = wrapper.get('[data-testid="basic-tab"]')
  const actions = basic.get('[data-testid="basic-management-actions"]')
  const danger = actions.get('[aria-label="魚類刪除與合併"]')
  expect(danger.get('a[href="/fish/1/merge"]').text()).toBe('合併魚類')
  expect(danger.get('a').classes()).toContain('text-red-700')
  expect(danger.get('button').classes()).toContain('bg-red-600')
  expect(actions.get('[data-testid="tab-edit-actions"]').text()).toBe('編輯名稱部落名稱')
  expect(actions.element.firstElementChild.dataset.testid).toBe('tab-edit-actions')
  expect(actions.element.children[1].getAttribute('aria-label')).toBe('魚類刪除與合併')
  expect(basic.element.children[0].dataset.testid).toBe('basic-management-actions')
  expect(actions.classes()).toContain('gap-6')
  expect(basic.text()).not.toContain('管理照片')
})

it.each(['audio', 'advanced', 'reference'])(
  'viewer 指定不可見 %s tab 時回基本 tab',
  async (tab) => {
    window.history.replaceState({}, '', '/fish/1?tab=' + tab)
    mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'viewer' } } } })
    const wrapper = mountFish()
    await nextTick()
    expect(wrapper.get('[data-testid="basic-tab"]').isVisible()).toBe(true)
    expect(wrapper.find('[aria-label="魚類刪除與合併"]').exists()).toBe(false)
  }
)
it('刪魚確認保留不可復原文字，取消不送出、確認才送出', async () => {
  const { router } = await import('@inertiajs/vue3')
  router.delete.mockClear()
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
  mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'editor' } } } })
  const wrapper = mountFish()
  const button = wrapper.get('[aria-label="魚類刪除與合併"] button')
  await button.trigger('click')
  expect(confirm).toHaveBeenCalledWith('確定要刪除這隻魚類資料嗎？此動作無法復原。')
  expect(router.delete).not.toHaveBeenCalled()
  await button.trigger('click')
  expect(router.delete).toHaveBeenCalledWith('/fish/1')
  confirm.mockRestore()
})

describe('分頁選中標示與內容一致（#132 AC 1）', () => {
  const selectedLabels = (wrapper) =>
    wrapper
      .get('[data-testid="fish-tab-bar"]')
      .findAll('button')
      .filter((b) => b.classes().includes('border-brand'))
      .map((b) => b.text())

  it.each(['audio', 'advanced', 'reference', 'nonexistent'])(
    'viewer 指定不可見或無效分頁 %s：只有「基本」被選中且基本內容可見',
    async (tab) => {
      window.history.replaceState({}, '', '/fish/1?tab=' + tab)
      mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'viewer' } } } })
      const wrapper = mountFish()
      await nextTick()

      expect(selectedLabels(wrapper)).toEqual(['基本'])
      expect(wrapper.get('[data-testid="basic-tab"]').isVisible()).toBe(true)
      expect(wrapper.get('[data-testid="local-tab"]').isVisible()).toBe(false)
    }
  )

  it('點擊分頁後，選中標示與可見內容一起切換', async () => {
    window.history.replaceState({}, '', '/fish/1')
    mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'viewer' } } } })
    const wrapper = mountFish()
    const local = wrapper
      .get('[data-testid="fish-tab-bar"]')
      .findAll('button')
      .find((b) => b.text() === '地方知識')

    await local.trigger('click')

    expect(selectedLabels(wrapper)).toEqual(['地方知識'])
    expect(wrapper.get('[data-testid="local-tab"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="basic-tab"]').isVisible()).toBe(false)
  })
})

describe('大家怎麼說卡片放在基本頁（#146）', () => {
  const responses = {
    form: {
      tribes: ['yayo'],
      food_categories: ['oyod'],
      name_options: ['鯛魚'],
      name_max_length: 60,
    },
    summary: [
      { tribe: 'yayo', has_responses: true, names: [], has_variants: false, categories: [] },
    ],
    mine: [{ tribe: 'yayo', name: '鯛魚', food_category: null }],
    responders: 2,
  }

  beforeEach(() => {
    window.history.replaceState({}, '', '/fish/1')
    mockUsePage.mockReturnValue({ props: { auth: { user: { role: 'viewer' } } } })
  })

  it('後端有提供資料時，卡片在基本頁的 bottom 區塊，並傳入魚與回答資料', () => {
    const wrapper = mountFish({ responses })
    const card = wrapper.get('[data-testid="basic-tab"]').findComponent({ name: 'FishResponses' })
    expect(card.exists()).toBe(true)
    expect(card.props()).toMatchObject({
      fishId: 1,
      options: responses.form,
      summary: responses.summary,
      mine: responses.mine,
      responders: 2,
    })
    expect(wrapper.findAllComponents({ name: 'FishResponses' })).toHaveLength(1)
  })

  it('不另外新增分頁按鈕', () => {
    const wrapper = mountFish({ responses })
    expect(wrapper.findAll('button').map((b) => b.text())).not.toContain('大家怎麼說')
  })

  it('後端沒有提供資料（訪客）時不出現卡片', () => {
    const wrapper = mountFish()
    expect(wrapper.findComponent({ name: 'FishResponses' }).exists()).toBe(false)
  })
})

describe('同組的魚分頁（#319）', () => {
  const fishGroup = {
    id: 7,
    name: '飛魚類',
    fish: [
      {
        id: 2,
        name: '甲',
        image_url: null,
        display_image_position: null,
        display_image_scale: null,
      },
    ],
  }
  const tabLabels = (wrapper) =>
    wrapper.findAll('[data-testid="fish-tab-bar"] button').map((b) => b.text())
  const asRole = (role) => mockUsePage.mockReturnValue({ props: { auth: { user: { role } } } })

  beforeEach(() => {
    window.history.replaceState({}, '', '/fish/1')
    asRole('viewer')
  })
  afterEach(() => window.history.replaceState({}, '', '/fish/1'))

  it('已分組：「同組的魚」排在「捕獲紀錄」後面', () => {
    expect(tabLabels(mountFish({ fishGroup }))).toEqual([
      '基本',
      '地方知識',
      '捕獲紀錄',
      '同組的魚',
    ])
  })

  it('已分組的田調人員：七個分頁，同組的魚在捕獲紀錄後面、發音前面', () => {
    asRole('editor')
    expect(tabLabels(mountFish({ fishGroup }))).toEqual([
      '基本',
      '地方知識',
      '進階知識',
      '文獻知識',
      '捕獲紀錄',
      '同組的魚',
      '發音',
    ])
  })

  it('未分組：沒有「同組的魚」分頁與內容', () => {
    const wrapper = mountFish({ fishGroup: null })

    expect(tabLabels(wrapper)).not.toContain('同組的魚')
    expect(wrapper.find('[data-testid="group-tab"]').exists()).toBe(false)
  })

  it('未分組但網址帶 ?tab=group：留在基本分頁', async () => {
    window.history.replaceState({}, '', '/fish/1?tab=group')
    const wrapper = mountFish({ fishGroup: null })
    await nextTick()

    expect(wrapper.get('[data-testid="basic-tab"]').isVisible()).toBe(true)
  })

  it('已分組且網址帶 ?tab=group：直接打開同組的魚分頁', async () => {
    window.history.replaceState({}, '', '/fish/1?tab=group')
    const wrapper = mountFish({ fishGroup })
    await nextTick()

    expect(wrapper.get('[data-testid="group-tab"]').isVisible()).toBe(true)
    expect(wrapper.get('[data-testid="basic-tab"]').isVisible()).toBe(false)
    expect(wrapper.get('[data-testid="group-tab"]').text()).toContain('總稱：飛魚類')
  })

  it('點分頁切換並把 tab=group 寫進網址', async () => {
    const wrapper = mountFish({ fishGroup })
    await wrapper
      .findAll('button')
      .find((b) => b.text() === '同組的魚')
      .trigger('click')

    expect(wrapper.get('[data-testid="group-tab"]').isVisible()).toBe(true)
    expect(new URLSearchParams(window.location.search).get('tab')).toBe('group')
  })

  it.each([
    ['viewer', false],
    ['editor', true],
    ['admin', true],
  ])('%s：「管理分組」顯示為 %s', (role, shown) => {
    asRole(role)
    const group = mountFish({ fishGroup }).get('[data-testid="group-tab"]')

    expect(group.text().includes('管理分組')).toBe(shown)
    if (shown) {
      expect(group.get('[data-testid="tab-edit-actions"] a').attributes('href')).toBe(
        '/admin/fish-groups/7/edit'
      )
    }
  })
})
