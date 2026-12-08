import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// #232：Inertia 的 partial reload、送出換成假的，由測試決定何時回來
const inertia = vi.hoisted(() => ({
  reload: vi.fn(),
  post: vi.fn(),
  delete: vi.fn(),
  visit: vi.fn(),
  formPosts: [],
  handlers: [],
}))
vi.mock('@inertiajs/vue3', async () => {
  const { reactive } = await import('vue')
  return {
    router: {
      reload: inertia.reload,
      post: inertia.post,
      delete: inertia.delete,
      visit: inertia.visit,
      // 限流倒數（useRateLimitCountdown）聽 invalid 事件：記下來，由測試觸發
      on: (name, handler) => {
        inertia.handlers.push({ name, handler })
        return () => {}
      },
    },
    useForm: (init) => {
      const form = reactive({ ...init, errors: {}, processing: false })
      form.clearErrors = () => {
        form.errors = {}
      }
      // 送出後 processing 為 true，直到測試呼叫 onSuccess（同 Inertia 的 useForm）
      form.post = (url, options) => {
        form.processing = true
        const settle = {
          ...options,
          onSuccess: () => ((form.processing = false), options.onSuccess?.()),
        }
        inertia.formPosts.push({ url, question: form.question, value: form.value, options: settle })
      }
      return form
    },
    Head: { render: () => null },
    Link: {
      props: ['href'],
      template: '<a :href="href"><slot /></a>',
    },
  }
})

// 3D 繪圖模組換成假的：測試環境（jsdom）畫不出 3D，畫面由實機驗證
const scene = vi.hoisted(() => ({
  createIslandScene: vi.fn(),
  dispose: vi.fn(),
  cast: vi.fn(),
  hook: vi.fn(),
  endCast: vi.fn(),
  showUncleLine: vi.fn(),
  grabCrab: vi.fn(),
}))
vi.mock('@/island3d/scene', () => ({ createIslandScene: scene.createIslandScene }))

import Home from '@/Pages/Island/Home.vue'
import IslandLayout from '@/Layouts/IslandLayout.vue'

const SPOT_NAMES = [
  ['main-house', 'vahay', 'kaminan'],
  ['backrest-stone', 'pananadengan', 'akay'],
  ['drying-yard', 'zazawan', 'maran'],
  ['pavilion', 'tagakal', 'kaka'],
]
/** 一個部落的 12 個地點（3 戶 × 4） */
const tribeSpots = () =>
  [1, 2, 3].flatMap((household) =>
    SPOT_NAMES.map(([code, name, npc]) => ({ household, code, name, npc, greeting: `${npc} kong` }))
  )

// #216：手建的魚與每個部落 12 個地點列的魚（第 hex 戶 × 4 ＋ 第 slot 件）
// #297 白天、晚上都釣得到，沒有部落有田調資料：照舊從全部的魚平均抽
const ISLAND_FISH = [
  {
    id: 1,
    name: '魚K',
    image_url: '/k.jpg',
    day: true,
    night: true,
    field_tribes: [],
    results: { food_category: {}, processing_method: {} },
  },
  {
    id: 2,
    name: '魚A',
    image_url: '/a.jpg',
    day: true,
    night: true,
    field_tribes: [],
    results: { food_category: { iratay: [{ value: 'oyod', count: 2 }] }, processing_method: {} },
  },
  {
    id: 14,
    name: null,
    image_url: '/b.jpg',
    day: true,
    night: true,
    field_tribes: [],
    results: { food_category: {}, processing_method: {} },
  },
]
const SPEECH_A_IRATAY = '這是 魚A。我們 iratay 的記錄，它是 oyod；怎麼處理我也不清楚。'
// #285：家人說的話與右欄的值由後端 family 給（依部落、魚編號）；沒列的魚＝都沒有（請回家問老人家）
const NOBODY_LINE = '這是 魚A。這條魚我不太清楚，你回家問問老人家，再回來告訴我。'
const row = (question, values, source = 'field') => ({ question, values, source })
const NONE_ROWS = [row('food_category', [], 'none'), row('processing_method', [], 'none')]
const YAYO_SPEECH = '這是 魚A。我們 yayo 的記錄，它是 oyod；處理方式的記錄是 剝皮。'
const familyResponses = {
  'iratay/2': {
    line: SPEECH_A_IRATAY,
    rows: [row('food_category', ['oyod']), row('processing_method', [], 'none')],
  },
  'yayo/1': {
    line: '魚K 在 yayo 的話',
    rows: [row('food_category', ['oyod']), row('processing_method', [], 'none')],
  },
  'yayo/2': {
    line: YAYO_SPEECH,
    rows: [row('food_category', ['oyod']), row('processing_method', ['剝皮'])],
  },
}
/** 問家人的假後端：依網址的部落與魚編號給 familyResponses，沒有的就是都沒有 */
const familyGet = vi.fn((url) => {
  const [, tribe, id] = url.match(/tribes\/(\w+)\/fish\/(\d+)\/family/)
  return Promise.resolve({
    data: familyResponses[`${tribe}/${id}`] ?? { line: NOBODY_LINE, rows: NONE_ROWS },
  })
})
// has_detail：這個部落有沒有說法（給「誰說的？」）；家人說的話不在頁面資料裡
const FISH_SPEECH = {
  iratay: { 1: { has_detail: false }, 2: { has_detail: true }, 14: { has_detail: false } },
  ivalino: { 1: { has_detail: false }, 2: { has_detail: false }, 14: { has_detail: false } },
}
/** 圖鑑裡有魚A（編號 2）、沒有名字的魚（編號 14） */
// #284 問家人要自己部落三題都有答才直接回答：這兩條都寫好了
const WRITTEN_MY = { name: 'oyod', food_category: 'oyod', processing_method: '剝皮' }
const COLLECTION_A_B = [
  { fish_id: 2, number: 1, my: WRITTEN_MY },
  { fish_id: 14, number: 2, my: WRITTEN_MY },
]
const COLLECTION_A_B_UNWRITTEN = [
  { fish_id: 2, number: 1, my: {} },
  { fish_id: 14, number: 2, my: {} },
]

// 每個測試結束時拆掉頁面，免得前一個頁面的鍵盤監聽留在 window 上
const mounted = []

const mountPage = async (overrides = {}) => {
  const wrapper = mount(Home, {
    attachTo: document.body,
    props: {
      character: { name: '阿海', tribe: 'yayo' },
      tribes: ['ivalino', 'iranmeilek', 'imowrod', 'iratay', 'yayo', 'iraraley'],
      current_tribe: 'iratay',
      spots: {
        iratay: tribeSpots(),
        ivalino: tribeSpots(),
      },
      island_fish: ISLAND_FISH,
      result_options: {
        food_category: ['oyod', 'rahet', 'kakanen no rarakeh'],
        processing_method: ['去魚鱗', '不去魚鱗', '剝皮', '不食用', '我不知道'],
      },
      unknown_processing_method: '我不知道',
      character_id: 7,
      fish_speech: {},
      collection: [],
      net: [],
      record_questions: null,
      name_max_length: 50,
      ...overrides,
    },
  })
  mounted.push(wrapper)
  await flushPromises()
  return wrapper
}

const mountBasePage = mountPage

/** 魚島寫入被限流（429）：觸發 Inertia 的 invalid 事件 */
const limitedBy = (seconds) =>
  inertia.handlers
    .filter((h) => h.name === 'invalid')
    .forEach((h) =>
      h.handler({
        detail: { response: { status: 429, headers: { 'retry-after': String(seconds) } } },
        preventDefault: vi.fn(),
      })
    )

// #238 左上的所在部落：第一行族語、第二行中文（沒有中文對照時只有族語一行）
const tribeShown = (wrapper) => {
  const chinese = wrapper.find('[data-testid="world-tribe-chinese"]')
  const name = wrapper.get('[data-testid="world-tribe"]').text()
  return chinese.exists() ? `${name}（${chinese.text()}）` : name
}
/** #238 打開圖鑑，回傳標題第二行（自己的部落・已收集・完成） */
const collectionSummary = async (wrapper) => {
  await wrapper.get('[data-testid="open-collection"]').trigger('click')
  return wrapper.get('[data-testid="collection-summary"]').text()
}
/** #254 打開圖鑑，點照片格子的第 index 張（從 0 算）看那條魚的細節 */
const openCollectionFish = async (wrapper, index) => {
  await wrapper.get('[data-testid="open-collection"]').trigger('click')
  await wrapper.findAll('[data-testid="collection-item"]')[index].trigger('click')
}
/** #254 從圖鑑打開第 index 張那條魚的記錄視窗（細節裡的「寫我的說法」「改我的說法」） */
const editFromCollection = async (wrapper, index) => {
  await openCollectionFish(wrapper, index)
  await wrapper.get('[data-testid="collection-edit"]').trigger('click')
}
/** #254 按鈕讀出來的名稱：有 aria-label 用它，否則是不含 aria-hidden 圖示的文字 */
const accessibleName = (button) => {
  const label = button.attributes('aria-label')
  if (label) return label
  const copy = button.element.cloneNode(true)
  copy.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove())
  return copy.textContent.trim()
}

const sceneOptions = () => scene.createIslandScene.mock.calls[0][1]

/** 假的寫入點：每次呼叫回傳一個由測試決定何時成功或失敗的請求 */
const stubLocationRequests = () => {
  const requests = []
  const post = vi.fn(
    () =>
      new Promise((resolve, reject) => {
        requests.push({ resolve: () => resolve({ status: 204 }), reject })
      })
  )
  vi.stubGlobal('axios', { post, get: familyGet })
  return { post, requests }
}

/** #238 規格修訂 1：角色在港灣的釣點格裡（「放回海裡」只在這裡出現）；先記成叔叔已教過，不自動打開叔叔的教學 */
const atFishingSpot = async () => {
  window.localStorage.setItem('island.uncleTaught.7', '1')
  scene.createIslandScene.mock.calls[0][1].onFishingSpotChange(0)
  await flushPromises()
}

/** 角色走進某個部落的格子（3D 畫面回報） */
const walkInto = async (tribe) => {
  sceneOptions().onTribeChange(tribe)
  await flushPromises()
}

/** #278 照片整張放進外框：不裁切（object-contain）、不是 object-cover；框是 4:3、底色淡藍 */
const expectContained = (img) => {
  expect(img.classes()).toContain('object-contain')
  expect(img.classes()).not.toContain('object-cover')
  expect(img.classes()).toContain('aspect-[4/3]')
  expect(img.classes()).toContain('bg-island-line')
}

describe('Island/Home 地圖頁', () => {
  beforeEach(() => {
    // 對話框的字一個一個跑（#216 規格修訂 3）用 setInterval；換成假的，由測試決定何時跑完
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    scene.createIslandScene.mockReset().mockReturnValue({
      dispose: scene.dispose,
      cast: scene.cast,
      hook: scene.hook,
      endCast: scene.endCast,
      showUncleLine: scene.showUncleLine,
      grabCrab: scene.grabCrab,
    })
    scene.dispose.mockReset()
    scene.cast.mockReset()
    scene.hook.mockReset().mockReturnValue(true)
    scene.endCast.mockReset()
    scene.showUncleLine.mockReset()
    scene.grabCrab.mockReset().mockReturnValue(true)
    inertia.reload.mockReset()
    inertia.post.mockReset()
    inertia.visit.mockReset()
    inertia.delete.mockReset()
    inertia.formPosts.length = 0
    inertia.handlers.length = 0
    window.localStorage.clear()
    window.history.replaceState({}, '', '/island')
    familyGet.mockClear()
    vi.stubGlobal('axios', { post: vi.fn(), get: familyGet })
  })

  afterEach(() => {
    vi.useRealTimers()
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    vi.unstubAllGlobals()
  })

  it('#238 左上是目前所在部落、圖鑑標題第二行是角色自己的部落，兩者分開', async () => {
    const wrapper = await mountPage()

    expect(tribeShown(wrapper)).toBe('iratay（漁人）')
    expect(await collectionSummary(wrapper)).toContain('yayo（椰油）')
  })

  it('3D 格子上標示的是目前所在部落，不是角色自己的部落', async () => {
    const wrapper = await mountPage()

    expect(wrapper.get('[data-testid="world-tribe"]').text()).toBe('iratay')
  })

  it('3D 畫在頁面的畫布區塊裡，畫得出來時不顯示「無法顯示」', async () => {
    const wrapper = await mountPage()

    expect(scene.createIslandScene).toHaveBeenCalledTimes(1)
    expect(scene.createIslandScene.mock.calls[0][0]).toBe(
      wrapper.get('[data-testid="world-stage"]').element
    )
    expect(wrapper.find('[data-testid="world-unsupported"]').exists()).toBe(false)
  })

  it('瀏覽器無法建立 3D 畫面時，顯示「這台裝置無法顯示魚島」', async () => {
    scene.createIslandScene.mockImplementation(() => {
      throw new Error('Error creating WebGL context.')
    })

    const wrapper = await mountPage()

    expect(wrapper.get('[data-testid="world-unsupported"]').text()).toBe('這台裝置無法顯示魚島')
  })

  it('系統設定「減少動態效果」會傳給 3D 畫面', async () => {
    vi.stubGlobal('matchMedia', (query) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
    }))

    await mountPage()

    expect(sceneOptions().reducedMotion).toBe(true)
  })

  it('網址帶 ?debug=1 時，角落顯示目前畫質級別與每秒張數', async () => {
    window.history.replaceState({}, '', '/island?debug=1')
    const wrapper = await mountPage()

    sceneOptions().onStats({ level: 'medium', framesPerSecond: 42 })
    await flushPromises()

    expect(wrapper.get('[data-testid="world-debug"]').text()).toBe('畫質：中　每秒 42 張')
  })

  it('網址沒有 ?debug=1 時，不顯示畫質與每秒張數', async () => {
    const wrapper = await mountPage()

    sceneOptions().onStats({ level: 'low', framesPerSecond: 12 })
    await flushPromises()

    expect(wrapper.find('[data-testid="world-debug"]').exists()).toBe(false)
  })

  it('離開頁面時停掉 3D 畫面', async () => {
    const wrapper = await mountPage()

    wrapper.unmount()

    expect(scene.dispose).toHaveBeenCalledTimes(1)
  })

  it('不再有平面地圖的「看這裡的魚」入口', async () => {
    const wrapper = await mountPage()

    expect(wrapper.findAll('a').some((a) => a.text() === '看這裡的魚')).toBe(false)
    expect(wrapper.text()).not.toContain('點部落，角色就會走過去')
  })

  it('#207 #223 地圖與地形資料的完整來源（授權要求）：#238 起收進「？」的說明視窗', async () => {
    const wrapper = await mountPage()
    expect(wrapper.find('[data-testid="map-credit"]').exists()).toBe(false)

    await wrapper.get('[data-testid="open-help"]').trigger('click')

    expect(wrapper.find('[data-testid="map-credit"]').text()).toBe(
      '地圖資料 © OpenStreetMap contributors；地形資料：U.S. Geological Survey（SRTM、GMTED2010）、NOAA（ETOPO1）'
    )
  })

  it('#200 角色的起點是目前所在部落', async () => {
    await mountPage()

    expect(sceneOptions().startTribe).toBe('iratay')
  })

  it('#200 走進另一個部落：左上角標示立刻換成那個部落，圖鑑標題的自己部落不變', async () => {
    stubLocationRequests()
    const wrapper = await mountPage()

    await walkInto('ivalino')

    expect(wrapper.get('[data-testid="world-tribe"]').text()).toBe('ivalino')
    expect(tribeShown(wrapper)).toBe('ivalino（野銀）')
    expect(await collectionSummary(wrapper)).toContain('yayo（椰油）')
  })

  it('#200 走進另一個部落：把那個部落記到伺服器，不換頁', async () => {
    const { post } = stubLocationRequests()
    await mountPage()

    await walkInto('ivalino')

    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/island/location', { tribe: 'ivalino' })
    expect(scene.createIslandScene).toHaveBeenCalledTimes(1)
  })

  it('#200 記到伺服器失敗：標示照常換、不顯示錯誤', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { requests } = stubLocationRequests()
    const wrapper = await mountPage()

    await walkInto('ivalino')
    requests[0].reject(new Error('Network Error'))
    await flushPromises()

    expect(tribeShown(wrapper)).toBe('ivalino（野銀）')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('#200 前一筆還沒回來時又走進兩個部落：只留最新的，前一筆回來後才送，中間那個不送', async () => {
    const { post, requests } = stubLocationRequests()
    const wrapper = await mountPage()

    await walkInto('ivalino')
    await walkInto('iranmeilek')
    await walkInto('iraraley')

    expect(post).toHaveBeenCalledTimes(1)
    expect(tribeShown(wrapper)).toBe('iraraley（朗島）')

    requests[0].resolve()
    await flushPromises()

    expect(post.mock.calls.map(([, body]) => body.tribe)).toEqual(['ivalino', 'iraraley'])
  })

  it('#200 前一筆失敗：不重送那一筆，排隊中的最新部落照樣送', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { post, requests } = stubLocationRequests()
    await mountPage()

    await walkInto('ivalino')
    await walkInto('iraraley')
    requests[0].reject(new Error('Network Error'))
    await flushPromises()

    expect(post.mock.calls.map(([, body]) => body.tribe)).toEqual(['ivalino', 'iraraley'])
  })

  it('#200 前一筆失敗、沒有排隊中的部落：不自動重送，等下一次走進別的部落再記', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { post, requests } = stubLocationRequests()
    await mountPage()

    await walkInto('ivalino')
    requests[0].reject(new Error('Network Error'))
    await flushPromises()
    expect(post).toHaveBeenCalledTimes(1)

    await walkInto('iranmeilek')

    expect(post.mock.calls.map(([, body]) => body.tribe)).toEqual(['ivalino', 'iranmeilek'])
  })

  it('#200 一筆一筆送：每一筆回來後再走進別的部落，照順序各送一次', async () => {
    const { post, requests } = stubLocationRequests()
    await mountPage()

    await walkInto('ivalino')
    requests[0].resolve()
    await flushPromises()
    await walkInto('imowrod')
    requests[1].resolve()
    await flushPromises()

    expect(post.mock.calls.map(([, body]) => body.tribe)).toEqual(['ivalino', 'imowrod'])
  })

  it('#200 瀏覽器無法建立 3D 畫面時不呼叫寫入點', async () => {
    const { post } = stubLocationRequests()
    scene.createIslandScene.mockImplementation(() => {
      throw new Error('Error creating WebGL context.')
    })

    await mountPage()

    expect(post).not.toHaveBeenCalled()
  })

  it('#200 操作說明提到走路、轉鏡頭與拉遠拉近：#238 起收進「？」的說明視窗', async () => {
    const wrapper = await mountPage()
    expect(wrapper.text()).not.toContain('用方向鍵走路')

    await wrapper.get('[data-testid="open-help"]').trigger('click')

    expect(wrapper.text()).toContain('用方向鍵走路，或點地面走過去')
    expect(wrapper.text()).toContain('拖曳畫面轉鏡頭')
    expect(wrapper.text()).toContain('滾輪或雙指拉遠拉近')
  })

  /** 角色走進或離開某一件的範圍（3D 畫面回報）；slot 0～3 依序是 vahay、pananadengan、zazawan、tagakal */
  const reachSpot = async (spot) => {
    sceneOptions().onSpotChange(spot)
    await flushPromises()
  }
  /** 對話框裡正在跑的字全部跑完（#216 規格修訂 3） */
  const finishTyping = async () => {
    vi.advanceTimersByTime(60_000)
    await flushPromises()
  }
  /** 只按一次空白鍵（不等字跑完）；回傳事件，看有沒有擋掉瀏覽器原本的行為（捲動網頁） */
  const pressSpaceOnce = async (target = window) => {
    const event = new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true })
    target.dispatchEvent(event)
    await flushPromises()
    return event
  }
  /** 等這一句的字跑完再按空白鍵（預設送到 window），按完也等新的一句跑完 */
  const pressSpace = async (target = window) => {
    await finishTyping()
    const event = await pressSpaceOnce(target)
    await finishTyping()
    return event
  }
  /** 點了目前範圍那一件的家人（3D 畫面回報） */
  const tapMember = async () => {
    sceneOptions().onMemberTap()
    await flushPromises()
  }
  const prompt = (wrapper) => wrapper.find('[data-testid="spot-prompt"]')
  /**
   * 甩竿後釣起一條魚（#233）：#241 起是 3D 畫面回報浮標沉下 → 按「拉竿」→ 拉線釣到。
   * 拉線本身的操作在「#241 拉竿與拉線」測，這裡直接讓拉線面板回報釣到；
   * 不在拉竿的狀態（被取消、離開水邊）時沒有「拉竿」，就不會釣到
   */
  const castDone = async () => {
    sceneOptions().onCastBite()
    await flushPromises()
    document.querySelector('[data-testid="hook-button"]')?.click()
    await flushPromises()
    const reel = mounted.at(-1).findComponent({ name: 'IslandReelPanel' })
    if (reel.exists()) reel.vm.$emit('end', 'caught')
    await flushPromises()
    await finishTyping()
  }
  /** #241 先抓一隻寄居蟹當餌：3D 畫面回報走到寄居蟹旁邊、按空白鍵抓、走開（對話框要關著） */
  const holdBait = async () => {
    sceneOptions().onCrabChange(true)
    await flushPromises()
    await pressSpace()
    sceneOptions().onCrabChange(false)
    await flushPromises()
  }
  /** 在水邊先抓寄居蟹當餌（#241），按空白鍵甩竿，甩完找到魚（#233） */
  const castAndCatch = async () => {
    await holdBait()
    await pressSpace()
    await castDone()
  }
  const dialog = (wrapper) => wrapper.find('[data-testid="spot-dialog"]')
  /** 等這一句的字跑完再點對話框空白的地方，點完也等新的一句跑完 */
  const clickDialog = async (wrapper) => {
    await finishTyping()
    await dialog(wrapper).trigger('click')
    await finishTyping()
  }
  const mockTouch = (coarse) =>
    vi.stubGlobal('matchMedia', (query) => ({ matches: coarse && query === '(pointer: coarse)' }))

  describe('#201 走近的提示與問好', () => {
    it('後端給的地點清單傳給 3D 畫面（四件上方的招牌用後端的名稱）', async () => {
      const wrapper = await mountPage()

      expect(sceneOptions().spots).toEqual(wrapper.props('spots'))
    })

    it('左上角的所在部落：第一行族語、第二行中文（#238 AC 2）', async () => {
      const wrapper = await mountPage()

      expect(wrapper.get('[data-testid="world-tribe"]').text()).toBe('iratay')
      expect(wrapper.get('[data-testid="world-tribe-chinese"]').text()).toBe('漁人')
    })

    it('走進第 2 戶 pananadengan 的範圍：下緣只顯示稱呼「akay」與「按空白鍵」，不顯示地點名稱與筆數（規格修訂 2）', async () => {
      const wrapper = await mountPage()

      await reachSpot({ tribe: 'iratay', hex: 1, slot: 1 })

      expect(prompt(wrapper).text()).toContain('akay')
      expect(prompt(wrapper).text()).toContain('按空白鍵')
      expect(prompt(wrapper).text()).not.toContain('pananadengan')
      expect(prompt(wrapper).text()).not.toContain('有結果')
      expect(prompt(wrapper).text()).not.toContain('Enter')
    })

    it('觸控裝置寫「點一下對方」', async () => {
      mockTouch(true)
      const wrapper = await mountPage()

      await reachSpot({ tribe: 'iratay', hex: 1, slot: 1 })

      expect(prompt(wrapper).text()).toContain('點一下對方')
      expect(prompt(wrapper).text()).not.toContain('按空白鍵')
    })

    it('離開範圍：提示消失', async () => {
      const wrapper = await mountPage()
      await reachSpot({ tribe: 'iratay', hex: 1, slot: 1 })

      await reachSpot(null)

      expect(prompt(wrapper).exists()).toBe(false)
    })

    it('按空白鍵：對話框出現，左上角是玩家的角色名，內容是「akay kong」，網頁不捲動；一句一句按到最後再按就關掉（#216 規格修訂 1）', async () => {
      const wrapper = await mountPage()
      await reachSpot({ tribe: 'iratay', hex: 1, slot: 1 })

      const event = await pressSpace()
      expect(event.defaultPrevented).toBe(true)
      expect(dialog(wrapper).get('[data-testid="spot-dialog-speaker"]').text()).toBe('阿海')
      expect(dialog(wrapper).text()).toContain('akay kong')
      expect(prompt(wrapper).exists()).toBe(false)

      // 沒有魚：② 你好 → ③ 閒聊 → ④ 還沒有 → ⑤ 叫你去海邊 → 關掉（有魚時見 #216 的測試；#243 AC 7）
      for (let i = 0; i < 4; i++) {
        await pressSpace()
        expect(dialog(wrapper).exists()).toBe(true)
      }
      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(false)
      expect(prompt(wrapper).exists()).toBe(true)
    })

    it('Enter 不再開對話框', async () => {
      const wrapper = await mountPage()
      await reachSpot({ tribe: 'iratay', hex: 1, slot: 1 })

      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
      await flushPromises()

      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('點那位家人：打開對話框；再點一次關掉', async () => {
      const wrapper = await mountPage()
      await reachSpot({ tribe: 'iratay', hex: 2, slot: 3 })

      await tapMember()
      await finishTyping()
      expect(dialog(wrapper).text()).toContain('kaka kong')

      await tapMember()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('點提示橫條打開對話框，點對話框一句一句往下，到最後一句再點就關掉（#216 規格修訂 1）', async () => {
      const wrapper = await mountPage()
      await reachSpot({ tribe: 'iratay', hex: 2, slot: 3 })

      await prompt(wrapper).trigger('click')
      await finishTyping()
      expect(dialog(wrapper).text()).toContain('kaka kong')

      // 沒有魚：① 問好 → ② 你好 → ③ 閒聊 → ④ 還沒有 → ⑤ 叫你去海邊 → 關掉（#243 AC 7）
      for (let i = 0; i < 4; i++) {
        await clickDialog(wrapper)
        expect(dialog(wrapper).exists()).toBe(true)
      }
      await clickDialog(wrapper)
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('對話框開著時離開範圍：對話框一起關掉', async () => {
      const wrapper = await mountPage()
      await reachSpot({ tribe: 'iratay', hex: 0, slot: 0 })
      await pressSpace()

      await reachSpot(null)

      expect(dialog(wrapper).exists()).toBe(false)
      expect(prompt(wrapper).exists()).toBe(false)
    })

    it('沒有提示時按空白鍵：沒有反應，也不擋瀏覽器原本的行為', async () => {
      const wrapper = await mountPage()

      const event = await pressSpace()

      expect(event.defaultPrevented).toBe(false)
      expect(dialog(wrapper).exists()).toBe(false)
      expect(prompt(wrapper).exists()).toBe(false)
    })
  })

  describe('#216 問好後家人回應、選魚的照片、家人講那條魚', () => {
    // #232：圖鑑裡有兩條魚，家人說的話照 fish_speech
    const mountPage = (overrides = {}) =>
      mountBasePage({
        collection: COLLECTION_A_B,
        net: [2, 14],
        fish_speech: FISH_SPEECH,
        ...overrides,
      })
    const photos = (wrapper) => dialog(wrapper).findAll('[data-testid="fish-photo"]')
    const npcLine = (wrapper) => dialog(wrapper).get('[data-testid="npc-line"]').text()
    const playerLine = (wrapper) => dialog(wrapper).find('[data-testid="player-line"]')
    const whoSaid = (wrapper) => dialog(wrapper).find('[data-testid="who-said"]')
    const detail = (wrapper) => wrapper.find('[role="dialog"]')
    /** 走到第 1 戶的 pananadengan（iratay 列魚A、沒有名字的魚）並打開對話框（停在 ① 玩家問好） */
    const openAt = async (spot = { tribe: 'iratay', hex: 0, slot: 1 }) => {
      const wrapper = await mountPage()
      await reachSpot(spot)
      await pressSpace()
      return wrapper
    }
    /** 打開對話框並按到 ⑤ 家人「拿給我看看。」＋照片（#243：② 你好 → ③ 閒聊 → ④ 玩家回答 → ⑤） */
    const openToPhotos = async (spot) => {
      const wrapper = await openAt(spot)
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      return wrapper
    }
    /** 點照片（④ ikongo o ya?）再按一下到 ⑤ 家人講那條魚 */
    const pick = async (wrapper, index) => {
      await photos(wrapper)[index].trigger('click')
      await pressSpace()
    }

    it('一句一句來：① 只有玩家的問好語 → ② 只有家人「阿海，你好」→ … → 家人「拿給我看看。」才出現照片；句子右下角提示「按空白鍵」', async () => {
      const wrapper = await openAt()
      expect(playerLine(wrapper).text()).toBe('akay kong')
      expect(dialog(wrapper).find('[data-testid="npc-line"]').exists()).toBe(false)
      expect(photos(wrapper)).toHaveLength(0)
      expect(dialog(wrapper).get('[data-testid="next-hint"]').text()).toBe('按空白鍵')

      await pressSpace()
      expect(npcLine(wrapper)).toBe('阿海，你好')
      expect(playerLine(wrapper).exists()).toBe(false)
      expect(photos(wrapper)).toHaveLength(0)
      expect(dialog(wrapper).text()).not.toContain('akay kong')

      await pressSpace()
      await pressSpace()
      expect(photos(wrapper)).toHaveLength(0)
      await pressSpace()
      expect(npcLine(wrapper)).toBe('拿給我看看。')
      expect(dialog(wrapper).text()).not.toContain('阿海，你好')
      expect(photos(wrapper)).toHaveLength(2)
    })

    it('句子右下角的提示：③ 選魚不顯示（#293）；⑤ 與沒有魚的 ② 照舊有（電腦「按空白鍵」）', async () => {
      const hint = (wrapper) => dialog(wrapper).get('[data-testid="next-hint"]').text()
      const wrapper = await openToPhotos()
      // #293 ③ 選魚要點照片才往下：不顯示提示
      expect(dialog(wrapper).find('[data-testid="next-hint"]').exists()).toBe(false)

      await pick(wrapper, 0)
      expect(npcLine(wrapper)).toBe(SPEECH_A_IRATAY)
      expect(hint(wrapper)).toBe('按空白鍵')

      await wrapper.setProps({ collection: [], net: [] })
      await reachSpot({ tribe: 'iratay', hex: 0, slot: 2 })
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      expect(npcLine(wrapper)).toBe('去海邊看看吧，找到了拿來給我看。')
      expect(hint(wrapper)).toBe('按空白鍵')
    })

    it('觸控裝置：⑤ 與沒有魚的 ② 的提示寫「點一下」，③ 選魚不顯示（#293）', async () => {
      mockTouch(true)
      const hint = (wrapper) => dialog(wrapper).get('[data-testid="next-hint"]').text()
      const wrapper = await openToPhotos()
      expect(dialog(wrapper).find('[data-testid="next-hint"]').exists()).toBe(false)

      await pick(wrapper, 0)
      expect(hint(wrapper)).toBe('點一下')

      await wrapper.setProps({ collection: [], net: [] })
      await reachSpot({ tribe: 'iratay', hex: 0, slot: 2 })
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      expect(hint(wrapper)).toBe('點一下')
    })

    it('觸控裝置：提示寫「點一下」，點對話框就是下一句', async () => {
      mockTouch(true)
      const wrapper = await openAt()
      expect(dialog(wrapper).get('[data-testid="next-hint"]').text()).toBe('點一下')

      await clickDialog(wrapper)
      expect(npcLine(wrapper)).toBe('阿海，你好')
      await clickDialog(wrapper)
      expect(npcLine(wrapper)).toBe('今天海很平靜，你去過海邊了嗎？')
    })

    it('點照片：④ 玩家「ikongo o ya?」＋剛才選的那條魚的照片（規格修訂 2），再按一下 ⑤ 家人才講那條魚', async () => {
      const wrapper = await openToPhotos()

      await photos(wrapper)[1].trigger('click')
      await finishTyping()
      expect(playerLine(wrapper).text()).toBe('ikongo o ya?')
      expect(dialog(wrapper).get('[data-testid="asked-photo"]').attributes('src')).toBe('/b.jpg')
      expect(dialog(wrapper).find('[data-testid="npc-line"]').exists()).toBe(false)
      expect(photos(wrapper)).toHaveLength(0)

      await clickDialog(wrapper)
      expect(npcLine(wrapper)).toBe(NOBODY_LINE)
      expect(dialog(wrapper).get('[data-testid="asked-photo"]').attributes('src')).toBe('/b.jpg')
      expect(playerLine(wrapper).exists()).toBe(false)
    })

    it('③ 照片那一步：點對話框空白處、按空白鍵都不關掉對話框，要點照片才往下（#284 規格修訂 3）；⑤ 講魚那一步：空白鍵關掉對話框', async () => {
      const wrapper = await openToPhotos()
      const photoCount = dialog(wrapper).findAll('[data-testid="fish-photo"]').length
      await pressSpace()
      await clickDialog(wrapper)
      expect(dialog(wrapper).exists()).toBe(true)
      expect(dialog(wrapper).findAll('[data-testid="fish-photo"]')).toHaveLength(photoCount)

      await pick(wrapper, 0)
      expect(npcLine(wrapper)).toBe(SPEECH_A_IRATAY)
      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    describe('文字慢慢跳出（規格修訂 3）', () => {
      const visibleLine = (wrapper, id) => dialog(wrapper).get(`[data-testid="${id}"]`).text()

      it('一個字一個字出現，每個字約 0.05 秒；螢幕報讀器一次讀整句', async () => {
        const wrapper = await mountPage()
        await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
        await pressSpaceOnce()

        expect(visibleLine(wrapper, 'player-line')).toBe('')
        vi.advanceTimersByTime(300)
        await flushPromises()
        expect(visibleLine(wrapper, 'player-line')).toBe('akay k')
        expect(dialog(wrapper).get('[data-testid="player-line"]').attributes('aria-hidden')).toBe(
          'true'
        )
        expect(wrapper.get('[data-testid="line-for-reader"]').text()).toBe('akay kong')
      })

      it('報讀區域在打開對話框之前就在（空的），打開後同一個區域換成第一句，報讀器才會讀到第一句', async () => {
        const wrapper = await mountPage()
        const reader = wrapper.get('[data-testid="line-for-reader"]')
        expect(reader.attributes('aria-live')).toBe('polite')
        expect(reader.text()).toBe('')

        await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
        await pressSpaceOnce()

        expect(wrapper.get('[data-testid="line-for-reader"]').element).toBe(reader.element)
        expect(reader.text()).toBe('akay kong')
        expect(dialog(wrapper).element.contains(reader.element)).toBe(false)

        await reachSpot(null)
        expect(wrapper.get('[data-testid="line-for-reader"]').element).toBe(reader.element)
        expect(reader.text()).toBe('')
      })

      it('角色名有擴充漢字或 emoji 時，一次跑一個完整的字，不出現半個字', async () => {
        const wrapper = await mountPage({ character: { name: '𠀋阿👨‍👩‍👧', tribe: 'yayo' } })
        await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
        await pressSpaceOnce()
        await finishTyping()
        await pressSpaceOnce()

        const shown = []
        for (let i = 0; i < 3; i += 1) {
          vi.advanceTimersByTime(50)
          await flushPromises()
          shown.push(visibleLine(wrapper, 'npc-line'))
        }
        expect(shown).toEqual(['𠀋', '𠀋阿', '𠀋阿👨‍👩‍👧'])
      })

      it('瀏覽器不支援 Intl.Segmenter（不能確定怎樣算一個完整的字）時不跑字，整句直接出現，不會出現半個字', async () => {
        vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined })
        // 分解的韓文字（兩個碼位一個字）、組合 emoji、e 加結合重音符號
        const name = '\u1100\u1161👨‍👩‍👧e\u0301'
        const wrapper = await mountPage({ character: { name, tribe: 'yayo' } })
        await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
        await pressSpaceOnce()
        expect(visibleLine(wrapper, 'player-line')).toBe('akay kong')

        await pressSpaceOnce()
        expect(visibleLine(wrapper, 'npc-line')).toBe(`${name}，你好`)
      })

      it('字還在跑時按空白鍵：先整句顯示，不跳下一句；再按才往下', async () => {
        const wrapper = await mountPage()
        await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
        await pressSpaceOnce()
        vi.advanceTimersByTime(100)

        await pressSpaceOnce()
        expect(visibleLine(wrapper, 'player-line')).toBe('akay kong')

        await pressSpaceOnce()
        expect(dialog(wrapper).find('[data-testid="player-line"]').exists()).toBe(false)
        expect(wrapper.get('[data-testid="line-for-reader"]').text()).toBe('阿海，你好')
      })

      it('字還在跑時點對話框：先整句顯示，不關掉', async () => {
        const wrapper = await openToPhotos()
        await photos(wrapper)[0].trigger('click')
        await finishTyping()
        await pressSpaceOnce()
        vi.advanceTimersByTime(100)

        await dialog(wrapper).trigger('click')
        expect(visibleLine(wrapper, 'npc-line')).toBe(SPEECH_A_IRATAY)
        expect(dialog(wrapper).exists()).toBe(true)
      })

      it('③ 的照片、⑤ 的按鈕在句子跑完後才出現', async () => {
        const wrapper = await openAt()
        await pressSpace()
        await pressSpace()
        await pressSpace()
        await pressSpaceOnce()
        expect(photos(wrapper)).toHaveLength(0)
        await finishTyping()
        expect(photos(wrapper)).toHaveLength(2)

        await photos(wrapper)[0].trigger('click')
        await finishTyping()
        await pressSpaceOnce()
        expect(dialog(wrapper).find('[data-testid="ask-another"]').exists()).toBe(false)
        expect(whoSaid(wrapper).exists()).toBe(false)
        await finishTyping()
        expect(dialog(wrapper).find('[data-testid="ask-another"]').exists()).toBe(true)
        expect(whoSaid(wrapper).exists()).toBe(true)
      })

      it('「減少動態效果」時不跑字，整句直接出現', async () => {
        vi.stubGlobal('matchMedia', (query) => ({
          matches: query === '(prefers-reduced-motion: reduce)',
        }))
        const wrapper = await mountPage()
        await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
        await pressSpaceOnce()

        expect(visibleLine(wrapper, 'player-line')).toBe('akay kong')
      })
    })

    it('照片上不寫魚名，無障礙名稱是「第 n 條魚」，依圖鑑的順序', async () => {
      const wrapper = await openToPhotos()

      expect(photos(wrapper).map((photo) => photo.attributes('aria-label'))).toEqual([
        '第 1 條魚',
        '第 2 條魚',
      ])
      expect(photos(wrapper).map((photo) => photo.get('img').attributes('src'))).toEqual([
        '/a.jpg',
        '/b.jpg',
      ])
      expect(dialog(wrapper).text()).not.toContain('魚A')
    })

    it('vahay 用 kaminan 的問好語；不論哪一件，列的都是玩家自己的魚（#232）', async () => {
      const wrapper = await openAt({ tribe: 'iratay', hex: 0, slot: 0 })
      expect(playerLine(wrapper).text()).toBe('kaminan kong')

      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      expect(photos(wrapper).map((photo) => photo.get('img').attributes('src'))).toEqual([
        '/a.jpg',
        '/b.jpg',
      ])
    })

    it('#243 網袋與圖鑑都空：③ 閒聊 → ④ 玩家「還沒有。」→ ⑤「去海邊看看吧，找到了拿來給我看。」，不列照片；再按就關掉（AC 7）', async () => {
      const wrapper = await mountPage({ collection: [], net: [] })
      await reachSpot({ tribe: 'iratay', hex: 0, slot: 2 })
      await pressSpace()

      await pressSpace()
      expect(npcLine(wrapper)).toBe('阿海，你好')
      await pressSpace()
      expect(npcLine(wrapper)).toBe('今天海很平靜，你去過海邊了嗎？')
      await pressSpace()
      expect(playerLine(wrapper).text()).toBe('還沒有。')
      expect(dialog(wrapper).get('[data-testid="spot-dialog-speaker"]').text()).toBe('阿海')
      await pressSpace()
      expect(npcLine(wrapper)).toBe('去海邊看看吧，找到了拿來給我看。')
      expect(photos(wrapper)).toHaveLength(0)

      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('#243 閒聊與回答的句子也一個字一個字跑，字在跑時按空白鍵先整句顯示；報讀器那一行是整句（AC 9）', async () => {
      const wrapper = await mountPage({ net: [] })
      await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
      await pressSpace()
      await pressSpace()
      await pressSpace()
      expect(npcLine(wrapper)).toBe('今天海很平靜，你去過海邊了嗎？')

      await pressSpaceOnce()
      vi.advanceTimersByTime(50 * 3)
      await flushPromises()
      expect(playerLine(wrapper).text()).toBe('去過了')
      expect(wrapper.get('[data-testid="line-for-reader"]').text()).toBe('去過了，可是沒帶魚回來。')
      await pressSpaceOnce()
      expect(playerLine(wrapper).text()).toBe('去過了，可是沒帶魚回來。')
    })

    it('家人講那條魚、旁邊放那條魚的照片；有可以看的說法才出現「大家怎麼說」；沒有「我來說」', async () => {
      const wrapper = await openToPhotos()

      await pick(wrapper, 0)

      expect(npcLine(wrapper)).toBe(SPEECH_A_IRATAY)
      expect(dialog(wrapper).get('[data-testid="asked-photo"]').attributes('src')).toBe('/a.jpg')
      expect(whoSaid(wrapper).exists()).toBe(true)
      expect(photos(wrapper)).toHaveLength(0)
      expect(wrapper.text()).not.toContain('我來說')
      expect(wrapper.find('a[href*="/fish/"]').exists()).toBe(false)
    })

    it('沒有可以看的說法的魚：不出現「大家怎麼說」', async () => {
      const wrapper = await openToPhotos()

      await pick(wrapper, 1)

      expect(npcLine(wrapper)).toBe(NOBODY_LINE)
      expect(whoSaid(wrapper).exists()).toBe(false)
    })

    it('「大家怎麼說」打開細節視窗（所在部落是這一戶的部落），沒有「我也來說」；Escape 只關細節視窗，焦點回到「大家怎麼說」', async () => {
      const wrapper = await openToPhotos()
      await pick(wrapper, 0)

      await whoSaid(wrapper).trigger('click')
      await flushPromises()
      expect(detail(wrapper).exists()).toBe(true)
      expect(detail(wrapper).find('[data-current="true"]').text()).toContain('iratay')
      expect(wrapper.find('[data-testid="answer-link"]').exists()).toBe(false)

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await flushPromises()
      expect(detail(wrapper).exists()).toBe(false)
      expect(dialog(wrapper).exists()).toBe(true)
      expect(document.activeElement).toBe(whoSaid(wrapper).element)
    })

    it('細節視窗開著時：空白鍵不關對話框；走出範圍時細節視窗與對話框一起關掉', async () => {
      const wrapper = await openToPhotos()
      await pick(wrapper, 0)
      await whoSaid(wrapper).trigger('click')
      await flushPromises()

      await pressSpace(document.activeElement)
      expect(detail(wrapper).exists()).toBe(true)
      expect(dialog(wrapper).exists()).toBe(true)

      await reachSpot(null)
      expect(detail(wrapper).exists()).toBe(false)
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('「問別條」回到 ③（不重複問好），剛才問過的照片標「聽過了」，沒問過的不標', async () => {
      const wrapper = await openToPhotos()
      await pick(wrapper, 0)

      await dialog(wrapper).get('[data-testid="ask-another"]').trigger('click')
      await finishTyping()

      expect(npcLine(wrapper)).toBe('拿給我看看。')
      expect(photos(wrapper)[0].text()).toContain('聽過了')
      expect(photos(wrapper)[1].text()).not.toContain('聽過了')
    })

    it('關掉再打開：從 ① 重新開始，「聽過了」保留；走到另一個部落同一件：說那個部落的話，「聽過了」分開記', async () => {
      const wrapper = await openToPhotos()
      await pick(wrapper, 0)

      await pressSpace()
      await pressSpace()
      expect(playerLine(wrapper).text()).toBe('akay kong')
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      expect(photos(wrapper)[0].text()).toContain('聽過了')

      await reachSpot({ tribe: 'ivalino', hex: 0, slot: 1 })
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      expect(photos(wrapper)).toHaveLength(2)
      expect(photos(wrapper)[0].text()).not.toContain('聽過了')
      await pick(wrapper, 0)
      // #285：ivalino 沒有田調也沒有玩家說法 → 請回家問老人家，不指引去別的部落
      expect(npcLine(wrapper)).toBe(NOBODY_LINE)
      expect(whoSaid(wrapper).exists()).toBe(false)
    })

    it('焦點在對話框裡的按鈕上：空白鍵是按那顆按鈕，不關對話框、這一頁不攔', async () => {
      const wrapper = await openToPhotos()
      const photo = photos(wrapper)[0].element
      photo.focus()

      const event = await pressSpace(photo)

      expect(event.defaultPrevented).toBe(false)
      expect(dialog(wrapper).exists()).toBe(true)
    })

    it('點照片不會關掉對話框；⑤ 點對話框空白的地方關掉（#201）', async () => {
      const wrapper = await openToPhotos()

      await pick(wrapper, 0)
      expect(dialog(wrapper).exists()).toBe(true)

      await clickDialog(wrapper)
      expect(dialog(wrapper).exists()).toBe(false)
    })

    describe('照片列的箭頭（電腦）', () => {
      /** 假裝照片列有 $total 寬、看得到 $visible、已捲到 $left（jsdom 不排版） */
      const layout = async (wrapper, { visible, total, left }) => {
        const strip = dialog(wrapper).get('[data-testid="fish-strip"]')
        Object.defineProperty(strip.element, 'clientWidth', { configurable: true, value: visible })
        Object.defineProperty(strip.element, 'scrollWidth', { configurable: true, value: total })
        strip.element.scrollLeft = left
        strip.element.scrollBy = vi.fn()
        await strip.trigger('scroll')
        return strip
      }
      const arrow = (wrapper, side) => dialog(wrapper).find(`[data-testid="strip-${side}"]`)

      it('在最左邊：只顯示右箭頭；按右箭頭往右捲一個畫面寬（平滑）', async () => {
        const wrapper = await openToPhotos()
        const strip = await layout(wrapper, { visible: 300, total: 900, left: 0 })

        expect(arrow(wrapper, 'prev').exists()).toBe(false)
        await arrow(wrapper, 'next').trigger('click')
        expect(strip.element.scrollBy).toHaveBeenCalledWith({ left: 300, behavior: 'smooth' })
      })

      it('捲到最右邊：只顯示左箭頭；按左箭頭往左捲一個畫面寬', async () => {
        const wrapper = await openToPhotos()
        const strip = await layout(wrapper, { visible: 300, total: 900, left: 600 })

        expect(arrow(wrapper, 'next').exists()).toBe(false)
        await arrow(wrapper, 'prev').trigger('click')
        expect(strip.element.scrollBy).toHaveBeenCalledWith({ left: -300, behavior: 'smooth' })
      })

      it('全部看得到：兩邊都沒有箭頭', async () => {
        const wrapper = await openToPhotos()
        await layout(wrapper, { visible: 300, total: 300, left: 0 })

        expect(arrow(wrapper, 'prev').exists()).toBe(false)
        expect(arrow(wrapper, 'next').exists()).toBe(false)
      })

      it('「減少動態效果」時捲動不用平滑動畫', async () => {
        vi.stubGlobal('matchMedia', (query) => ({
          matches: query === '(prefers-reduced-motion: reduce)',
        }))
        const wrapper = await openToPhotos()
        const strip = await layout(wrapper, { visible: 300, total: 900, left: 0 })

        await arrow(wrapper, 'next').trigger('click')
        expect(strip.element.scrollBy).toHaveBeenCalledWith({ left: 300, behavior: 'auto' })
      })
    })
  })
  describe('#232 海邊找魚（#233 起在釣點的水邊甩竿，甩完才找到魚；#243 起分流與網袋）', () => {
    /** 角色走進或離開海邊的範圍（3D 畫面回報部落代碼或 null） */
    const reachBeach = async (tribe, name = '釣點') => {
      sceneOptions().onBeachChange(tribe && { tribe, name })
      await flushPromises()
    }
    /** 亂數固定：0 抽到第一條（編號 1）、0.99 抽到最後一條（編號 14） */
    const fixRandom = (value) => vi.spyOn(Math, 'random').mockReturnValue(value)
    const npcLine = (wrapper) => wrapper.get('[data-testid="npc-line"]').text()
    // 規格修訂 1：「這條要帶回去嗎？」與選完之後的話是玩家自己說
    const playerLine = (wrapper) => wrapper.get('[data-testid="player-line"]').text()
    const buttonTexts = (wrapper) =>
      wrapper.findAll('[data-testid="beach-actions"] button').map((button) => button.text())
    const beachButton = (wrapper, label) =>
      wrapper.findAll('[data-testid="beach-actions"] button').find((b) => b.text() === label)
    /** #238 網袋在網袋視窗裡：還沒打開就先點右上的網袋圖示 */
    const netArea = async (wrapper) => {
      if (!wrapper.find('[data-testid="net"]').exists()) {
        await wrapper.get('[data-testid="open-net"]').trigger('click')
      }
      return wrapper.get('[data-testid="net"]')
    }
    /** #238 網袋視窗開著時空白鍵不推進對話：看完網袋要回到對話前先關掉 */
    const closeNet = async (wrapper) => {
      await wrapper
        .get('[data-testid="net-dialog"]')
        .findAll('button')
        .find((button) => button.text() === '關閉')
        .trigger('click')
    }
    const beachNoticeOf = (wrapper) => {
      const notice = wrapper.find('[data-testid="beach-notice"]')
      return notice.exists() ? notice.text() : null
    }
    const netPhotos = async (wrapper) =>
      (await netArea(wrapper))
        .findAll('[data-testid="net-fish"] img')
        .map((img) => img.attributes('src'))
    const catchNoticeOf = (wrapper) => wrapper.get('[data-testid="catch-notice"]').text()
    /** #247 釣起時的圖鑑寫入成功：回應帶回 collection */
    const collectReturns = async (wrapper, collection) => {
      const options = inertia.post.mock.calls.at(-1)[2]
      await wrapper.setProps({ collection })
      options.onSuccess()
      options.onFinish()
      await flushPromises()
    }
    /** #243 甩竿釣起一條魚，按到 ② 叔叔「這條要帶回去嗎？」 */
    const catchAndAsk = async () => {
      await castAndCatch()
      await pressSpace()
    }

    afterEach(() => vi.restoreAllMocks())

    it('走到釣點的水邊出現「釣點」＋「按『釣魚』朝海裡甩竿」＋「釣魚」按鈕，離開水邊消失（#233 驗收條件 6；#241 手上有餌時）', async () => {
      const wrapper = await mountPage()
      await holdBait()

      await reachBeach('iratay')
      expect(prompt(wrapper).text()).toContain('釣點')
      expect(prompt(wrapper).text()).toContain('按『釣魚』朝海裡甩竿')
      expect(prompt(wrapper).get('[data-testid="cast-button"]').text()).toBe('釣魚')

      await reachBeach(null)
      expect(prompt(wrapper).exists()).toBe(false)
    })

    it('#297 AC 2 以釣起來（拉線成功）那一刻的台灣時間為準：17:59:59 上鉤、18:00:00 才釣起是晚上的魚，不用重新載入', async () => {
      // 外層已裝了只換 setInterval 的假時鐘：先拆掉，再連 Date 一起換（在同一個假時鐘上加裝 Date 不會生效）
      vi.useRealTimers()
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
      vi.setSystemTime(new Date('2026-12-02T17:59:50+08:00'))
      fixRandom(0)
      const wrapper = await mountPage({
        island_fish: [
          { ...ISLAND_FISH[0], day: true, night: false },
          { ...ISLAND_FISH[1], day: false, night: true },
          { ...ISLAND_FISH[2], day: false, night: false },
        ],
      })
      await reachBeach('iratay')
      await holdBait()
      await pressSpace()

      vi.setSystemTime(new Date('2026-12-02T17:59:59+08:00'))
      sceneOptions().onCastBite()
      await flushPromises()
      document.querySelector('[data-testid="hook-button"]').click()
      await flushPromises()
      vi.setSystemTime(new Date('2026-12-02T18:00:00+08:00'))
      wrapper.findComponent({ name: 'IslandReelPanel' }).vm.$emit('end', 'caught')
      await flushPromises()
      await finishTyping()

      expect(inertia.post.mock.calls.at(-1)[0]).toBe('/island/collection/2')
      expect(inertia.reload).not.toHaveBeenCalled()
    })

    it('橫條名稱跟著那一格：vanwa 的格子寫「vanwa」（規格修訂 4）', async () => {
      const wrapper = await mountPage()

      await reachBeach('iratay', 'vanwa')
      expect(prompt(wrapper).text()).toContain('vanwa')
      expect(prompt(wrapper).text()).not.toContain('釣點')
    })

    it('觸控裝置也寫「按『釣魚』朝海裡甩竿」（#233 驗收條件 6；#241 手上有餌時）', async () => {
      mockTouch(true)
      const wrapper = await mountPage()
      await holdBait()

      await reachBeach('iratay')

      expect(prompt(wrapper).text()).toContain('按『釣魚』朝海裡甩竿')
    })

    it('在水邊按空白鍵：叫 3D 畫面甩竿，對話框還不開；釣到（#241 起拉線釣到）才打開找到魚（#233 驗收條件 7）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await holdBait()

      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)
      expect(dialog(wrapper).exists()).toBe(false)

      await castDone()
      expect(dialog(wrapper).exists()).toBe(true)
      expect(wrapper.get('[data-testid="npc-line"]').text()).toBe('你找到一條魚！')
    })

    it('上鉤（cast-bite）：橫條顯示「有魚上鉤了！」，對話框還不開；甩完才開、文字消失（規格修訂 3）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await holdBait()
      await pressSpace()
      expect(prompt(wrapper).text()).not.toContain('有魚上鉤了！')

      sceneOptions().onCastBite()
      await flushPromises()
      expect(prompt(wrapper).get('[data-testid="bite-notice"]').text()).toBe('有魚上鉤了！')
      expect(dialog(wrapper).exists()).toBe(false)

      await castDone()
      expect(dialog(wrapper).exists()).toBe(true)
      expect(wrapper.find('[data-testid="bite-notice"]').exists()).toBe(false)
    })

    it('上鉤後被取消或離開水邊：「有魚上鉤了！」消失（規格修訂 3）', async () => {
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await holdBait()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)
      sceneOptions().onCastBite()
      await flushPromises()

      sceneOptions().onCastCancel()
      await flushPromises()
      expect(wrapper.find('[data-testid="bite-notice"]').exists()).toBe(false)

      // #241 AC 13：已經有魚咬時取消，餌用掉，要再抓一隻才能甩
      await holdBait()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(2)
      sceneOptions().onCastBite()
      await reachBeach(null)
      await reachBeach('iratay')
      expect(wrapper.find('[data-testid="bite-notice"]').exists()).toBe(false)
    })

    it('甩竿中再按空白鍵：不開對話框（3D 畫面不重新甩）', async () => {
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await holdBait()

      await pressSpace()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(2)
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('甩竿被取消（cast-cancel）後，晚到的上鉤也釣不到、不開對話框', async () => {
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await holdBait()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)

      sceneOptions().onCastCancel()
      await castDone()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('甩竿中離開水邊：不開對話框', async () => {
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await holdBait()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)

      await reachBeach(null)
      await castDone()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('甩竿中分頁切到背景（visibilitychange）：取消，回來後晚到的上鉤也釣不到、不開對話框', async () => {
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await holdBait()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)

      Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      document.dispatchEvent(new Event('visibilitychange'))
      Object.defineProperty(document, 'hidden', { configurable: true, value: false })
      await castDone()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('甩竿中離開頁面（卸載）：之後 3D 畫面晚到的回報不出錯', async () => {
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await holdBait()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)
      const { onCastBite, onCastNoBite, onCastLate } = sceneOptions()

      wrapper.unmount()
      expect(() => onCastBite()).not.toThrow()
      expect(() => onCastNoBite()).not.toThrow()
      expect(() => onCastLate()).not.toThrow()
    })

    it('#247 釣起一條魚：①「你找到一條魚！」＋照片（不寫魚名）→ ② 自己說「這條要帶回去嗎？」，句子跑完才出現「帶回去」「放回海裡」（AC 5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')

      await castAndCatch()
      expect(npcLine(wrapper)).toBe('你找到一條魚！')
      expect(wrapper.get('[data-testid="found-photo"]').attributes('src')).toBe('/k.jpg')
      expect(dialog(wrapper).text()).not.toContain('魚K')
      expect(buttonTexts(wrapper)).toEqual([])
      await collectReturns(wrapper, [{ fish_id: 1, number: 1, my: {} }])

      await pressSpaceOnce()
      expect(buttonTexts(wrapper)).toEqual([])
      await finishTyping()
      expect(playerLine(wrapper)).toBe('這條要帶回去嗎？')
      // 規格修訂 1：自己對自己說，說話的人是角色名、叔叔不插話
      expect(dialog(wrapper).get('[data-testid="spot-dialog-speaker"]').text()).toBe('阿海')
      expect(dialog(wrapper).text()).not.toContain('釣魚的叔叔')
      expect(wrapper.get('[data-testid="found-photo"]').attributes('src')).toBe('/k.jpg')
      expect(buttonTexts(wrapper)).toEqual(['帶回去', '放回海裡'])
    })

    it('#293「這條要帶回去嗎？」：點對話框空白處、按空白鍵不關對話框、不顯示提示，按「放回海裡」才往下', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await catchAndAsk()
      await finishTyping()

      expect(dialog(wrapper).find('[data-testid="next-hint"]').exists()).toBe(false)
      await clickDialog(wrapper)
      document.activeElement?.blur?.()
      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(true)
      expect(playerLine(wrapper)).toBe('這條要帶回去嗎？')
      expect(buttonTexts(wrapper)).toEqual(['帶回去', '放回海裡'])

      await beachButton(wrapper, '放回海裡').trigger('click')
      await flushPromises()
      expect(playerLine(wrapper)).not.toBe('這條要帶回去嗎？')
    })

    it('#247 照片出現時寫入圖鑑：送 POST /island/collection/{fish}、只重新取圖鑑；不存瀏覽器、不寫網袋（AC 1、5）', async () => {
      fixRandom(0)
      await mountPage()
      await reachBeach('iratay')

      await castAndCatch()

      expect(inertia.post).toHaveBeenCalledTimes(1)
      const [url, , options] = inertia.post.mock.calls[0]
      expect(url).toBe('/island/collection/1')
      expect(options.only).toEqual(['collection'])
      // 不被接著按的「帶回去」（另一個寫入）中斷
      expect(options.async).toBe(true)
      expect(window.localStorage.length).toBe(0)
    })

    it('#247 寫入成功、這一頁原本的圖鑑沒有這條：照片下一行「記進圖鑑了（第 N 條）」，N 是取回的圖鑑裡的編號（AC 5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({ collection: COLLECTION_A_B })
      await reachBeach('iratay')
      await castAndCatch()
      expect(wrapper.find('[data-testid="catch-notice"]').exists()).toBe(false)

      await collectReturns(wrapper, [...COLLECTION_A_B, { fish_id: 1, number: 3, my: {} }])

      expect(catchNoticeOf(wrapper)).toBe('記進圖鑑了（第 3 條）')
      await pressSpace()
      expect(catchNoticeOf(wrapper)).toBe('記進圖鑑了（第 3 條）')
    })

    it('#247 這一頁原本的圖鑑就有這條：不送寫入，照片下一行「圖鑑第 N 條」（AC 5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({
        collection: [
          { fish_id: 2, number: 1, my: {} },
          { fish_id: 1, number: 2, my: { food_category: 'oyod' } },
        ],
      })
      await reachBeach('iratay')

      await castAndCatch()

      expect(inertia.post).not.toHaveBeenCalled()
      expect(catchNoticeOf(wrapper)).toBe('圖鑑第 2 條')
    })

    it('#247 圖鑑寫入被拒（驗證錯誤）：「沒記進圖鑑」＋伺服器訊息，按鈕照常能按（AC 5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await castAndCatch()

      const options = inertia.post.mock.calls.at(-1)[2]
      options.onError({ fish: '這條魚找不到了' })
      options.onFinish()
      await flushPromises()
      await pressSpace()

      expect(catchNoticeOf(wrapper)).toBe('沒記進圖鑑：這條魚找不到了')
      expect(inertia.reload).not.toHaveBeenCalled()
      expect(beachButton(wrapper, '帶回去').attributes('disabled')).toBeUndefined()
      expect(beachButton(wrapper, '放回海裡').attributes('disabled')).toBeUndefined()
    })

    it('#247 圖鑑寫入被限流：「沒記進圖鑑」＋倒數，不重新取；倒數只出現在照片下一行（AC 5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await castAndCatch()

      limitedBy(30)
      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()

      expect(catchNoticeOf(wrapper)).toBe('沒記進圖鑑：送出太多次了，請等 30 秒再試')
      expect(inertia.reload).not.toHaveBeenCalled()
      // 到 ② 叔叔問：倒數仍只在照片下一行（字跑完要快轉時間，倒數會結束，所以不等字跑完）
      await pressSpaceOnce()
      expect(wrapper.find('[data-testid="beach-notice"]').exists()).toBe(false)
      expect(catchNoticeOf(wrapper)).toBe('沒記進圖鑑：送出太多次了，請等 30 秒再試')
    })

    it('#247 圖鑑寫入被限流：倒數期間「帶回去」「放回海裡」照常能按，按「帶回去」照樣送網袋（AC 5，安西第 2 步審查 1）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await castAndCatch()
      limitedBy(30)
      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()

      // 字跑完要快轉時間會讓倒數結束，所以直接按到 ② 並把句子整句顯示，不快轉
      await pressSpaceOnce()
      await pressSpaceOnce()
      expect(catchNoticeOf(wrapper)).toBe('沒記進圖鑑：送出太多次了，請等 30 秒再試')
      expect(beachButton(wrapper, '帶回去').attributes('disabled')).toBeUndefined()
      expect(beachButton(wrapper, '放回海裡').attributes('disabled')).toBeUndefined()

      await beachButton(wrapper, '帶回去').trigger('click')
      expect(inertia.post.mock.calls.at(-1)[0]).toBe('/island/net/1')
    })

    it('#247 圖鑑寫入結果不知道、重新取回有這條：一律寫「圖鑑第 N 條」，不說是這次記進的（AC 5、質疑 4）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await castAndCatch()

      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()
      const reload = inertia.reload.mock.calls.at(-1)[0]
      expect(reload.only).toEqual(['collection'])
      await wrapper.setProps({ collection: [{ fish_id: 1, number: 1, my: {} }] })
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()

      expect(catchNoticeOf(wrapper)).toBe('圖鑑第 1 條')
    })

    it('#247 圖鑑寫入結果不知道、重新取回沒有這條：「沒記進圖鑑」（AC 5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await castAndCatch()

      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()
      const reload = inertia.reload.mock.calls.at(-1)[0]
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()

      expect(catchNoticeOf(wrapper)).toBe('沒記進圖鑑')
    })

    it('#247 圖鑑寫入結果不知道、重新取也失敗：照片下一行不顯示，按鈕照常能按（AC 5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await castAndCatch()

      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()
      inertia.reload.mock.calls.at(-1)[0].onFinish()
      await flushPromises()
      await pressSpace()

      expect(wrapper.find('[data-testid="catch-notice"]').exists()).toBe(false)
      expect(buttonTexts(wrapper)).toEqual(['帶回去', '放回海裡'])
      expect(beachButton(wrapper, '帶回去').attributes('disabled')).toBeUndefined()
    })

    it('#247 上一條的圖鑑寫入晚回來時已經釣起下一條：不顯示在下一條', async () => {
      const random = fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await castAndCatch()
      const first = inertia.post.mock.calls.at(-1)[2]
      await pressSpace()
      // #293 「這條要帶回去嗎？」不再按空白鍵關掉：離開水邊再回來
      await reachBeach(null)
      await reachBeach('iratay')

      random.mockReturnValue(0.99)
      await castAndCatch()
      await wrapper.setProps({ collection: [{ fish_id: 1, number: 1, my: {} }] })
      first.onSuccess()
      first.onFinish()
      await flushPromises()

      expect(wrapper.find('[data-testid="catch-notice"]').exists()).toBe(false)
      expect(inertia.post.mock.calls.at(-1)[0]).toBe('/island/collection/14')
    })

    it('#247「帶回去」：送到網袋、只重新取網袋與圖鑑；成功後自己說「放進網袋了，帶回去問家裡的人。」，再按關掉（AC 2、5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      const [url, , options] = inertia.post.mock.calls.at(-1)
      expect(url).toBe('/island/net/1')
      expect(options.only).toEqual(['net', 'collection'])

      await wrapper.setProps({ net: [1] })
      options.onSuccess()
      options.onFinish()
      await flushPromises()
      await finishTyping()

      expect(playerLine(wrapper)).toBe('放進網袋了，帶回去問家裡的人。')
      // 規格修訂 1：自己對自己說，說話的人是角色名、叔叔不插話
      expect(dialog(wrapper).get('[data-testid="spot-dialog-speaker"]').text()).toBe('阿海')
      expect(dialog(wrapper).text()).not.toContain('釣魚的叔叔')
      expect(buttonTexts(wrapper)).toEqual([])
      expect((await netArea(wrapper)).text()).toContain('網袋 1 / 3')
      await closeNet(wrapper)

      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('#243 放進後網袋滿 3 條：自己接著說「網袋滿了，帶回部落問問看吧。」（AC 5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({ net: [2, 14] })
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      const options = inertia.post.mock.calls.at(-1)[2]
      await wrapper.setProps({ net: [2, 14, 1] })
      options.onSuccess()
      options.onFinish()
      await flushPromises()
      await finishTyping()
      expect(playerLine(wrapper)).toBe('放進網袋了，帶回去問家裡的人。')

      await pressSpace()
      expect(playerLine(wrapper)).toBe('網袋滿了，帶回部落問問看吧。')
      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('#247 已在網袋也在圖鑑：照樣是「帶回去」「放回海裡」，不再有「網袋裡已經有這條」；帶回去送網袋（同一條可以再放一格）（AC 2、5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({
        net: [1],
        collection: [{ fish_id: 1, number: 1, my: {} }],
      })
      await reachBeach('iratay')
      await catchAndAsk()

      expect(dialog(wrapper).text()).not.toContain('網袋裡已經有這條')
      expect(dialog(wrapper).text()).not.toContain('圖鑑裡已經有這條')
      expect(buttonTexts(wrapper)).toEqual(['帶回去', '放回海裡'])

      await beachButton(wrapper, '帶回去').trigger('click')
      const [url, , options] = inertia.post.mock.calls.at(-1)
      expect(url).toBe('/island/net/1')
      await wrapper.setProps({ net: [1, 1] })
      options.onSuccess()
      options.onFinish()
      await flushPromises()
      expect((await netArea(wrapper)).text()).toContain('網袋 2 / 3')
    })

    it('#249「帶回去」送出中（還沒有結果）：「放回海裡」停用，結果回來後照常', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      expect(beachButton(wrapper, '放回海裡').attributes('disabled')).toBeDefined()

      // 回應回來（結果不知道）就照常，重新取網袋的期間也能按；取完按鈕留著
      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()
      expect(beachButton(wrapper, '放回海裡').attributes('disabled')).toBeUndefined()
      const reload = inertia.reload.mock.calls.at(-1)[0]
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()
      await finishTyping()

      expect(buttonTexts(wrapper)).toEqual(['帶回去', '放回海裡'])
      expect(beachButton(wrapper, '放回海裡').attributes('disabled')).toBeUndefined()
    })

    it('#247「放回海裡」：不寫網袋，自己說「放回去讓牠長大。」，再按關掉（AC 5）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({
        collection: [
          { fish_id: 2, number: 1, my: {} },
          { fish_id: 1, number: 2, my: { food_category: 'oyod' } },
        ],
      })
      await reachBeach('iratay')
      await catchAndAsk()
      expect(buttonTexts(wrapper)).toEqual(['帶回去', '放回海裡'])

      await beachButton(wrapper, '放回海裡').trigger('click')
      await finishTyping()
      expect(playerLine(wrapper)).toBe('放回去讓牠長大。')
      // 規格修訂 1：自己對自己說，說話的人是角色名、叔叔不插話
      expect(dialog(wrapper).get('[data-testid="spot-dialog-speaker"]').text()).toBe('阿海')
      expect(dialog(wrapper).text()).not.toContain('釣魚的叔叔')
      expect(inertia.post).not.toHaveBeenCalled()
      expect(inertia.delete).not.toHaveBeenCalled()
      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('#247 海邊不再有「我認得，記下來」', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await catchAndAsk()

      expect(buttonTexts(wrapper)).not.toContain('我認得，記下來')
      expect(wrapper.find('[data-testid="record-panel"]').exists()).toBe(false)
    })

    it('#247 還沒選就關掉對話框或離開水邊：不寫網袋（已寫入的圖鑑不收回），下一次甩竿重新開始（AC 5）', async () => {
      const random = fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await catchAndAsk()

      // #293 「這條要帶回去嗎？」不再按空白鍵關掉：離開水邊再回來
      await reachBeach(null)
      await reachBeach('iratay')
      expect(dialog(wrapper).exists()).toBe(false)

      random.mockReturnValue(0.99)
      await castAndCatch()
      expect(npcLine(wrapper)).toBe('你找到一條魚！')
      expect(wrapper.get('[data-testid="found-photo"]').attributes('src')).toBe('/b.jpg')

      await reachBeach(null)
      await reachBeach('iratay')
      expect(dialog(wrapper).exists()).toBe(false)
      expect(inertia.post.mock.calls.map(([url]) => url)).toEqual([
        '/island/collection/1',
        '/island/collection/14',
      ])
    })

    it('沒有任何魚：「海裡現在沒有魚。」，沒有按鈕', async () => {
      const wrapper = await mountPage({ island_fish: [] })
      await reachBeach('iratay')

      await castAndCatch()

      expect(npcLine(wrapper)).toBe('海裡現在沒有魚。')
      expect(buttonTexts(wrapper)).toEqual([])
      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('#243 網袋滿時在水邊：橫條寫「網袋滿了，先回部落」，「釣魚」停用、空白鍵不甩竿（AC 5）', async () => {
      const wrapper = await mountPage({ net: [1, 2, 14] })
      await reachBeach('iratay')

      expect(prompt(wrapper).text()).toContain('網袋滿了，先回部落')
      expect(prompt(wrapper).text()).not.toContain('按『釣魚』朝海裡甩竿')
      expect(
        prompt(wrapper).get('[data-testid="cast-button"]').attributes('disabled')
      ).toBeDefined()

      await pressSpace()
      await prompt(wrapper).get('[data-testid="cast-button"]').trigger('click')
      expect(scene.cast).not.toHaveBeenCalled()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('#243 資訊區「網袋 N / 3」：空的寫「網袋是空的，去海邊釣魚」；有魚依放進的順序列照片（AC 6）', async () => {
      const empty = await mountPage()
      expect((await netArea(empty)).text()).toContain('網袋 0 / 3')
      expect((await netArea(empty)).text()).toContain('網袋是空的，去海邊釣魚')
      expect(empty.find('[data-testid="held-fish"]').exists()).toBe(false)

      const two = await mountPage({ net: [14, 2] })
      expect((await netArea(two)).text()).toContain('網袋 2 / 3')
      expect(await netPhotos(two)).toEqual(['/b.jpg', '/a.jpg'])
    })

    it('#247 網袋一格一張照片：同一條魚放了兩格就有兩張、算兩格（AC 6 顯示值）', async () => {
      const wrapper = await mountPage({ net: [2, 14, 2] })
      await atFishingSpot()

      expect((await netArea(wrapper)).text()).toContain('網袋 3 / 3')
      expect(await netPhotos(wrapper)).toEqual(['/a.jpg', '/b.jpg', '/a.jpg'])
      expect((await netArea(wrapper)).findAll('[data-testid="net-release"]')).toHaveLength(3)
    })

    it('#278 網袋每一格的照片：整張放進 4:3 框、不裁切，替代文字照舊念「網袋第 N 格的魚」', async () => {
      const wrapper = await mountPage({ net: [2, 14] })
      await atFishingSpot()

      const imgs = (await netArea(wrapper)).findAll('[data-testid="net-fish"] img')
      expect(imgs).toHaveLength(2)
      imgs.forEach((img, index) => {
        expectContained(img)
        expect(img.attributes('alt')).toBe(`網袋第 ${index + 1} 格的魚`)
      })
    })

    it('#278 「你找到一條魚！」與「這條要帶回去嗎？」的照片：整張放進 4:3 框、不裁切，替代文字照舊為空', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')

      await castAndCatch()
      expectContained(wrapper.get('[data-testid="found-photo"]'))
      expect(wrapper.get('[data-testid="found-photo"]').attributes('alt')).toBe('')
      await collectReturns(wrapper, [{ fish_id: 1, number: 1, my: {} }])
      await pressSpaceOnce()
      await finishTyping()
      expect(playerLine(wrapper)).toBe('這條要帶回去嗎？')
      expectContained(wrapper.get('[data-testid="found-photo"]'))
    })

    it('#247 網袋區只有「放回海裡」：不再有「記下來／收進圖鑑」與選取框，也不載入記錄（AC 6）', async () => {
      const wrapper = await mountPage({ net: [14, 2] })

      expect(wrapper.find('[data-testid="net-record"]').exists()).toBe(false)
      expect((await netArea(wrapper)).find('[aria-pressed]').exists()).toBe(false)
      expect((await netArea(wrapper)).text()).not.toContain('記下來')
      expect((await netArea(wrapper)).text()).not.toContain('收進圖鑑')
      expect(inertia.reload).not.toHaveBeenCalled()
    })

    it('#247 網袋區同一條魚有兩格，按第二格的「放回海裡」：送 DELETE /island/net/{fish}（伺服器拿最早一格）', async () => {
      const wrapper = await mountPage({ net: [2, 2] })
      await atFishingSpot()

      await (await netArea(wrapper)).findAll('[data-testid="net-release"]')[1].trigger('click')

      expect(inertia.delete.mock.calls.at(-1)[0]).toBe('/island/net/2')
    })

    it('#243 網袋裡已經不在魚清單的魚（軟刪除）不列、不算（AC 6 顯示值）', async () => {
      const wrapper = await mountPage({ net: [99, 2] })

      expect((await netArea(wrapper)).text()).toContain('網袋 1 / 3')
      expect(await netPhotos(wrapper)).toEqual(['/a.jpg'])
    })

    it('#243 資訊區每條魚的「放回海裡」：送 DELETE /island/net/{fish}，只重新取網袋與圖鑑（AC 6、已決 1）', async () => {
      const wrapper = await mountPage({ net: [14, 2] })
      await atFishingSpot()

      await (await netArea(wrapper)).findAll('[data-testid="net-release"]')[1].trigger('click')

      const [url, options] = inertia.delete.mock.calls.at(-1)
      expect(url).toBe('/island/net/2')
      expect(options.only).toEqual(['net', 'collection'])
      await wrapper.setProps({ net: [14] })
      options.onSuccess()
      options.onFinish()
      await flushPromises()
      expect((await netArea(wrapper)).text()).toContain('網袋 1 / 3')
      expect(inertia.reload.mock.calls.some(([o]) => o.only?.includes('net'))).toBe(false)
    })

    it('#247 放回海裡結果不知道（原本 2 格）：重新取網袋，照取回的格數顯示，另寫「不確定有沒有拿出來，請看網袋的格數」，不自動重送（AC 6a、質疑 1）', async () => {
      const wrapper = await mountPage({ net: [14, 14] })
      await atFishingSpot()
      await (await netArea(wrapper)).findAll('[data-testid="net-release"]')[0].trigger('click')
      inertia.delete.mock.calls.at(-1)[1].onFinish()
      await flushPromises()

      const reload = inertia.reload.mock.calls.at(-1)[0]
      expect(reload.only).toEqual(['net', 'collection'])
      await wrapper.setProps({ net: [14] })
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()

      expect((await netArea(wrapper)).text()).toContain('網袋 1 / 3')
      expect((await netArea(wrapper)).text()).toContain('不確定有沒有拿出來，請看網袋的格數')
      expect((await netArea(wrapper)).text()).not.toContain('沒放回去')
      expect(inertia.delete).toHaveBeenCalledTimes(1)
    })

    it('#247 放回海裡結果不知道、取回的格數沒變：也不斷定沒拿出來（AC 6a）', async () => {
      const wrapper = await mountPage({ net: [14, 14] })
      await atFishingSpot()
      await (await netArea(wrapper)).findAll('[data-testid="net-release"]')[0].trigger('click')
      inertia.delete.mock.calls.at(-1)[1].onFinish()
      await flushPromises()
      const reload = inertia.reload.mock.calls.at(-1)[0]
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()

      expect((await netArea(wrapper)).text()).toContain('網袋 2 / 3')
      expect((await netArea(wrapper)).text()).toContain('不確定有沒有拿出來，請看網袋的格數')
    })

    it('#243 放進被拒（驗證錯誤）：自己說伺服器的訊息，網袋與圖鑑跟著回應重新取；再按關掉（AC 6a）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({ net: [2, 14] })
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      const options = inertia.post.mock.calls.at(-1)[2]
      // 別的分頁已經放滿：回應帶回 3 條
      await wrapper.setProps({ net: [2, 14, 99] })
      options.onError({ fish: '網袋滿了，先回部落問問看' })
      options.onFinish()
      await flushPromises()
      await finishTyping()

      expect(playerLine(wrapper)).toBe('網袋滿了，先回部落問問看')
      expect(buttonTexts(wrapper)).toEqual([])
      expect(inertia.reload.mock.calls.some(([o]) => o.only?.includes('net'))).toBe(false)
      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('#243 別的分頁放滿後本頁拒收：數字與「釣魚」按鈕依取回的清單更新（AC 6、質疑 4）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({ net: [2] })
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      const options = inertia.post.mock.calls.at(-1)[2]
      await wrapper.setProps({ net: [2, 14, 99] })
      options.onError({ fish: '網袋滿了，先回部落問問看' })
      options.onFinish()
      await flushPromises()
      await pressSpace()

      // 99 是軟刪除（不在魚清單）：不算
      expect((await netArea(wrapper)).text()).toContain('網袋 2 / 3')
      await wrapper.setProps({ net: [2, 14, 1] })
      expect((await netArea(wrapper)).text()).toContain('網袋 3 / 3')
      expect(
        prompt(wrapper).get('[data-testid="cast-button"]').attributes('disabled')
      ).toBeDefined()
    })

    it('#243 放進被限流：顯示還要等幾秒，倒數期間「帶回去」停用（AC 6a）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      const event = {
        detail: { response: { status: 429, headers: { 'retry-after': '30' } } },
        preventDefault: vi.fn(),
      }
      inertia.handlers.filter((h) => h.name === 'invalid').forEach((h) => h.handler(event))
      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()

      expect(wrapper.get('[data-testid="beach-notice"]').text()).toBe(
        '送出太多次了，請等 30 秒再試'
      )
      expect(beachButton(wrapper, '帶回去').attributes('disabled')).toBeDefined()
      expect(beachButton(wrapper, '放回海裡').attributes('disabled')).toBeUndefined()
      expect(playerLine(wrapper)).toBe('這條要帶回去嗎？')
    })

    it('#247 放進被限流（確定沒放進）、重新取回的網袋多了這條（別的分頁放的）：不推測成功，自己不接「放進網袋了」（AC 6a）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({ net: [2] })
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      limitedBy(30)
      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()

      const reload = inertia.reload.mock.calls.at(-1)[0]
      expect(reload.only).toEqual(['net', 'collection'])
      await wrapper.setProps({ net: [2, 1] })
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()
      // 限流的倒數照樣顯示（再審第 1 項）；字跑完要快轉時間，倒數會結束，所以先看
      expect(beachNoticeOf(wrapper)).toBe('送出太多次了，請等 30 秒再試')
      await finishTyping()

      expect(playerLine(wrapper)).toBe('這條要帶回去嗎？')
      expect((await netArea(wrapper)).text()).toContain('網袋 2 / 3')
      expect(beachNoticeOf(wrapper)).not.toBe('不確定有沒有放進網袋，請看網袋的格數')
    })

    it('#243 放進被限流、重新取別的分頁已放滿：數字與「釣魚」按鈕依取回的清單（審查第 2 步 1）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({ net: [2] })
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      limitedBy(30)
      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()
      const reload = inertia.reload.mock.calls.at(-1)[0]
      await wrapper.setProps({ net: [2, 14, 99] })
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()
      expect(beachNoticeOf(wrapper)).toBe('送出太多次了，請等 30 秒再試')

      await wrapper.setProps({ net: [2, 14, 1] })
      expect((await netArea(wrapper)).text()).toContain('網袋 3 / 3')
      await closeNet(wrapper)
      // #293 「這條要帶回去嗎？」不再按空白鍵關掉：離開水邊再回來
      await reachBeach(null)
      await reachBeach('iratay')
      expect(
        prompt(wrapper).get('[data-testid="cast-button"]').attributes('disabled')
      ).toBeDefined()
    })

    it('#243 放回海裡被限流：重新取網袋，還在網袋就提示並倒數（審查第 2 步 1）', async () => {
      const wrapper = await mountPage({ net: [14, 2] })
      await atFishingSpot()

      await (await netArea(wrapper)).findAll('[data-testid="net-release"]')[1].trigger('click')
      limitedBy(20)
      inertia.delete.mock.calls.at(-1)[1].onFinish()
      await flushPromises()
      const reload = inertia.reload.mock.calls.at(-1)[0]
      expect(reload.only).toEqual(['net', 'collection'])
      await wrapper.setProps({ net: [2] })
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()

      expect((await netArea(wrapper)).text()).toContain('網袋 1 / 3')
      expect((await netArea(wrapper)).text()).toContain('送出太多次了，請等 20 秒再試')
    })

    it('#243 放回海裡被限流、重新取也失敗：資訊區「讀不到網袋，請稍後再試」，不顯示數字（審查第 2 步 1）', async () => {
      const wrapper = await mountPage({ net: [2] })
      await atFishingSpot()

      await (await netArea(wrapper)).get('[data-testid="net-release"]').trigger('click')
      limitedBy(30)
      inertia.delete.mock.calls.at(-1)[1].onFinish()
      await flushPromises()
      const reload = inertia.reload.mock.calls.at(-1)[0]
      expect(reload.only).toEqual(['net', 'collection'])
      reload.onFinish()
      await flushPromises()

      expect((await netArea(wrapper)).text()).toContain('讀不到網袋，請稍後再試')
      expect((await netArea(wrapper)).text()).not.toMatch(/\d \/ 3/)
      // 限流的倒數照樣顯示（再審第 1 項）
      expect((await netArea(wrapper)).text()).toContain('送出太多次了，請等 30 秒再試')
    })

    it('#243 放回海裡被限流、別的分頁已經放回那條：數字照取回的清單，限流倒數照樣顯示（再審第 1 項）', async () => {
      const wrapper = await mountPage({ net: [14, 2] })
      await atFishingSpot()

      await (await netArea(wrapper)).findAll('[data-testid="net-release"]')[1].trigger('click')
      limitedBy(20)
      inertia.delete.mock.calls.at(-1)[1].onFinish()
      await flushPromises()
      const reload = inertia.reload.mock.calls.at(-1)[0]
      await wrapper.setProps({ net: [14] })
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()

      expect((await netArea(wrapper)).text()).toContain('網袋 1 / 3')
      expect((await netArea(wrapper)).text()).toContain('送出太多次了，請等 20 秒再試')
    })

    it('#247 放進結果不知道（逾時，原本已有 1 格）：重新取網袋與圖鑑，照取回的格數顯示，另寫「不確定有沒有放進網袋，請看網袋的格數」；不接話、不自動重送（AC 6a、質疑 1）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({ net: [1], collection: [{ fish_id: 1, number: 1, my: {} }] })
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()

      const reload = inertia.reload.mock.calls.at(-1)[0]
      expect(reload.only).toEqual(['net', 'collection'])
      await wrapper.setProps({ net: [1, 1] })
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()
      await finishTyping()

      expect(playerLine(wrapper)).toBe('這條要帶回去嗎？')
      expect(beachNoticeOf(wrapper)).toBe('不確定有沒有放進網袋，請看網袋的格數')
      expect((await netArea(wrapper)).text()).toContain('網袋 2 / 3')
      expect(buttonTexts(wrapper)).toEqual(['帶回去', '放回海裡'])
      expect(inertia.post.mock.calls.filter(([url]) => url === '/island/net/1')).toHaveLength(1)
    })

    it('#247 放進結果不知道、取回的網袋沒有這條：也不斷定沒放進，寫「不確定有沒有放進網袋，請看網袋的格數」，按鈕還在（AC 6a）', async () => {
      fixRandom(0)
      const wrapper = await mountPage()
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()
      const reload = inertia.reload.mock.calls.at(-1)[0]
      reload.onSuccess()
      reload.onFinish()
      await flushPromises()
      await finishTyping()

      expect(playerLine(wrapper)).toBe('這條要帶回去嗎？')
      expect(beachNoticeOf(wrapper)).toBe('不確定有沒有放進網袋，請看網袋的格數')
      expect(buttonTexts(wrapper)).toEqual(['帶回去', '放回海裡'])
    })

    it('#243 放進結果不知道、重新取也失敗：資訊區「讀不到網袋，請稍後再試」，不顯示數字、不當成空袋，「釣魚」仍可按（AC 6a）', async () => {
      fixRandom(0)
      const wrapper = await mountPage({ net: [2, 14] })
      await reachBeach('iratay')
      await catchAndAsk()

      await beachButton(wrapper, '帶回去').trigger('click')
      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()
      inertia.reload.mock.calls.at(-1)[0].onFinish()
      await flushPromises()

      // #238 AC 3：右上網袋圖示不畫魚、角標不寫數字（不當成 0）
      const icon = wrapper.get('[data-testid="open-net"]')
      expect(icon.attributes('aria-label')).toBe('網袋，讀不到')
      expect(icon.findAll('[data-testid="net-icon-fish"]')).toHaveLength(0)
      expect(icon.find('[data-testid="net-badge"]').exists()).toBe(false)
      expect((await netArea(wrapper)).text()).toContain('讀不到網袋，請稍後再試')
      expect((await netArea(wrapper)).text()).not.toMatch(/\d \/ 3/)
      expect((await netArea(wrapper)).text()).not.toContain('網袋是空的')
      await closeNet(wrapper)

      // #293 「這條要帶回去嗎？」不再按空白鍵關掉：離開水邊再回來
      await reachBeach(null)
      await reachBeach('iratay')
      expect(dialog(wrapper).exists()).toBe(false)
      await holdBait()
      expect(
        prompt(wrapper).get('[data-testid="cast-button"]').attributes('disabled')
      ).toBeUndefined()
    })
    describe('#238 AC 5 數字跳動與帶回去的過場', () => {
      const netIcon = (wrapper) => wrapper.get('[data-testid="open-net"]')
      const netBadge = (wrapper) => wrapper.get('[data-testid="net-badge"]')
      const bookBadge = (wrapper) => wrapper.get('[data-testid="collection-badge"]')
      const flyer = (wrapper) => wrapper.find('[data-testid="net-flyer"]')
      /** 釣起魚A（編號 1）後按「帶回去」，伺服器確定放進：網袋變成 net、圖鑑變成 collection */
      const takeHome = async (wrapper, { net = [1], collection } = {}) => {
        await reachBeach('iratay')
        await catchAndAsk()
        await beachButton(wrapper, '帶回去').trigger('click')
        const options = inertia.post.mock.calls.at(-1)[2]
        await wrapper.setProps(collection ? { net, collection } : { net })
        options.onSuccess()
        options.onFinish()
        await flushPromises()
      }
      const arrive = async (wrapper) => {
        await flyer(wrapper).trigger('animationend')
        await flushPromises()
      }

      it('剛載入不跳動', async () => {
        const wrapper = await mountPage({ net: [1], collection: COLLECTION_A_B })

        expect(netBadge(wrapper).attributes('data-bumping')).toBeUndefined()
        expect(bookBadge(wrapper).attributes('data-bumping')).toBeUndefined()
        expect(netIcon(wrapper).attributes('data-wobbling')).toBeUndefined()
      })

      it('確定放進：魚的照片飛向網袋，飛行中角標停在舊值；到達後換成新格數、角標跳一下、網袋晃一下', async () => {
        fixRandom(0)
        const wrapper = await mountPage()

        await takeHome(wrapper)

        expect(flyer(wrapper).exists()).toBe(true)
        expect(flyer(wrapper).attributes('src')).toBe(ISLAND_FISH[0].image_url)
        expect(netBadge(wrapper).text()).toBe('0/3')
        expect(netIcon(wrapper).findAll('[data-testid="net-icon-fish"]')).toHaveLength(0)

        await arrive(wrapper)

        expect(flyer(wrapper).exists()).toBe(false)
        expect(netBadge(wrapper).text()).toBe('1/3')
        expect(netIcon(wrapper).attributes('aria-label')).toBe('網袋，1 格')
        expect(netIcon(wrapper).findAll('[data-testid="net-icon-fish"]')).toHaveLength(1)
        expect(netBadge(wrapper).attributes('data-bumping')).toBe('true')
        expect(netIcon(wrapper).attributes('data-wobbling')).toBe('true')
      })

      it('同一次帶回去讓圖鑑條數變多：圖鑑角標在回應回來時立刻換並跳，不等照片', async () => {
        fixRandom(0)
        const wrapper = await mountPage()

        await takeHome(wrapper, { collection: [{ fish_id: 1, number: 1, my: {} }] })

        expect(flyer(wrapper).exists()).toBe(true)
        expect(bookBadge(wrapper).text()).toBe('1')
        expect(bookBadge(wrapper).attributes('data-bumping')).toBe('true')
      })

      it('飛行中網袋又變動：不排隊，到達時直接換成那時的格數', async () => {
        fixRandom(0)
        const wrapper = await mountPage()
        await takeHome(wrapper)

        await wrapper.setProps({ net: [1, 2] })
        expect(netBadge(wrapper).text()).toBe('0/3')

        await arrive(wrapper)
        expect(netBadge(wrapper).text()).toBe('2/3')
      })

      it('網袋視窗永遠看實際的網袋：飛行中打開就是新的格數', async () => {
        fixRandom(0)
        const wrapper = await mountPage()
        await takeHome(wrapper)

        await netIcon(wrapper).trigger('click')

        expect(wrapper.get('[data-testid="net"]').text()).toContain('網袋 1 / 3')
      })

      it('確定沒放進（被拒）：不飛，數字照實際', async () => {
        fixRandom(0)
        const wrapper = await mountPage()
        await reachBeach('iratay')
        await catchAndAsk()

        await beachButton(wrapper, '帶回去').trigger('click')
        const options = inertia.post.mock.calls.at(-1)[2]
        options.onError({ fish: '網袋滿了，先回部落問問看' })
        options.onFinish()
        await flushPromises()

        expect(flyer(wrapper).exists()).toBe(false)
        expect(netBadge(wrapper).text()).toBe('0/3')
      })

      it('結果不知道：不飛，照重新取回的網袋顯示（變了也跳一下）', async () => {
        fixRandom(0)
        const wrapper = await mountPage()
        await reachBeach('iratay')
        await catchAndAsk()

        await beachButton(wrapper, '帶回去').trigger('click')
        inertia.post.mock.calls.at(-1)[2].onFinish()
        await flushPromises()
        await wrapper.setProps({ net: [1] })
        inertia.reload.mock.calls.at(-1)[0].onSuccess?.()
        inertia.reload.mock.calls.at(-1)[0].onFinish()
        await flushPromises()

        expect(flyer(wrapper).exists()).toBe(false)
        expect(netBadge(wrapper).text()).toBe('1/3')
        expect(netBadge(wrapper).attributes('data-bumping')).toBe('true')
      })

      it('放回海裡讓格數變少：角標跳一下、網袋晃一下，不飛照片', async () => {
        const wrapper = await mountPage({ net: [1, 2] })
        await atFishingSpot()
        await netIcon(wrapper).trigger('click')

        await wrapper.findAll('[data-testid="net-release"]')[0].trigger('click')
        const options = inertia.delete.mock.calls.at(-1)[1]
        await wrapper.setProps({ net: [2] })
        options.onSuccess()
        options.onFinish()
        await flushPromises()

        expect(flyer(wrapper).exists()).toBe(false)
        expect(netBadge(wrapper).text()).toBe('1/3')
        expect(netBadge(wrapper).attributes('data-bumping')).toBe('true')
        expect(netIcon(wrapper).attributes('data-wobbling')).toBe('true')
      })

      it('網袋從讀不到變成讀得到：不跳動', async () => {
        fixRandom(0)
        const wrapper = await mountPage({ net: [2] })
        await reachBeach('iratay')
        await catchAndAsk()
        await beachButton(wrapper, '帶回去').trigger('click')
        inertia.post.mock.calls.at(-1)[2].onFinish()
        await flushPromises()
        inertia.reload.mock.calls.at(-1)[0].onFinish()
        await flushPromises()
        expect(netIcon(wrapper).attributes('aria-label')).toBe('網袋，讀不到')

        // 再按一次「帶回去」確定放進：飛完換成讀得到的格數，但改變前是讀不到，不跳
        await beachButton(wrapper, '帶回去').trigger('click')
        const options = inertia.post.mock.calls.at(-1)[2]
        await wrapper.setProps({ net: [2, 1] })
        options.onSuccess()
        options.onFinish()
        await flushPromises()
        await arrive(wrapper)

        expect(netBadge(wrapper).text()).toBe('2/3')
        expect(netBadge(wrapper).attributes('data-bumping')).toBeUndefined()
      })

      it('減少動態效果：不飛、不跳、不晃，數字直接換', async () => {
        vi.stubGlobal('matchMedia', (query) => ({
          matches: query === '(prefers-reduced-motion: reduce)',
        }))
        fixRandom(0)
        const wrapper = await mountPage()

        await takeHome(wrapper, { collection: [{ fish_id: 1, number: 1, my: {} }] })

        expect(flyer(wrapper).exists()).toBe(false)
        expect(netBadge(wrapper).text()).toBe('1/3')
        expect(netBadge(wrapper).attributes('data-bumping')).toBeUndefined()
        expect(netIcon(wrapper).attributes('data-wobbling')).toBeUndefined()
        expect(bookBadge(wrapper).attributes('data-bumping')).toBeUndefined()
      })
    })
  })
  describe('#232 記錄視窗與圖鑑', () => {
    const QUESTIONS = (answers = {}) => [
      { key: 'name', options: ['魚K', 'kakan'], my_answer: answers.name ?? null },
      {
        key: 'food_category',
        options: ['oyod', 'rahet'],
        my_answer: answers.food_category ?? null,
      },
      {
        key: 'processing_method',
        options: ['去魚鱗', '我不知道'],
        my_answer: answers.processing_method ?? null,
      },
    ]
    /** 最近一次 partial reload 回來：換成 questions，再呼叫 onSuccess */
    const answerReload = async (wrapper, questions) => {
      const options = inertia.reload.mock.calls.at(-1)[0]
      await wrapper.setProps({ record_questions: questions })
      options.onSuccess?.()
      options.onFinish?.()
      await flushPromises()
    }
    /** 從圖鑑打開第一張照片那條魚的記錄 */
    const recordFromCollection = (wrapper) => editFromCollection(wrapper, 0)
    /** #247 圖鑑裡有魚K（編號 1），從圖鑑打開它的記錄視窗並載入記錄 */
    const IN_COLLECTION = { collection: [{ fish_id: 1, number: 1, my: {} }] }
    const recordFromBook = async (wrapper, answers = {}) => {
      await recordFromCollection(wrapper)
      await answerReload(wrapper, QUESTIONS(answers))
    }
    const panel = (wrapper) => wrapper.find('[data-testid="record-panel"]')
    const panelButton = (wrapper, label) =>
      panel(wrapper)
        .findAll('button')
        .find((b) => b.text().replace(/[›✎✓]/g, '').trim() === label)

    const question = (wrapper) => panel(wrapper).get('[data-testid="record-question"]').text()
    const progress = (wrapper) => panel(wrapper).get('[data-testid="record-progress"]').text()
    const foggedPieces = (wrapper) =>
      panel(wrapper)
        .findAll('[data-testid="photo-fog"]')
        .map((fog) => fog.attributes('data-piece'))
    const optionLabels = (wrapper) =>
      panel(wrapper)
        .findAll('[data-testid="option"]')
        .map((o) => o.text().replace(/[›✎]/g, '').trim())
    /** 最近一次送出成功：換成新的記錄（同 Inertia：資料先更新、再呼叫 onSuccess） */
    const sendSucceeds = async (wrapper, questions, props = {}) => {
      const pending = inertia.formPosts.at(-1)
      await wrapper.setProps({ record_questions: questions, ...props })
      pending.options.onSuccess()
      await flushPromises()
    }
    /** 三題都在圖鑑那條魚（編號 1）回到圖鑑時看到的細節 */
    const detailShown = (wrapper) => wrapper.find('[data-testid="collection-detail"]')

    describe('#239 一次一題（AC 1）', () => {
      it('打開記錄：照片拼圖三塊都蓋霧、進度第 1 條・記到 yayo（椰油）・1／3、第一題問叫法、只列選項與「先跳過」', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)

        expect(foggedPieces(wrapper)).toEqual(['name', 'food_category', 'processing_method'])
        expect(progress(wrapper)).toBe('第 1 條・記到 yayo（椰油）・1／3')
        expect(question(wrapper)).toBe('這條魚叫什麼名字？')
        expect(optionLabels(wrapper)).toEqual(['魚K', 'kakan', '都不對，我來補充'])
        expect(panelButton(wrapper, '先跳過')).toBeDefined()
        expect(panel(wrapper).findAll('[role="tab"]')).toHaveLength(0)
        expect(panel(wrapper).text()).not.toContain('多數')
        expect(panel(wrapper).text()).not.toContain('人')
      })

      it('由上往下是照片拼圖 → 進度列 → 問句（review 第 1 項）', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)
        const [photo, bar, line] = [
          '[data-testid="photo-frame"]',
          '[data-testid="record-progress"]',
          '[data-testid="record-question"]',
        ].map((selector) => panel(wrapper).get(selector).element)

        expect(photo.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
        expect(bar.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      })

      it('找不到圖鑑編號（送出後重新拿到的圖鑑沒有這條魚）：進度列不寫「第 N 條・」（review 第 2 項）', async () => {
        const wrapper = await mountPage({
          collection: [
            { fish_id: 1, number: 1, my: {} },
            { fish_id: 2, number: 2, my: {} },
          ],
        })
        await recordFromBook(wrapper)
        await panelButton(wrapper, '魚K').trigger('click')

        await sendSucceeds(wrapper, QUESTIONS({ name: '魚K' }), {
          collection: [{ fish_id: 2, number: 2, my: {} }],
        })

        expect(progress(wrapper)).toBe('記到 yayo（椰油）・2／3')
      })

      it('拼圖揭開與否看自己部落這一題有沒有寫：「我不知道」算有寫、空字串算沒寫', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper, { food_category: '', processing_method: '我不知道' })

        expect(foggedPieces(wrapper)).toEqual(['name', 'food_category'])
      })

      it('記錄還沒載入完成：問句的位置寫「載入中…」', async () => {
        const wrapper = await mountPage(IN_COLLECTION)

        await recordFromCollection(wrapper)

        expect(question(wrapper)).toBe('載入中…')
      })

      it('#247 記錄視窗沒有「收進圖鑑」按鈕與它的提示（在 among 答過的魚也沒有）', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper, { name: 'kakan' })

        expect(panelButton(wrapper, '收進圖鑑')).toBeUndefined()
        expect(panel(wrapper).text()).not.toContain('收進圖鑑')
      })
    })

    describe('#239 答了就下一題（AC 2）', () => {
      it('點選項送出這一題（記到自己的部落、寫入後重新拿記錄等資料），成功後那塊揭開、換問「這條魚適合誰吃？」', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)

        await panelButton(wrapper, '魚K').trigger('click')

        expect(inertia.formPosts.at(-1)).toMatchObject({
          url: '/island/tribes/yayo/fish/1/answers',
          question: 'name',
          value: '魚K',
        })
        expect(inertia.formPosts.at(-1).options.only).toEqual([
          'record_questions',
          'island_fish',
          'fish_speech',
          'collection',
        ])
        expect(question(wrapper)).toBe('這條魚叫什麼名字？')

        await sendSucceeds(wrapper, QUESTIONS({ name: '魚K' }))

        expect(question(wrapper)).toBe('這條魚適合誰吃？')
        expect(progress(wrapper)).toBe('第 1 條・記到 yayo（椰油）・2／3')
        expect(foggedPieces(wrapper)).toEqual(['food_category', 'processing_method'])
        expect(optionLabels(wrapper)).toEqual(['oyod', 'rahet'])
        expect(inertia.post).not.toHaveBeenCalled()
      })

      it('第三題問「吃之前，魚鱗要怎麼處理？」', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)

        await panelButton(wrapper, '先跳過').trigger('click')
        await panelButton(wrapper, '先跳過').trigger('click')

        expect(question(wrapper)).toBe('吃之前，魚鱗要怎麼處理？')
        expect(progress(wrapper)).toBe('第 1 條・記到 yayo（椰油）・3／3')
      })

      it('送出中選項與「先跳過」都停用', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)

        await panelButton(wrapper, '魚K').trigger('click')

        expect(panelButton(wrapper, 'kakan').attributes('disabled')).toBeDefined()
        expect(panelButton(wrapper, '先跳過').attributes('disabled')).toBeDefined()
      })

      it('送出被限流：留在同一題，顯示倒數', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)

        await panelButton(wrapper, '魚K').trigger('click')
        limitedBy(30)
        await flushPromises()

        expect(question(wrapper)).toBe('這條魚叫什麼名字？')
        expect(panel(wrapper).text()).toContain('送出太多次了，請等 30 秒再試')
      })

      it('「先跳過」不送出，那塊維持霧，換下一題', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)

        await panelButton(wrapper, '先跳過').trigger('click')

        expect(inertia.formPosts).toHaveLength(0)
        expect(question(wrapper)).toBe('這條魚適合誰吃？')
        expect(foggedPieces(wrapper)).toEqual(['name', 'food_category', 'processing_method'])
      })

      it('打補充叫法時沒有「先跳過」，按「取消」回到選項才出現（質疑 1）', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)

        await panelButton(wrapper, '都不對，我來補充').trigger('click')
        expect(panelButton(wrapper, '先跳過')).toBeUndefined()

        await panelButton(wrapper, '取消').trigger('click')
        expect(panelButton(wrapper, '先跳過')).toBeDefined()
      })

      it('送出補充的叫法：成功後換下一題', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)
        await panelButton(wrapper, '都不對，我來補充').trigger('click')
        await panel(wrapper).get('input').setValue('ilek')

        await panel(wrapper).get('form').trigger('submit')

        expect(inertia.formPosts.at(-1)).toMatchObject({ question: 'name', value: 'ilek' })
        await sendSucceeds(wrapper, QUESTIONS({ name: 'ilek' }))
        expect(question(wrapper)).toBe('這條魚適合誰吃？')
      })
    })

    describe('#239 寫過的題目（AC 3）', () => {
      it('問句下面寫「上次你說：kakan」，那個選項有橘框，「先跳過」換成「不改」', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper, { name: 'kakan' })

        expect(panel(wrapper).get('[data-testid="record-previous"]').text()).toBe('上次你說：kakan')
        expect(panel(wrapper).find('[aria-pressed="true"]').text()).toContain('kakan')
        expect(panelButton(wrapper, '不改')).toBeDefined()
        expect(panelButton(wrapper, '先跳過')).toBeUndefined()
      })

      it('沒寫過的題目沒有「上次你說」', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)

        expect(panel(wrapper).find('[data-testid="record-previous"]').exists()).toBe(false)
      })

      it('按「不改」或點跟上次相同的選項：不送出，換下一題', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper, { name: 'kakan', food_category: 'oyod' })

        await panelButton(wrapper, '不改').trigger('click')
        expect(question(wrapper)).toBe('這條魚適合誰吃？')
        await panelButton(wrapper, 'oyod').trigger('click')

        expect(inertia.formPosts).toHaveLength(0)
        expect(question(wrapper)).toBe('吃之前，魚鱗要怎麼處理？')
      })

      it('點別的選項：送出改成新的答案', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper, { name: 'kakan' })

        await panelButton(wrapper, '魚K').trigger('click')

        expect(inertia.formPosts.at(-1)).toMatchObject({ question: 'name', value: '魚K' })
      })

      it('自己補充的叫法（不在選項裡）：照樣寫「上次你說」，沒有選項有橘框', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper, { name: 'ilek' })

        expect(panel(wrapper).get('[data-testid="record-previous"]').text()).toBe('上次你說：ilek')
        expect(panel(wrapper).find('[aria-pressed="true"]').exists()).toBe(false)
      })
    })

    describe('#239 記好了（AC 4）', () => {
      it('三題都寫：「記好了！」、三行摘要、「這條魚拼完整了。」', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        const all = { name: '魚K', food_category: 'oyod', processing_method: '我不知道' }
        await recordFromBook(wrapper, all)

        for (let i = 0; i < 3; i += 1) await panelButton(wrapper, '不改').trigger('click')

        expect(question(wrapper)).toBe('記好了！')
        expect(panel(wrapper).get('[data-testid="record-summary"]').text()).toBe(
          '叫法魚K分類oyod處理我不知道'
        )
        expect(panel(wrapper).get('[data-testid="record-result"]').text()).toBe('這條魚拼完整了。')
        expect(foggedPieces(wrapper)).toEqual([])
      })

      it('有沒寫的：沒寫的寫「還沒寫」，「還有 2 題沒寫，之後可以在圖鑑再寫。」（我不知道算有寫）', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper, { processing_method: '我不知道' })

        await panelButton(wrapper, '先跳過').trigger('click')
        await panelButton(wrapper, '先跳過').trigger('click')
        await panelButton(wrapper, '不改').trigger('click')

        expect(panel(wrapper).get('[data-testid="record-summary"]').text()).toBe(
          '叫法還沒寫分類還沒寫處理我不知道'
        )
        expect(panel(wrapper).get('[data-testid="record-result"]').text()).toBe(
          '還有 2 題沒寫，之後可以在圖鑑再寫。'
        )
      })

      it('結尾的「好了」關掉視窗', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)
        for (let i = 0; i < 3; i += 1) await panelButton(wrapper, '先跳過').trigger('click')

        await panelButton(wrapper, '好了').trigger('click')

        expect(panel(wrapper).exists()).toBe(false)
      })
    })

    describe('#239 關掉後回到原本的地方（AC 5）', () => {
      it('從圖鑑打開：結尾按「好了」回到圖鑑、顯示那條魚的細節', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)
        for (let i = 0; i < 3; i += 1) await panelButton(wrapper, '先跳過').trigger('click')

        await panelButton(wrapper, '好了').trigger('click')

        expect(detailShown(wrapper).exists()).toBe(true)
        expect(detailShown(wrapper).text()).toContain('第 1 條')
      })

      it('中途按「✕」（關閉）：關掉記錄，一題都沒送出也回到那條魚的細節', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)

        await panel(wrapper).get('button[aria-label="關閉"]').trigger('click')

        expect(panel(wrapper).exists()).toBe(false)
        expect(detailShown(wrapper).exists()).toBe(true)
      })

      it('中途按 Esc：關掉記錄，回到那條魚的細節', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)

        await panel(wrapper).trigger('keydown', { key: 'Escape' })

        expect(panel(wrapper).exists()).toBe(false)
        expect(detailShown(wrapper).exists()).toBe(true)
      })

      it('送出後重新拿到的圖鑑寫了那一題：回到細節看到的是新的', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)
        await panelButton(wrapper, '魚K').trigger('click')
        await sendSucceeds(wrapper, QUESTIONS({ name: '魚K' }), {
          collection: [{ fish_id: 1, number: 1, my: { name: '魚K' } }],
        })

        await panel(wrapper).get('button[aria-label="關閉"]').trigger('click')

        expect(detailShown(wrapper).text()).toContain('魚K')
      })

      it('送出後重新拿到的圖鑑沒有那條魚：關掉後回到圖鑑格子（質疑 2）', async () => {
        const wrapper = await mountPage({
          collection: [
            { fish_id: 1, number: 1, my: {} },
            { fish_id: 2, number: 2, my: {} },
          ],
        })
        await recordFromBook(wrapper)
        await panelButton(wrapper, '魚K').trigger('click')
        await sendSucceeds(wrapper, QUESTIONS({ name: '魚K' }), {
          collection: [{ fish_id: 2, number: 2, my: {} }],
        })

        await panel(wrapper).get('button[aria-label="關閉"]').trigger('click')

        expect(wrapper.find('[data-testid="collection"]').exists()).toBe(true)
        expect(detailShown(wrapper).exists()).toBe(false)
      })

      it('從地圖右上打開圖鑑：照樣先看格子（不沿用上次回到的那條魚）', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)
        await panel(wrapper).get('button[aria-label="關閉"]').trigger('click')
        const book = () => wrapper.get('[data-testid="collection"]')
        await book().trigger('keydown', { key: 'Escape' })
        await flushPromises()
        await book().trigger('keydown', { key: 'Escape' })
        expect(wrapper.find('[data-testid="collection"]').exists()).toBe(false)

        await wrapper.get('[data-testid="open-collection"]').trigger('click')

        expect(detailShown(wrapper).exists()).toBe(false)
      })

      it('送出中：「✕」停用、按 Esc 也不關；送出成功後才能關', async () => {
        const wrapper = await mountPage(IN_COLLECTION)
        await recordFromBook(wrapper)
        await panelButton(wrapper, '魚K').trigger('click')

        const close = () => panel(wrapper).get('button[aria-label="關閉"]')
        expect(close().attributes('disabled')).toBeDefined()
        await panel(wrapper).trigger('keydown', { key: 'Escape' })
        expect(panel(wrapper).exists()).toBe(true)

        await sendSucceeds(wrapper, QUESTIONS({ name: '魚K' }))
        expect(close().attributes('disabled')).toBeUndefined()
        await close().trigger('click')
        expect(panel(wrapper).exists()).toBe(false)
      })
    })

    it('寫入後重新拿到的魚資料（照片）直接用在網袋與圖鑑，不用重新整理（review 第 2 項）', async () => {
      const wrapper = await mountPage({ net: [2], collection: [{ fish_id: 2, number: 1, my: {} }] })

      await wrapper.setProps({
        island_fish: ISLAND_FISH.map((fish) =>
          fish.id === 2 ? { ...fish, image_url: '/a2.jpg' } : fish
        ),
      })
      await wrapper.get('[data-testid="open-net"]').trigger('click')
      expect(wrapper.get('[data-testid="net-fish"] img').attributes('src')).toBe('/a2.jpg')

      await wrapper.get('[data-testid="open-collection"]').trigger('click')
      expect(wrapper.get('[data-testid="collection-item"] img').attributes('src')).toBe('/a2.jpg')
    })

    describe('我的圖鑑', () => {
      const COLLECTION = [
        {
          fish_id: 14,
          number: 1,
          my: { name: null, food_category: 'rahet', processing_method: null },
        },
        {
          fish_id: 2,
          number: 2,
          my: { name: 'arayo', food_category: 'oyod', processing_method: '去魚鱗' },
        },
      ]
      const book = (wrapper) => wrapper.find('[data-testid="collection"]')

      const detail = (wrapper) => book(wrapper).find('[data-testid="collection-detail"]')

      it('按鈕寫已收集幾條；打開後「已收集 X 條」，依編號列第 N 條與照片；細節裡是自己記的三題（沒記寫「還沒記」）', async () => {
        const wrapper = await mountPage({ collection: COLLECTION })

        await wrapper.get('[data-testid="open-collection"]').trigger('click')

        expect(book(wrapper).text()).toContain('已收集 2 條')
        const items = book(wrapper).findAll('[data-testid="collection-item"]')
        expect(items.map((item) => item.get('img').attributes('src'))).toEqual(['/b.jpg', '/a.jpg'])
        expect(accessibleName(items[0])).toBe('第 1 條，牠叫什麼？')
        await items[0].trigger('click')
        expect(detail(wrapper).text()).toContain('叫法還沒記')
        expect(detail(wrapper).text()).toContain('分類rahet')
        await detail(wrapper).get('[data-testid="detail-next"]').trigger('click')
        expect(detail(wrapper).text()).toContain('處理去魚鱗')
      })

      describe('#247 寫好與還沒寫（AC 10）', () => {
        // 魚K 三題都空、魚A 只答一題、無名魚只有空字串
        const MIXED = [
          {
            fish_id: 1,
            number: 1,
            my: { name: null, food_category: null, processing_method: null },
          },
          {
            fish_id: 2,
            number: 2,
            my: { name: null, food_category: 'oyod', processing_method: null },
          },
          { fish_id: 14, number: 3, my: { name: '', food_category: '', processing_method: '' } },
        ]
        const openBook = async (collection) => {
          const wrapper = await mountPage({ collection })
          await wrapper.get('[data-testid="open-collection"]').trigger('click')
          return wrapper
        }
        const items = (wrapper) => book(wrapper).findAll('[data-testid="collection-item"]')
        /** 點第 index 張照片，回傳細節 */
        const openDetail = async (wrapper, index) => {
          await items(wrapper)[index].trigger('click')
          return detail(wrapper)
        }
        const editButton = (wrapper) => detail(wrapper).get('[data-testid="collection-edit"]')

        // #254 規格修訂 1：三題都有寫才算完成；選「我不知道」也算有寫
        const COMPLETE_K = {
          fish_id: 1,
          number: 1,
          my: { name: 'arayo', food_category: 'oyod', processing_method: '我不知道' },
        }

        it('#254 標題「已收集 N 條・完成 M 條」：三題都有寫才算完成（「我不知道」算有寫），只答一題、空字串不算', async () => {
          const wrapper = await openBook([COMPLETE_K, MIXED[1], MIXED[2]])

          expect(book(wrapper).get('[data-testid=\"collection-summary\"]').text()).toBe(
            'yayo（椰油）・已收集 3 條・完成 1 條'
          )
        })

        it('圖鑑沒有魚：「已收集 0 條・完成 0 條」', async () => {
          const wrapper = await openBook([])

          expect(book(wrapper).get('[data-testid=\"collection-summary\"]').text()).toBe(
            'yayo（椰油）・已收集 0 條・完成 0 條'
          )
        })

        it('魚清單裡找不到的（軟刪除）不算進已收集與完成', async () => {
          const wrapper = await openBook([
            COMPLETE_K,
            MIXED[1],
            MIXED[2],
            {
              fish_id: 99,
              number: 4,
              my: { name: 'x', food_category: 'oyod', processing_method: '去魚鱗' },
            },
          ])

          expect(book(wrapper).get('[data-testid=\"collection-summary\"]').text()).toBe(
            'yayo（椰油）・已收集 3 條・完成 1 條'
          )
        })

        it('寫好的（至少一題）：細節第 N 條、三題（沒答寫「還沒記」）、按鈕只有鉛筆 ✏️、名稱「改我的說法」（規格修訂 3）', async () => {
          const wrapper = await openBook(MIXED)
          const card = await openDetail(wrapper, 1)

          expect(card.text()).toContain('第 2 條')
          expect(card.text()).toContain('分類oyod')
          expect(card.text()).toContain('叫法還沒記')
          expect(accessibleName(editButton(wrapper))).toBe('改我的說法')
          expect(editButton(wrapper).text()).toBe('✏️')
        })

        it('還沒寫的（三題都空、只有空字串）：格子照片灰階；細節三題寫「還沒寫」、按鈕「寫我的說法」', async () => {
          const wrapper = await openBook(MIXED)

          for (const index of [0, 2]) {
            const card = await openDetail(wrapper, index)
            expect(card.text()).toContain('叫法還沒寫')
            expect(card.text()).toContain('分類還沒寫')
            expect(card.text()).toContain('處理還沒寫')
            expect(card.text()).not.toContain('還沒記')
            expect(accessibleName(editButton(wrapper))).toBe('寫我的說法')
            await card.get('[data-testid="detail-back"]').trigger('click')
          }
        })

        it('「寫我的說法」打開那條魚的記錄視窗', async () => {
          const wrapper = await openBook(MIXED)

          await openDetail(wrapper, 0)
          await editButton(wrapper).trigger('click')

          expect(inertia.reload).toHaveBeenLastCalledWith(
            expect.objectContaining({ data: { record_fish: 1 } })
          )
          expect(wrapper.find('[data-testid="record-panel"]').exists()).toBe(true)
        })

        it('寫完重新取回的圖鑑有答：再打開時那張變成寫好；三題都寫時算進完成', async () => {
          const wrapper = await openBook(MIXED)
          await wrapper.setProps({
            collection: [
              {
                ...MIXED[0],
                my: { name: 'arayo', food_category: 'oyod', processing_method: '去魚鱗' },
              },
              MIXED[1],
              MIXED[2],
            ],
          })

          expect(book(wrapper).get('[data-testid=\"collection-summary\"]').text()).toBe(
            'yayo（椰油）・已收集 3 條・完成 1 條'
          )
          await openDetail(wrapper, 0)
          expect(accessibleName(editButton(wrapper))).toBe('改我的說法')
        })
      })

      it('圖鑑是空的：「還沒有魚，去海邊找一條」', async () => {
        const wrapper = await mountPage()

        await wrapper.get('[data-testid="open-collection"]').trigger('click')

        expect(book(wrapper).text()).toContain('已收集 0 條')
        expect(book(wrapper).text()).toContain('還沒有魚，去海邊找一條')
      })

      it('「改我的說法」載入那條魚的記錄並打開記錄視窗', async () => {
        const wrapper = await mountPage({ collection: COLLECTION })
        await wrapper.get('[data-testid="open-collection"]').trigger('click')

        await book(wrapper).findAll('[data-testid="collection-item"]')[1].trigger('click')
        await detail(wrapper).get('[data-testid="collection-edit"]').trigger('click')

        expect(inertia.reload).toHaveBeenLastCalledWith(
          expect.objectContaining({ data: { record_fish: 2 } })
        )
        expect(panel(wrapper).exists()).toBe(true)
      })

      it('右上角「✕」（名稱「關閉」）關掉圖鑑', async () => {
        const wrapper = await mountPage({ collection: COLLECTION })
        await wrapper.get('[data-testid="open-collection"]').trigger('click')
        const close = book(wrapper)
          .findAll('button')
          .find((b) => accessibleName(b) === '關閉')

        expect(close.text()).toBe('✕')
        await close.trigger('click')

        expect(book(wrapper).exists()).toBe(false)
      })

      describe('#254 照片格子與一條魚的細節', () => {
        // 60 字、沒有空格的叫法（叫法上限 FishTribeResponse::NAME_MAX_LENGTH）
        const LONG_NAME = 'kakan'.repeat(12)
        // 編號 2 的魚（99）在魚清單裡找不到：列出 3 張，編號是 1、3、4
        const GAPPED = [
          {
            fish_id: 1,
            number: 1,
            my: {
              name: LONG_NAME,
              food_category: 'kakanen no rarakeh',
              processing_method: '不去魚鱗',
            },
          },
          {
            fish_id: 99,
            number: 2,
            my: { name: 'x', food_category: null, processing_method: null },
          },
          {
            fish_id: 2,
            number: 3,
            my: { name: null, food_category: null, processing_method: null },
          },
          {
            fish_id: 14,
            number: 4,
            my: { name: null, food_category: 'oyod', processing_method: null },
          },
        ]
        const openBook = async (collection = GAPPED) => {
          const wrapper = await mountPage({ collection })
          await wrapper.get('[data-testid="open-collection"]').trigger('click')
          return wrapper
        }
        const items = (wrapper) => book(wrapper).findAll('[data-testid="collection-item"]')
        const openDetail = async (wrapper, index) => {
          await items(wrapper)[index].trigger('click')
          return detail(wrapper)
        }
        const navButton = (wrapper, side) => detail(wrapper).get(`[data-testid="detail-${side}"]`)
        const position = (wrapper) => detail(wrapper).get('[data-testid="detail-position"]').text()
        const shownNumber = (wrapper) => detail(wrapper).get('[data-testid="detail-number"]').text()
        const photo = (wrapper) => detail(wrapper).get('[data-testid="detail-photo"]')
        /** 在細節的照片上從 (200, 100) 滑 dx、dy */
        const swipe = async (wrapper, { dx, dy = 0 }) => {
          await photo(wrapper).trigger('pointerdown', { pointerId: 1, clientX: 200, clientY: 100 })
          await photo(wrapper).trigger('pointerup', {
            pointerId: 1,
            clientX: 200 + dx,
            clientY: 100 + dy,
          })
        }
        /** jsdom 不捲動：讓元素的 scrollTop 可以讀寫，從 top 開始 */
        const scrollable = (element, top) =>
          Object.defineProperty(element, 'scrollTop', {
            configurable: true,
            writable: true,
            value: top,
          })
        const gridScroll = (wrapper) => book(wrapper).get('[data-testid="collection-scroll"]')

        describe('照片格子（AC 1、2）', () => {
          // 叫法、分類、處理各寫到哪：缺分類、缺分類、缺叫法（處理選「我不知道」算有寫）、完成
          const STAGES = [
            {
              fish_id: 1,
              number: 1,
              my: { name: 'arayo', food_category: null, processing_method: null },
            },
            {
              fish_id: 2,
              number: 3,
              my: { name: 'arayo', food_category: '', processing_method: null },
            },
            {
              fish_id: 14,
              number: 4,
              my: { name: null, food_category: 'oyod', processing_method: '我不知道' },
            },
          ]
          const nameplate = (item) => item.get('[data-testid="collection-nameplate"]')
          const fogged = (item) =>
            item.findAll('[data-testid="photo-fog"]').map((fog) => fog.attributes('data-piece'))

          it('依編號列照片（一律彩色，格子上不寫「第 N 條」）；魚清單裡找不到的不列', async () => {
            const wrapper = await openBook()

            expect(items(wrapper).map((item) => item.get('img').attributes('src'))).toEqual([
              '/k.jpg',
              '/a.jpg',
              '/b.jpg',
            ])
            items(wrapper).forEach((item) => {
              expect(item.get('img').classes()).not.toContain('grayscale')
              expect(item.text()).not.toContain('第')
              expect(item.text()).not.toContain('＋')
            })
          })

          it('名牌：三題都寫是叫法；沒寫完照叫法→分類→處理提醒第一個沒寫的，一次一項', async () => {
            const wrapper = await openBook([...STAGES, { ...GAPPED[0], fish_id: 99 }])
            const done = await openBook([GAPPED[0]])

            expect(items(wrapper).map((item) => nameplate(item).text())).toEqual([
              '適合誰吃？',
              '適合誰吃？',
              '牠叫什麼？',
            ])
            expect(nameplate(items(done)[0]).text()).toBe(LONG_NAME)
          })

          it('名牌提醒「魚鱗怎麼處理？」：叫法、分類都寫了、處理沒寫', async () => {
            const wrapper = await openBook([
              {
                fish_id: 2,
                number: 1,
                my: { name: 'arayo', food_category: 'oyod', processing_method: '' },
              },
            ])

            expect(nameplate(items(wrapper)[0]).text()).toBe('魚鱗怎麼處理？')
          })

          it('拼圖三塊：左叫法、中分類、右處理，有寫的那塊揭開、沒寫的蓋霧；完成的整張不蓋', async () => {
            const wrapper = await openBook([...STAGES, { ...GAPPED[0], fish_id: 99 }])
            const done = await openBook([GAPPED[0]])

            expect(items(wrapper).map(fogged)).toEqual([
              ['food_category', 'processing_method'],
              ['food_category', 'processing_method'],
              ['name'],
            ])
            expect(fogged(items(done)[0])).toEqual([])
          })

          it('每張照片是一顆按鈕，名稱「第 N 條，<叫法>」，沒完成的是「第 N 條，<名牌上的問句>」', async () => {
            const wrapper = await openBook(STAGES)
            const done = await openBook([GAPPED[0]])

            expect(items(wrapper).map((item) => item.element.tagName)).toEqual([
              'BUTTON',
              'BUTTON',
              'BUTTON',
            ])
            expect(items(wrapper).map(accessibleName)).toEqual([
              '第 1 條，適合誰吃？',
              '第 3 條，適合誰吃？',
              '第 4 條，牠叫什麼？',
            ])
            expect(accessibleName(items(done)[0])).toBe(`第 1 條，${LONG_NAME}`)
          })

          it('#263 叫法、分類選「我不知道」算有寫；完成且叫法是「我不知道」時名牌與按鈕寫「不知道叫什麼」，細節寫「我不知道」', async () => {
            const wrapper = await openBook([
              {
                fish_id: 1,
                number: 1,
                my: { name: '我不知道', food_category: '我不知道', processing_method: '去魚鱗' },
              },
              {
                fish_id: 2,
                number: 2,
                my: { name: '我不知道', food_category: null, processing_method: null },
              },
            ])

            expect(items(wrapper).map((item) => nameplate(item).text())).toEqual([
              '不知道叫什麼',
              '適合誰吃？',
            ])
            expect(items(wrapper).map(accessibleName)).toEqual([
              '第 1 條，不知道叫什麼',
              '第 2 條，適合誰吃？',
            ])
            expect(items(wrapper).map(fogged)).toEqual([[], ['food_category', 'processing_method']])
            expect(book(wrapper).text()).toContain('完成 1 條')

            const card = await openDetail(wrapper, 0)
            expect(card.text()).toContain('叫法我不知道')
            expect(card.text()).toContain('分類我不知道')
          })

          it('照片打不開：只留外框底色，不顯示破圖（格子與細節）', async () => {
            const wrapper = await openBook()
            const frame = items(wrapper)[0].get('[data-testid="photo-frame"]')

            await frame.get('img').trigger('error')
            expect(frame.find('img').exists()).toBe(false)
            expect(frame.classes()).toContain('aspect-[4/3]')

            await openDetail(wrapper, 1)
            await photo(wrapper).get('img').trigger('error')
            expect(photo(wrapper).find('img').exists()).toBe(false)
            expect(photo(wrapper).classes()).toContain('aspect-[4/3]')
          })

          it('格子與細節的照片：4:3 設在外框，照片整張放進框裡（不裁切）', async () => {
            const wrapper = await openBook()
            const frame = items(wrapper)[0].get('[data-testid="photo-frame"]')

            expect(frame.classes()).toContain('aspect-[4/3]')
            expect(frame.get('img').classes()).toContain('object-contain')
            expect(frame.get('img').classes()).not.toContain('object-cover')
            await openDetail(wrapper, 0)
            expect(photo(wrapper).classes()).toContain('aspect-[4/3]')
            expect(photo(wrapper).get('img').classes()).toContain('object-contain')
          })
        })

        describe('細節內容（AC 3）', () => {
          it('點照片換成那條魚的細節：格子不見；由上往下「← 回圖鑑」、照片、第 N 條與按鈕、三題', async () => {
            const wrapper = await openBook()

            const card = await openDetail(wrapper, 0)

            expect(items(wrapper)[0].isVisible()).toBe(false)
            expect(book(wrapper).exists()).toBe(true)
            const back = card.get('[data-testid="detail-back"]')
            expect(accessibleName(back)).toBe('回圖鑑')
            expect(back.text()).toBe('← 回圖鑑')
            expect(photo(wrapper).get('img').attributes('src')).toBe('/k.jpg')
            expect(photo(wrapper).findAll('button')).toHaveLength(0)
            expect(photo(wrapper).text()).toBe('')
            const following = (a, b) =>
              Boolean(
                a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING
              )
            const sequence = [
              back,
              photo(wrapper),
              card.get('[data-testid="detail-number"]'),
              card.get('[data-testid="collection-edit"]'),
              card.findAll('[data-testid="detail-row"]')[0],
              card.findAll('[data-testid="detail-row"]')[2],
            ]
            sequence.slice(1).forEach((next, i) => expect(following(sequence[i], next)).toBe(true))
            expect(shownNumber(wrapper)).toBe('第 1 條')
          })

          it('三題一題一行（題目、答案），長文字完整顯示：60 字叫法、kakanen no rarakeh、不去魚鱗', async () => {
            const wrapper = await openBook()

            const card = await openDetail(wrapper, 0)

            expect(card.findAll('[data-testid="detail-row"]').map((row) => row.text())).toEqual([
              `叫法${LONG_NAME}`,
              '分類kakanen no rarakeh',
              '處理不去魚鱗',
            ])
          })

          it('按鈕前面的 ✏️ 不讀出來；按了打開那條魚的記錄視窗、圖鑑關閉', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 1)
            const edit = detail(wrapper).get('[data-testid="collection-edit"]')

            expect(edit.text()).toBe('✏️ 寫我的說法')
            expect(accessibleName(edit)).toBe('寫我的說法')
            await edit.trigger('click')
            expect(inertia.reload).toHaveBeenLastCalledWith(
              expect.objectContaining({ data: { record_fish: 2 } })
            )
            expect(book(wrapper).exists()).toBe(false)
          })

          // #255 蓋章暫停：細節不顯示部落章（多數部落還沒有說法，空圓圈永遠集不到）
          it('沒有「部落章」：看不到標題，也沒有部落章圓圈', async () => {
            const wrapper = await openBook()

            const card = await openDetail(wrapper, 0)

            expect(card.text()).not.toContain('部落章')
            expect(card.findAll('[data-testid="tribe-stamps"]')).toHaveLength(0)
            expect(card.findAll('[data-testid="tribe-stamp-circle"]')).toHaveLength(0)
          })

          it('進細節時從頂端開始看，焦點在「← 回圖鑑」', async () => {
            const wrapper = await openBook()
            scrollable(gridScroll(wrapper).element, 300)

            await openDetail(wrapper, 2)

            expect(
              detail(wrapper).get('[data-testid="collection-detail-scroll"]').element.scrollTop
            ).toBe(0)
            expect(document.activeElement).toBe(
              detail(wrapper).get('[data-testid="detail-back"]').element
            )
          })
        })

        describe('換魚列（AC 4）', () => {
          it('「‹ 上一條」「N / 總數」「下一條 ›」：N / 總數照列出來的位置，編號有缺號時和第 N 條不同', async () => {
            const wrapper = await openBook()

            await openDetail(wrapper, 1)

            expect(position(wrapper)).toBe('2 / 3')
            expect(shownNumber(wrapper)).toBe('第 3 條')
            expect(navButton(wrapper, 'prev').text()).toBe('‹ 上一條')
            expect(navButton(wrapper, 'next').text()).toBe('下一條 ›')
            expect(accessibleName(navButton(wrapper, 'prev'))).toBe('上一條')
            expect(accessibleName(navButton(wrapper, 'next'))).toBe('下一條')
          })

          it('下一條、上一條換成格子裡的下一張、上一張；第一張「上一條」、最後一張「下一條」不能按', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 0)
            const disabled = (side) => navButton(wrapper, side).attributes('disabled') !== undefined

            expect([position(wrapper), disabled('prev'), disabled('next')]).toEqual([
              '1 / 3',
              true,
              false,
            ])
            await navButton(wrapper, 'next').trigger('click')
            expect([position(wrapper), shownNumber(wrapper)]).toEqual(['2 / 3', '第 3 條'])
            expect(photo(wrapper).get('img').attributes('src')).toBe('/a.jpg')
            await navButton(wrapper, 'next').trigger('click')
            expect([position(wrapper), disabled('prev'), disabled('next')]).toEqual([
              '3 / 3',
              false,
              true,
            ])
            await navButton(wrapper, 'prev').trigger('click')
            expect([position(wrapper), shownNumber(wrapper)]).toEqual(['2 / 3', '第 3 條'])
          })

          it('只有一條魚：「1 / 1」，上一條、下一條都不能按', async () => {
            const wrapper = await openBook([GAPPED[0]])

            await openDetail(wrapper, 0)

            expect(position(wrapper)).toBe('1 / 1')
            expect(navButton(wrapper, 'prev').attributes('disabled')).toBeDefined()
            expect(navButton(wrapper, 'next').attributes('disabled')).toBeDefined()
          })

          it('換魚後從頂端開始看', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 0)
            const scroller = detail(wrapper).get('[data-testid="collection-detail-scroll"]').element
            scrollable(scroller, 400)

            await navButton(wrapper, 'next').trigger('click')

            expect(scroller.scrollTop).toBe(0)
          })

          it('按了之後那顆變成不能按：焦點移到另一顆換魚按鈕，之後按 Esc 照樣回格子', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 1)
            navButton(wrapper, 'next').element.focus()

            await navButton(wrapper, 'next').trigger('click')
            await flushPromises()

            expect(document.activeElement).toBe(navButton(wrapper, 'prev').element)
            await navButton(wrapper, 'prev').trigger('keydown', { key: 'Escape' })
            expect(detail(wrapper).exists()).toBe(false)
            expect(items(wrapper)[2].isVisible()).toBe(true)
          })
        })

        describe('左右滑換魚（AC 5）', () => {
          it('往左滑換下一條、往右滑換上一條（水平至少 50px）', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 1)

            await swipe(wrapper, { dx: -50 })
            expect(position(wrapper)).toBe('3 / 3')
            await swipe(wrapper, { dx: 80, dy: 20 })
            expect(position(wrapper)).toBe('2 / 3')
          })

          it('水平不到 50px、或垂直比水平多（上下捲）：不換', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 1)

            await swipe(wrapper, { dx: -49 })
            await swipe(wrapper, { dx: -60, dy: 80 })
            await swipe(wrapper, { dx: 60, dy: -60 })

            expect(position(wrapper)).toBe('2 / 3')
          })

          it('第一張往右滑、最後一張往左滑：不換', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 0)
            await swipe(wrapper, { dx: 80 })
            expect(position(wrapper)).toBe('1 / 3')

            await navButton(wrapper, 'next').trigger('click')
            await navButton(wrapper, 'next').trigger('click')
            await swipe(wrapper, { dx: -80 })
            expect(position(wrapper)).toBe('3 / 3')
          })

          it('滑到一半被瀏覽器取消（pointercancel）：當成沒滑，不換', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 1)

            await photo(wrapper).trigger('pointerdown', {
              pointerId: 1,
              clientX: 200,
              clientY: 100,
            })
            await photo(wrapper).trigger('pointercancel', { pointerId: 1 })
            await photo(wrapper).trigger('pointerup', { pointerId: 1, clientX: 100, clientY: 100 })

            expect(position(wrapper)).toBe('2 / 3')
          })

          it('照片不能被拖出去（draggable=false），照片區只放行上下捲動', async () => {
            const wrapper = await openBook()

            await openDetail(wrapper, 0)

            expect(photo(wrapper).get('img').attributes('draggable')).toBe('false')
            expect(photo(wrapper).classes()).toContain('touch-pan-y')
          })
        })

        describe('回到格子與關閉（AC 6）', () => {
          it('「← 回圖鑑」回到照片格子，不關圖鑑', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 0)

            await detail(wrapper).get('[data-testid="detail-back"]').trigger('click')

            expect(detail(wrapper).exists()).toBe(false)
            expect(items(wrapper)[0].isVisible()).toBe(true)
          })

          it('細節裡按 Esc 回格子；格子裡再按 Esc 關圖鑑', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 0)

            await book(wrapper).trigger('keydown', { key: 'Escape' })
            expect(detail(wrapper).exists()).toBe(false)
            expect(book(wrapper).exists()).toBe(true)

            await book(wrapper).trigger('keydown', { key: 'Escape' })
            expect(book(wrapper).exists()).toBe(false)
          })

          it('回格子：回到原本捲到的位置，焦點在細節最後看的那條魚的照片', async () => {
            const wrapper = await openBook()
            const scroller = gridScroll(wrapper).element
            scrollable(scroller, 300)
            await openDetail(wrapper, 0)
            scroller.scrollTop = 0 // 格子藏起來時瀏覽器可能把捲動歸零
            await navButton(wrapper, 'next').trigger('click')

            await detail(wrapper).get('[data-testid="detail-back"]').trigger('click')
            await flushPromises()

            expect(scroller.scrollTop).toBe(300)
            expect(document.activeElement).toBe(items(wrapper)[1].element)
          })

          it('細節開著時圖鑑多一條：總數跟著變，N 與正在看的魚不跳', async () => {
            const wrapper = await openBook([GAPPED[0], GAPPED[2]])
            await openDetail(wrapper, 1)
            expect(position(wrapper)).toBe('2 / 2')

            await wrapper.setProps({ collection: [GAPPED[0], GAPPED[2], GAPPED[3]] })

            expect([position(wrapper), shownNumber(wrapper)]).toEqual(['2 / 3', '第 3 條'])
            expect(navButton(wrapper, 'next').attributes('disabled')).toBeUndefined()
          })

          it('照 fish_id（不是第 N 條的編號）找回同一條：清單位置變了仍是同一條魚', async () => {
            const wrapper = await openBook([GAPPED[2], GAPPED[3]])
            await openDetail(wrapper, 0)

            await wrapper.setProps({ collection: [GAPPED[0], GAPPED[2], GAPPED[3]] })

            expect(shownNumber(wrapper)).toBe('第 3 條')
            expect(photo(wrapper).get('img').attributes('src')).toBe('/a.jpg')
          })

          it('正在看的那條從圖鑑消失：回到格子', async () => {
            const wrapper = await openBook()
            await openDetail(wrapper, 1)

            await wrapper.setProps({ collection: [GAPPED[0], GAPPED[3]] })

            expect(detail(wrapper).exists()).toBe(false)
            expect(items(wrapper).map(accessibleName)).toEqual([
              `第 1 條，${LONG_NAME}`,
              '第 4 條，牠叫什麼？',
            ])
            expect(items(wrapper)[0].isVisible()).toBe(true)
          })
        })
      })
    })
  })
  describe('#232 拿著魚問家人', () => {
    // 魚A 在 yayo（角色自己的部落）有說法：分類 oyod 3 人、處理方式剝皮 2 人
    const FISH_WITH_YAYO = ISLAND_FISH.map((fish) =>
      fish.id === 2
        ? {
            ...fish,
            results: {
              food_category: {
                yayo: [
                  { value: 'oyod', count: 3 },
                  { value: 'rahet', count: 1 },
                ],
              },
              processing_method: { yayo: [{ value: '剝皮', count: 2 }] },
            },
          }
        : fish
    )
    const SPEECH = {
      ...FISH_SPEECH,
      yayo: {
        1: { has_detail: false },
        2: { has_detail: true },
        14: { has_detail: false },
      },
    }
    const mountAsking = (overrides = {}) =>
      mountBasePage({
        spots: { iratay: tribeSpots(), ivalino: tribeSpots(), yayo: tribeSpots() },
        island_fish: FISH_WITH_YAYO,
        fish_speech: SPEECH,
        collection: COLLECTION_A_B,
        net: [2, 14],
        ...overrides,
      })
    const photos = (wrapper) => dialog(wrapper).findAll('[data-testid="fish-photo"]')
    const npcLine = (wrapper) => dialog(wrapper).get('[data-testid="npc-line"]').text()
    /** 走到某部落第 1 戶的 pananadengan，按到 ⑤ 家人「拿給我看看。」＋照片 */
    const openPhotos = async (tribe) => {
      await reachSpot({ tribe, hex: 0, slot: 1 })
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
    }
    const askFish = async (wrapper, index) => {
      await photos(wrapper)[index].trigger('click')
      await pressSpace()
    }
    const cells = (wrapper, question) =>
      dialog(wrapper)
        .findAll(`[data-question="${question}"] td`)
        .map((td) => td.text())
    const dialogButton = (wrapper, label) =>
      dialog(wrapper)
        .findAll('button')
        .find((b) => b.text() === label)

    it('#253 網袋有魚：④ 玩家「有，我帶了幾條魚來。」→ ⑤「拿給我看看。」＋照片只列網袋的魚並標「網袋」，不列只在圖鑑的魚（AC 1）', async () => {
      const wrapper = await mountAsking({ net: [14] })
      await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      expect(dialog(wrapper).get('[data-testid="player-line"]').text()).toBe('有，我帶了幾條魚來。')

      await pressSpace()
      expect(npcLine(wrapper)).toBe('拿給我看看。')
      expect(photos(wrapper).map((p) => p.get('img').attributes('src'))).toEqual(['/b.jpg'])
      expect(photos(wrapper)[0].get('[data-testid="net-tag"]').text()).toBe('網袋')
    })

    it('#278 問家人：選魚照片列與旁邊被問的魚照片整張放進 4:3 框、不裁切，替代文字與按鈕名稱不變', async () => {
      const wrapper = await mountAsking({ net: [14, 2] })
      await openPhotos('iratay')

      expect(photos(wrapper)).toHaveLength(2)
      photos(wrapper).forEach((button, index) => {
        expectContained(button.get('img'))
        expect(button.get('img').attributes('alt')).toBe('')
        expect(button.attributes('aria-label')).toBe(`第 ${index + 1} 條魚`)
      })
      await askFish(wrapper, 0)
      await finishTyping()
      const asked = dialog(wrapper).get('[data-testid="asked-photo"]')
      expectContained(asked)
      expect(asked.attributes('alt')).toBe('')
    })

    it('#253 網袋、圖鑑都有魚：照片列只有網袋的魚，依第一次放進的順序，同一條只出現一次（AC 1）', async () => {
      const wrapper = await mountAsking({ net: [14, 2, 14] })

      await openPhotos('iratay')

      expect(photos(wrapper).map((p) => p.get('img').attributes('src'))).toEqual([
        '/b.jpg',
        '/a.jpg',
      ])
    })

    it('#253 網袋沒有魚、圖鑑有魚：④「去過了，可是沒帶魚回來。」→ ⑤「去海邊看看吧，找到了拿來給我看。」，不列照片（AC 2）', async () => {
      const wrapper = await mountAsking({ net: [] })
      await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      expect(dialog(wrapper).get('[data-testid="player-line"]').text()).toBe(
        '去過了，可是沒帶魚回來。'
      )

      await pressSpace()
      expect(npcLine(wrapper)).toBe('去海邊看看吧，找到了拿來給我看。')
      expect(photos(wrapper)).toHaveLength(0)
      expect(wrapper.text()).not.toContain('網袋是空的，我想問以前記過的魚。')
      expect(wrapper.text()).not.toContain('好，拿給我看看。')
    })

    it('#253 圖鑑的魚都已軟刪除、網袋沒有魚：④ 照舊「還沒有。」（AC 2）', async () => {
      const wrapper = await mountAsking({
        net: [],
        collection: [{ fish_id: 99, number: 1, my: {} }],
      })
      await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()

      expect(dialog(wrapper).get('[data-testid="player-line"]').text()).toBe('還沒有。')
    })

    it('#253 網袋的魚都已軟刪除：當成網袋沒有魚，說「去海邊看看吧」（邊界）', async () => {
      const wrapper = await mountAsking({ net: [99], collection: [] })

      await openPhotos('iratay')

      expect(npcLine(wrapper)).toBe('去海邊看看吧，找到了拿來給我看。')
      expect(photos(wrapper)).toHaveLength(0)
    })

    it('#247 網袋裡同一條有 2 格以上：照片列只出現一次並標「網袋 ×K」，1 格只寫「網袋」（AC 7）', async () => {
      const wrapper = await mountAsking({ net: [14, 2, 14] })

      await openPhotos('iratay')

      expect(photos(wrapper).map((p) => p.get('img').attributes('src'))).toEqual([
        '/b.jpg',
        '/a.jpg',
      ])
      expect(photos(wrapper)[0].get('[data-testid="net-tag"]').text()).toBe('網袋 ×2')
      expect(photos(wrapper)[1].get('[data-testid="net-tag"]').text()).toBe('網袋')
    })

    describe('#285 家人的回答：載入、失敗與取出網袋（AC 6）、玩家說的標示（AC 2）', () => {
      const deletes = () => inertia.delete.mock.calls
      /** 這一次問答的回答由測試決定何時回來 */
      const pendingFamily = () => {
        let settle
        familyGet.mockImplementationOnce(
          () =>
            new Promise((resolve, reject) => {
              settle = { resolve: (data) => resolve({ data }), reject }
            })
        )
        return { settle: (kind, data) => settle[kind](data) }
      }
      const ANSWER = { line: '回來的話', rows: NONE_ROWS }

      it('回答還沒回來：家人說「嗯……我想一下。」，沒有並排、不從網袋拿出；回來後才顯示並拿出一格', async () => {
        const wrapper = await mountAsking({ net: [2] })
        const pending = pendingFamily()
        await openPhotos('iratay')
        await askFish(wrapper, 0)
        await finishTyping()

        expect(npcLine(wrapper)).toBe('嗯……我想一下。')
        expect(dialog(wrapper).find('[data-testid="comparison"]').exists()).toBe(false)
        expect(deletes()).toHaveLength(0)

        pending.settle('resolve', ANSWER)
        await flushPromises()
        await finishTyping()

        expect(npcLine(wrapper)).toBe('回來的話')
        expect(deletes().map((call) => call[0])).toEqual(['/island/net/2'])
      })

      it('讀取失敗：家人說想不起來並給「再試一次」，不拿魚；再試成功才拿出一格（只一次）', async () => {
        const wrapper = await mountAsking({ net: [2] })
        const pending = pendingFamily()
        await openPhotos('iratay')
        await askFish(wrapper, 0)
        pending.settle('reject', new Error('network'))
        await flushPromises()
        await finishTyping()

        expect(npcLine(wrapper)).toBe('我現在想不起來，等一下再問我。')
        expect(deletes()).toHaveLength(0)
        expect(dialog(wrapper).find('[data-testid="comparison"]').exists()).toBe(false)

        await dialogButton(wrapper, '再試一次').trigger('click')
        await flushPromises()
        await finishTyping()

        expect(npcLine(wrapper)).toBe(SPEECH_A_IRATAY)
        expect(dialogButton(wrapper, '再試一次')).toBeUndefined()
        expect(deletes().map((call) => call[0])).toEqual(['/island/net/2'])
      })

      it('關掉對話框後舊的回答才回來：不顯示、不拿魚', async () => {
        const wrapper = await mountAsking({ net: [2] })
        const pending = pendingFamily()
        await openPhotos('iratay')
        await askFish(wrapper, 0)
        await finishTyping()
        await dialogButton(wrapper, '好').trigger('click')
        await flushPromises()

        pending.settle('resolve', ANSWER)
        await flushPromises()

        expect(dialog(wrapper).exists()).toBe(false)
        expect(deletes()).toHaveLength(0)
      })

      it('換問別條魚後前一條的回答才回來：忽略，只拿被問的那一條', async () => {
        const wrapper = await mountAsking({ net: [2, 14] })
        const pending = pendingFamily()
        await openPhotos('iratay')
        await askFish(wrapper, 0)
        await finishTyping()
        await dialogButton(wrapper, '問別條').trigger('click')
        await finishTyping()
        await askFish(wrapper, 1)
        await finishTyping()
        expect(deletes().map((call) => call[0])).toEqual(['/island/net/14'])

        pending.settle('resolve', ANSWER)
        await flushPromises()

        expect(npcLine(wrapper)).toBe(NOBODY_LINE)
        expect(deletes().map((call) => call[0])).toEqual(['/island/net/14'])
      })

      it('載入中按「問別條」、還沒選下一條魚舊回答就回來：不顯示、不拿魚', async () => {
        const wrapper = await mountAsking({ net: [2, 14] })
        const pending = pendingFamily()
        await openPhotos('iratay')
        await askFish(wrapper, 0)
        await finishTyping()
        await dialogButton(wrapper, '問別條').trigger('click')
        await finishTyping()

        pending.settle('resolve', ANSWER)
        await flushPromises()

        expect(photos(wrapper)).toHaveLength(2)
        expect(dialog(wrapper).find('[data-testid="comparison"]').exists()).toBe(false)
        expect(deletes()).toHaveLength(0)
        await askFish(wrapper, 1)
        await finishTyping()
        expect(deletes().map((call) => call[0])).toEqual(['/island/net/14'])
      })

      it('右欄是玩家說的：值後面標「（玩家說的）」，田調的不標；「改成…」改成家人講的值', async () => {
        const wrapper = await mountAsking()
        familyGet.mockResolvedValueOnce({
          data: {
            line: '這是 魚A。我好像聽人說它是 rahet；處理方式的記錄是 剝皮。',
            rows: [row('food_category', ['rahet'], 'players'), row('processing_method', ['剝皮'])],
          },
        })
        await openPhotos('yayo')
        await askFish(wrapper, 0)
        await finishTyping()

        expect(cells(wrapper, 'food_category')).toEqual(['oyod', 'rahet（玩家說的）'])
        expect(cells(wrapper, 'processing_method')).toEqual(['剝皮', '剝皮'])
        expect(dialogButton(wrapper, '改成 rahet')).toBeTruthy()
        expect(dialog(wrapper).find('[data-testid="change-processing_method"]').exists()).toBe(
          false
        )
      })
    })

    describe('#247 問網袋裡的魚：家人的回答出現時拿出一格（AC 8）', () => {
      const deletes = () => inertia.delete.mock.calls
      // 魚A 在 ivalino 沒有說法、iratay 與 yayo 有
      const A_IVALINO_LINE = NOBODY_LINE
      const familyNetNotice = (wrapper) => dialog(wrapper).find('[data-testid="family-net-notice"]')
      /** 在 ivalino（不是自己的部落）問照片列第 index 條 */
      const askInIvalino = async (wrapper, index) => {
        await openPhotos('ivalino')
        await askFish(wrapper, index)
      }

      it('在別的部落問網袋的魚：回答出現時才送 DELETE /island/net/{fish}，只重新取網袋與圖鑑', async () => {
        const wrapper = await mountAsking({ net: [14, 2] })
        await openPhotos('ivalino')

        await photos(wrapper)[0].trigger('click')
        expect(deletes()).toHaveLength(0)
        await pressSpace()

        expect(npcLine(wrapper)).toBe(NOBODY_LINE)
        expect(deletes()).toHaveLength(1)
        expect(deletes()[0][0]).toBe('/island/net/14')
        expect(deletes()[0][1].only).toEqual(['net', 'collection'])
      })

      it('回答成功拿出後照片列的標記跟著更新（網袋 ×2 → 網袋）', async () => {
        const wrapper = await mountAsking({ net: [14, 14] })
        await askInIvalino(wrapper, 0)

        await wrapper.setProps({ net: [14] })
        deletes()[0][1].onSuccess()
        deletes()[0][1].onFinish()
        await flushPromises()
        await dialog(wrapper)
          .findAll('button')
          .find((b) => b.text() === '問別條')
          .trigger('click')
        await finishTyping()

        expect(photos(wrapper)[0].get('[data-testid="net-tag"]').text()).toBe('網袋')
      })

      it('一次問答只送一次：整句顯示、看「大家怎麼說」、打開記錄視窗都不再送；關掉再問同一條是新的一次（質疑 2）', async () => {
        const wrapper = await mountAsking({ net: [2, 2] })
        await openPhotos('iratay')
        await photos(wrapper)[0].trigger('click')
        await finishTyping()
        await pressSpaceOnce()
        // 回答的字還在跑時再按：整句顯示
        await pressSpaceOnce()
        expect(npcLine(wrapper)).toBe(SPEECH_A_IRATAY)
        await dialogButton(wrapper, '大家怎麼說').trigger('click')
        await flushPromises()
        await dialogButton(wrapper, '打開圖鑑寫').trigger('click')
        await flushPromises()
        expect(deletes()).toHaveLength(1)
        await wrapper.get('[data-testid="record-panel"]').trigger('keydown', { key: 'Escape' })

        await dialogButton(wrapper, '好').trigger('click')
        await flushPromises()
        expect(dialog(wrapper).exists()).toBe(false)
        await openPhotos('iratay')
        await askFish(wrapper, 0)

        expect(deletes()).toHaveLength(2)
      })

      it('拿出確定成功、取回的網袋是空的：回答之後家人接著說「網袋空了，再去海邊看看吧。」，再按一下關掉', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)

        await wrapper.setProps({ net: [] })
        deletes()[0][1].onSuccess()
        deletes()[0][1].onFinish()
        await flushPromises()
        expect(npcLine(wrapper)).toBe(A_IVALINO_LINE)

        await pressSpace()
        expect(npcLine(wrapper)).toBe('網袋空了，再去海邊看看吧。')
        await pressSpace()
        expect(dialog(wrapper).exists()).toBe(false)
      })

      it('拿出確定成功、按「好」：也是家人先說「網袋空了」', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)
        await wrapper.setProps({ net: [] })
        deletes()[0][1].onSuccess()
        deletes()[0][1].onFinish()
        await flushPromises()

        await dialogButton(wrapper, '好').trigger('click')
        await finishTyping()

        expect(npcLine(wrapper)).toBe('網袋空了，再去海邊看看吧。')
      })

      it('#253 拿出後網袋空了：回答下方不出現「問別條」，按「好」接「網袋空了」（AC 3）', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)
        await finishTyping()
        expect(dialogButton(wrapper, '問別條')).toBeTruthy()
        await wrapper.setProps({ net: [] })
        deletes()[0][1].onSuccess()
        deletes()[0][1].onFinish()
        await flushPromises()

        expect(dialogButton(wrapper, '問別條')).toBeUndefined()
        expect(dialogButton(wrapper, '好')).toBeTruthy()
        await dialogButton(wrapper, '好').trigger('click')
        await finishTyping()

        expect(npcLine(wrapper)).toBe('網袋空了，再去海邊看看吧。')
      })

      it('#253 問網袋裡只有 1 格的魚、拿出後網袋還有別的魚：這條不在網袋了，照片與按鈕仍在，問別條只剩網袋剩下的魚（AC 1、3）', async () => {
        const wrapper = await mountAsking({ net: [2, 14] })
        await openPhotos('iratay')
        await askFish(wrapper, 0)
        await finishTyping()
        await wrapper.setProps({ net: [14] })
        deletes()[0][1].onSuccess()
        deletes()[0][1].onFinish()
        await flushPromises()

        expect(dialog(wrapper).get('[data-testid="asked-photo"]').attributes('src')).toBe('/a.jpg')
        expect(dialog(wrapper).find('[data-testid="who-said"]').exists()).toBe(true)
        expect(dialogButton(wrapper, '打開圖鑑寫')).toBeTruthy()
        expect(dialogButton(wrapper, '問別條')).toBeTruthy()
        expect(dialogButton(wrapper, '好')).toBeTruthy()

        await dialogButton(wrapper, '問別條').trigger('click')
        await finishTyping()
        expect(photos(wrapper).map((p) => p.get('img').attributes('src'))).toEqual(['/b.jpg'])
      })

      it('#253 拿出後網袋空了：被問的魚的照片與「大家怎麼說」仍在（AC 1、3）', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)
        await finishTyping()
        await wrapper.setProps({ net: [] })
        deletes()[0][1].onSuccess()
        deletes()[0][1].onFinish()
        await flushPromises()

        expect(dialog(wrapper).get('[data-testid="asked-photo"]').attributes('src')).toBe('/a.jpg')
        expect(npcLine(wrapper)).toBe(A_IVALINO_LINE)
        expect(dialogButton(wrapper, '打開圖鑑寫')).toBeTruthy()
      })

      it('拿出後網袋還有魚：不說「網袋空了」，回答之後照常關掉', async () => {
        const wrapper = await mountAsking({ net: [2, 14] })
        await askInIvalino(wrapper, 0)
        await wrapper.setProps({ net: [14] })
        deletes()[0][1].onSuccess()
        deletes()[0][1].onFinish()
        await flushPromises()

        await pressSpace()

        expect(dialog(wrapper).exists()).toBe(false)
      })

      it('拿出還沒有結果：家人不接「網袋空了」，回答之後照常關掉', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)

        await pressSpace()

        expect(dialog(wrapper).exists()).toBe(false)
        expect(wrapper.text()).not.toContain('網袋空了')
      })

      it('拿出被拒（驗證錯誤）：回答下方「沒從網袋拿出來：{伺服器訊息}」，不自動重送', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)

        deletes()[0][1].onError({ fish: '找不到這條魚' })
        deletes()[0][1].onFinish()
        await flushPromises()

        expect(familyNetNotice(wrapper).text()).toBe('沒從網袋拿出來：找不到這條魚')
        expect(deletes()).toHaveLength(1)
      })

      it('拿出被限流：「沒從網袋拿出來：送出太多次了，請等 N 秒再試」並倒數，網袋重新取一次', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)

        limitedBy(30)
        deletes()[0][1].onFinish()
        await flushPromises()
        const reload = inertia.reload.mock.calls.at(-1)[0]
        expect(reload.only).toEqual(['net', 'collection'])
        reload.onSuccess()
        reload.onFinish()
        await flushPromises()

        expect(familyNetNotice(wrapper).text()).toBe('沒從網袋拿出來：送出太多次了，請等 30 秒再試')
        expect(
          dialog(wrapper)
            .text()
            .match(/請等 30 秒/g)
        ).toHaveLength(1)
        expect(deletes()).toHaveLength(1)
      })

      it('拿出結果不知道：重新取網袋，取回網袋是空的也不說「網袋空了」，寫「不確定有沒有拿出來，請看網袋的格數」，不自動重送（AC 6a）', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)

        deletes()[0][1].onFinish()
        await flushPromises()
        const reload = inertia.reload.mock.calls.at(-1)[0]
        expect(reload.only).toEqual(['net', 'collection'])
        await wrapper.setProps({ net: [] })
        reload.onSuccess()
        reload.onFinish()
        await flushPromises()

        expect(familyNetNotice(wrapper).text()).toBe('不確定有沒有拿出來，請看網袋的格數')
        await pressSpace()
        expect(dialog(wrapper).exists()).toBe(false)
        expect(deletes()).toHaveLength(1)
      })

      it('#260 拿出結果不知道、取回的網袋是空的：回答下方不出現「問別條」，「好」仍在（AC 2）', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)
        await finishTyping()
        deletes()[0][1].onFinish()
        await flushPromises()
        const reload = inertia.reload.mock.calls.at(-1)[0]
        await wrapper.setProps({ net: [] })
        reload.onSuccess()
        reload.onFinish()
        await flushPromises()

        expect(dialogButton(wrapper, '問別條')).toBeUndefined()
        expect(dialogButton(wrapper, '好')).toBeTruthy()
      })

      it('#260 按了「問別條」之後網袋才被取回成空的：選魚那一步說「去海邊看看吧，找到了拿來給我看。」，不出現照片列（AC 4）', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)
        await dialogButton(wrapper, '問別條').trigger('click')
        await finishTyping()
        expect(photos(wrapper)).toHaveLength(1)

        await wrapper.setProps({ net: [] })
        await finishTyping()

        expect(npcLine(wrapper)).toBe('去海邊看看吧，找到了拿來給我看。')
        expect(photos(wrapper)).toHaveLength(0)
      })

      it('#284 網袋在選魚時變空：點空白處、按空白鍵不關對話框，按「好」才結束', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)
        await dialogButton(wrapper, '問別條').trigger('click')
        await finishTyping()
        await wrapper.setProps({ net: [] })
        await finishTyping()

        await clickDialog(wrapper)
        document.activeElement?.blur?.()
        await pressSpace()
        expect(dialog(wrapper).exists()).toBe(true)

        await dialog(wrapper).get('[data-testid="pick-empty-done"]').trigger('click')
        expect(dialog(wrapper).exists()).toBe(false)
      })

      it('拿出結果不知道、重新取也失敗：回答下方「讀不到網袋，請稍後再試」', async () => {
        const wrapper = await mountAsking({ net: [2] })
        await askInIvalino(wrapper, 0)

        deletes()[0][1].onFinish()
        await flushPromises()
        inertia.reload.mock.calls.at(-1)[0].onFinish()
        await flushPromises()

        expect(familyNetNotice(wrapper).text()).toBe('讀不到網袋，請稍後再試')
      })

      it('換問別條後前一條的拿出結果才回來：不顯示在新的魚', async () => {
        const wrapper = await mountAsking({ net: [2, 14] })
        await askInIvalino(wrapper, 0)
        await dialogButton(wrapper, '問別條').trigger('click')
        await finishTyping()
        await askFish(wrapper, 1)

        deletes()[0][1].onError({ fish: '找不到這條魚' })
        deletes()[0][1].onFinish()
        await flushPromises()

        expect(familyNetNotice(wrapper).exists()).toBe(false)
      })
    })

    it('#253 網袋的魚不在圖鑑裡也列，而且只列網袋的魚', async () => {
      const wrapper = await mountAsking({ net: [1] })

      await openPhotos('iratay')

      expect(photos(wrapper).map((p) => p.get('img').attributes('src'))).toEqual(['/k.jpg'])
    })

    it('這個部落有說法：家人的話＋並排「你記的／我們部落說」', async () => {
      const wrapper = await mountAsking({
        collection: [
          {
            fish_id: 2,
            number: 1,
            my: { ...WRITTEN_MY, food_category: 'oyod', processing_method: '去魚鱗' },
          },
        ],
      })

      await openPhotos('yayo')
      await askFish(wrapper, 0)

      expect(npcLine(wrapper)).toBe(YAYO_SPEECH)
      expect(cells(wrapper, 'food_category')).toEqual(['oyod', 'oyod'])
      expect(cells(wrapper, 'processing_method')).toEqual(['去魚鱗', '剝皮'])
    })

    it('這一題這個部落沒有有效回答：「我們部落說」寫「還沒有人說」、不出現「改成…」', async () => {
      const fish = FISH_WITH_YAYO.map((item) =>
        item.id === 2
          ? {
              ...item,
              results: {
                food_category: { yayo: [{ value: 'oyod', count: 1 }] },
                processing_method: { yayo: [{ value: '我不知道', count: 4 }] },
              },
            }
          : item
      )
      const wrapper = await mountAsking({
        island_fish: fish,
        collection: [
          {
            fish_id: 2,
            number: 1,
            my: { ...WRITTEN_MY, food_category: 'oyod', processing_method: '去魚鱗' },
          },
        ],
      })

      familyGet.mockResolvedValueOnce({
        data: {
          line: '這是 魚A。我好像聽人說它是 oyod；怎麼處理我也不清楚。不清楚的，你回家問問老人家，再回來告訴我。',
          rows: [row('food_category', ['oyod'], 'players'), row('processing_method', [], 'none')],
        },
      })
      await openPhotos('yayo')
      await askFish(wrapper, 0)

      expect(cells(wrapper, 'processing_method')).toEqual(['去魚鱗', '還沒有人說'])
      expect(dialog(wrapper).find('[data-testid="change-processing_method"]').exists()).toBe(false)
    })

    it('在自己的部落、自己記的不在多數裡：「改成 {選項}」把自己的記錄改成多數；「維持我的」收起來', async () => {
      const wrapper = await mountAsking({
        collection: [
          {
            fish_id: 2,
            number: 1,
            my: { ...WRITTEN_MY, food_category: 'rahet', processing_method: '去魚鱗' },
          },
        ],
      })
      await openPhotos('yayo')
      await askFish(wrapper, 0)

      await dialogButton(wrapper, '改成 oyod').trigger('click')
      expect(inertia.post).toHaveBeenLastCalledWith(
        '/island/tribes/yayo/fish/2/answers',
        { question: 'food_category', value: 'oyod' },
        expect.objectContaining({
          only: ['record_questions', 'island_fish', 'fish_speech', 'collection'],
        })
      )

      dialog(wrapper)
        .get('[data-testid="change-processing_method"]')
        .findAll('button')
        .at(-1)
        .trigger('click')
      await flushPromises()
      expect(dialog(wrapper).find('[data-testid="change-processing_method"]').exists()).toBe(false)
    })

    it('「改成…」被限流：顯示還要等幾秒並倒數，倒數期間「改成…」停用（review 第 1 項）', async () => {
      const wrapper = await mountAsking({
        collection: [{ fish_id: 2, number: 1, my: { ...WRITTEN_MY, food_category: 'rahet' } }],
      })
      await openPhotos('yayo')
      await askFish(wrapper, 0)
      await dialogButton(wrapper, '改成 oyod').trigger('click')

      const event = {
        detail: { response: { status: 429, headers: { 'retry-after': '45' } } },
        preventDefault: vi.fn(),
      }
      inertia.handlers.filter((h) => h.name === 'invalid').forEach((h) => h.handler(event))
      inertia.post.mock.calls.at(-1)[2].onFinish()
      await flushPromises()

      expect(dialog(wrapper).get('[data-testid="change-notice"]').text()).toBe(
        '送出太多次了，請等 45 秒再試'
      )
      expect(dialogButton(wrapper, '改成 oyod').attributes('disabled')).toBeDefined()
    })

    it('「改成…」被拒：顯示伺服器的錯誤訊息（review 第 1 項）', async () => {
      const wrapper = await mountAsking({
        collection: [{ fish_id: 2, number: 1, my: { ...WRITTEN_MY, food_category: 'rahet' } }],
      })
      await openPhotos('yayo')
      await askFish(wrapper, 0)
      await dialogButton(wrapper, '改成 oyod').trigger('click')

      const options = inertia.post.mock.calls.at(-1)[2]
      options.onError({ value: '請選一個選項' })
      options.onFinish()
      await flushPromises()

      expect(dialog(wrapper).get('[data-testid="change-notice"]').text()).toBe('請選一個選項')
    })

    it('#247 回答下方的按鈕是「打開圖鑑寫」（那條魚在圖鑑時），按了打開那條魚的記錄視窗，寫自己部落的三題（AC 9）', async () => {
      const wrapper = await mountAsking({ net: [2] })

      await openPhotos('yayo')
      await askFish(wrapper, 0)

      expect(dialog(wrapper).get('[data-testid="record-asked"]').text()).toBe('打開圖鑑寫')
      expect(dialog(wrapper).text()).not.toContain('記下來')
      expect(dialog(wrapper).text()).not.toContain('收進圖鑑')
      await dialog(wrapper).get('[data-testid="record-asked"]').trigger('click')
      expect(wrapper.get('[data-testid="record-panel"]').text()).toContain('記到 yayo（椰油）')
      expect(inertia.reload).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: { record_fish: 2 } })
      )
    })

    it('#243 記錄視窗開著、焦點不在視窗裡：空白鍵不操作底下的家人對話（審查第 3 步）', async () => {
      const wrapper = await mountAsking()
      await openPhotos('yayo')
      await askFish(wrapper, 0)
      const line = npcLine(wrapper)
      await dialog(wrapper).get('[data-testid="record-asked"]').trigger('click')
      await reloadReturns(wrapper, WITH_OPTIONS)
      document.activeElement?.blur?.()

      const event = await pressSpace()

      expect(event.defaultPrevented).toBe(false)
      expect(wrapper.find('[data-testid="record-panel"]').exists()).toBe(true)
      expect(dialog(wrapper).exists()).toBe(true)
      expect(npcLine(wrapper)).toBe(line)
    })

    it('#247 在別的部落問也有「打開圖鑑寫」，寫的是自己部落的記錄（AC 9）', async () => {
      const wrapper = await mountAsking({ net: [2] })
      await openPhotos('iratay')
      await askFish(wrapper, 0)

      await dialog(wrapper).get('[data-testid="record-asked"]').trigger('click')

      expect(wrapper.get('[data-testid="record-panel"]').text()).toContain('記到 yayo（椰油）')
    })

    it('#247 網袋裡的魚還不在圖鑑（上線前留下的）：沒有「打開圖鑑寫」；#284 起家人先請玩家寫，不載入記錄（AC 9）', async () => {
      const wrapper = await mountAsking({ ...KNOWN_K, net: [1] })
      await openPhotos('yayo')
      await askFish(wrapper, 0)

      expect(dialog(wrapper).find('[data-testid="record-asked"]').exists()).toBe(false)
      expect(npcLine(wrapper)).toBe('這條魚你認得嗎？你先說說看，我再告訴你我們部落怎麼說。')
      expect(inertia.reload).not.toHaveBeenCalled()
    })

    // 魚K（編號 1）在 yayo 也有說法：網袋的魚可以看到並排
    const KNOWN_K = {
      fish_speech: {
        ...SPEECH,
        yayo: { ...SPEECH.yayo, 1: { has_detail: true } },
      },
      island_fish: FISH_WITH_YAYO.map((fish) =>
        fish.id === 1
          ? {
              ...fish,
              results: {
                food_category: { yayo: [{ value: 'oyod', count: 2 }] },
                processing_method: {},
              },
            }
          : fish
      ),
    }
    const answerFor = (food) => [
      { key: 'name', options: [], my_answer: null },
      { key: 'food_category', options: [], my_answer: food },
      { key: 'processing_method', options: [], my_answer: null },
    ]
    /** 最近一次 partial reload 回來 */
    // 記錄視窗要有選項才點得了（叫法一個選項、其餘沒記）
    const WITH_OPTIONS = [
      { key: 'name', options: ['魚K'], my_answer: null },
      { key: 'food_category', options: ['oyod'], my_answer: null },
      { key: 'processing_method', options: ['剝皮'], my_answer: null },
    ]
    const reloadReturns = async (wrapper, questions) => {
      const options = inertia.reload.mock.calls.at(-1)[0]
      await wrapper.setProps({ record_questions: questions })
      options.onSuccess()
      options.onFinish?.()
      await flushPromises()
    }

    describe('#284 先記自己的才能問家人', () => {
      const WRITE_LINE = '這條魚你認得嗎？你先說說看，我再告訴你我們部落怎麼說。'
      const WRITE_HINT = '你說的會記進你的圖鑑。不知道就選「我不知道」。'
      // 魚A（編號 2）自己部落只寫了叫法與處理方式；魚B 三題都寫好了
      const PARTLY_WRITTEN = [
        { fish_id: 2, number: 1, my: { ...WRITTEN_MY, food_category: null } },
        { fish_id: 14, number: 2, my: WRITTEN_MY },
      ]
      const questionsOf = (answers) =>
        ['name', 'food_category', 'processing_method'].map((key) => ({
          key,
          options: [WRITTEN_MY[key]],
          my_answer: answers[key] ?? null,
        }))
      const FILLED = questionsOf(WRITTEN_MY)
      const MISSING_CATEGORY = questionsOf({ ...WRITTEN_MY, food_category: null })
      const deletes = () => inertia.delete.mock.calls
      const writeButton = (wrapper) => dialog(wrapper).find('[data-testid="write-first"]')
      const panelOf = (wrapper) => wrapper.find('[data-testid="record-panel"]')
      const askPartly = async (tribe = 'yayo') => {
        const wrapper = await mountAsking({ collection: PARTLY_WRITTEN })
        await openPhotos(tribe)
        await askFish(wrapper, 0)
        return wrapper
      }
      /** 最近一次 partial reload 的設定（只取記錄的三題，帶這條魚的編號） */
      const lastReload = () => inertia.reload.mock.calls.at(-1)[0]
      const closePanel = (wrapper) =>
        panelOf(wrapper).get('button[aria-label="關閉"]').trigger('click')

      it.each([
        ['自己的部落', 'yayo'],
        ['別的部落', 'ivalino'],
      ])(
        'AC 1 三題沒有都答（%s）：家人說「這條魚你認得嗎？你先說說看…」＋小字＋「說說看」，不回答、不並排、不拿出網袋一格',
        async (_label, tribe) => {
          const wrapper = await askPartly(tribe)

          expect(npcLine(wrapper)).toBe(WRITE_LINE)
          expect(dialog(wrapper).get('[data-testid="write-hint"]').text()).toBe(WRITE_HINT)
          expect(writeButton(wrapper).text()).toBe('說說看')
          expect(dialog(wrapper).find('[data-testid="comparison"]').exists()).toBe(false)
          expect(deletes()).toHaveLength(0)
        }
      )

      it('AC 2 按「說說看」重新取三題，沒有都答就打開記錄視窗（記到自己的部落）；補齊關窗後重新取，家人回答並拿出一格', async () => {
        const wrapper = await askPartly('ivalino')

        await writeButton(wrapper).trigger('click')
        expect(lastReload().data).toEqual({ record_fish: 2 })
        expect(lastReload().only).toEqual(['record_questions'])
        await reloadReturns(wrapper, MISSING_CATEGORY)
        expect(panelOf(wrapper).text()).toContain('記到 yayo（椰油）')

        await closePanel(wrapper)
        expect(lastReload().data).toEqual({ record_fish: 2 })
        await reloadReturns(wrapper, FILLED)
        await finishTyping()

        expect(panelOf(wrapper).exists()).toBe(false)
        expect(npcLine(wrapper)).toBe(NOBODY_LINE)
        expect(deletes()).toHaveLength(1)
        expect(deletes()[0][0]).toBe('/island/net/2')
      })

      it('AC 2 沒補齊就關窗：回到「這條魚你認得嗎？你先說說看…」與「說說看」，不回答、魚留在網袋', async () => {
        const wrapper = await askPartly()
        await writeButton(wrapper).trigger('click')
        await reloadReturns(wrapper, MISSING_CATEGORY)

        await closePanel(wrapper)
        await reloadReturns(wrapper, MISSING_CATEGORY)
        await finishTyping()

        expect(panelOf(wrapper).exists()).toBe(false)
        expect(npcLine(wrapper)).toBe(WRITE_LINE)
        expect(writeButton(wrapper).attributes('disabled')).toBeUndefined()
        expect(deletes()).toHaveLength(0)
      })

      it('AC 2 逐題「不改」跳過、圖鑑清單是舊的但後端已齊：重新取到齊了，關窗後就回答', async () => {
        const wrapper = await askPartly()
        await writeButton(wrapper).trigger('click')
        await reloadReturns(wrapper, MISSING_CATEGORY)

        await closePanel(wrapper)
        await reloadReturns(wrapper, FILLED)
        await finishTyping()

        expect(npcLine(wrapper)).toBe(YAYO_SPEECH)
        expect(deletes()).toHaveLength(1)
      })

      it('AC 2 按「說說看」時後端已經齊了（例如另一個分頁寫完）：不開視窗，直接回答', async () => {
        const wrapper = await askPartly()

        await writeButton(wrapper).trigger('click')
        await reloadReturns(wrapper, FILLED)
        await finishTyping()

        expect(panelOf(wrapper).exists()).toBe(false)
        expect(npcLine(wrapper)).toBe(YAYO_SPEECH)
        expect(deletes()).toHaveLength(1)
      })

      it('AC 2 重新取失敗：寫「讀不到你的記錄。」＋「再試一次」，不開視窗、不回答、不拿魚；再試一次成功後繼續', async () => {
        const wrapper = await askPartly()

        await writeButton(wrapper).trigger('click')
        lastReload().onFinish()
        await flushPromises()
        await finishTyping()

        expect(npcLine(wrapper)).toBe('讀不到你的記錄。')
        expect(dialog(wrapper).find('[data-testid="write-hint"]').exists()).toBe(false)
        expect(writeButton(wrapper).text()).toBe('再試一次')
        expect(panelOf(wrapper).exists()).toBe(false)
        expect(deletes()).toHaveLength(0)

        await writeButton(wrapper).trigger('click')
        await reloadReturns(wrapper, FILLED)
        await finishTyping()

        expect(npcLine(wrapper)).toBe(YAYO_SPEECH)
        expect(deletes()).toHaveLength(1)
      })

      it('AC 2 這條魚已不在（取回的三題是空的，例如被軟刪除）：同樣讀不到，不回答、不拿魚，可以「問別條」', async () => {
        const wrapper = await askPartly()

        await writeButton(wrapper).trigger('click')
        await reloadReturns(wrapper, null)
        await finishTyping()

        expect(npcLine(wrapper)).toBe('讀不到你的記錄。')
        expect(deletes()).toHaveLength(0)
        expect(dialogButton(wrapper, '問別條').exists()).toBe(true)
      })

      it('AC 2 網袋的活魚不在圖鑑清單：照樣請玩家先寫，補齊後可以回答（不依賴圖鑑）', async () => {
        const wrapper = await mountAsking({ ...KNOWN_K, net: [1], collection: [] })
        await openPhotos('yayo')
        await askFish(wrapper, 0)
        expect(npcLine(wrapper)).toBe(WRITE_LINE)

        await writeButton(wrapper).trigger('click')
        expect(lastReload().data).toEqual({ record_fish: 1 })
        await reloadReturns(wrapper, MISSING_CATEGORY)
        await closePanel(wrapper)
        await reloadReturns(wrapper, FILLED)
        await finishTyping()

        expect(npcLine(wrapper)).toBe('魚K 在 yayo 的話')
        expect(deletes()[0][0]).toBe('/island/net/1')
      })

      it('重新取到一半按了「問別條」再問別條魚：晚到的結果丟掉，不回答、不重複拿魚', async () => {
        const wrapper = await askPartly()
        await writeButton(wrapper).trigger('click')
        const late = lastReload()

        await dialogButton(wrapper, '問別條').trigger('click')
        await finishTyping()
        await askFish(wrapper, 1)
        expect(deletes()).toHaveLength(1)
        expect(deletes()[0][0]).toBe('/island/net/14')

        await wrapper.setProps({ record_questions: FILLED })
        late.onSuccess()
        late.onFinish()
        await flushPromises()

        expect(deletes()).toHaveLength(1)
        expect(panelOf(wrapper).exists()).toBe(false)
      })

      it('AC 3 三題都有答（「我不知道」也算有答）：沒有多一句話，直接回答', async () => {
        const unknown = {
          name: '我不知道',
          food_category: '我不知道',
          processing_method: '我不知道',
        }
        const wrapper = await mountAsking({
          collection: [{ fish_id: 2, number: 1, my: unknown }],
          net: [2],
        })
        await openPhotos('yayo')
        await askFish(wrapper, 0)

        expect(npcLine(wrapper)).toBe(YAYO_SPEECH)
        expect(writeButton(wrapper).exists()).toBe(false)
      })

      it('AC 3 空字串與 null 算沒答：請玩家先寫', async () => {
        const wrapper = await mountAsking({
          collection: [
            {
              fish_id: 2,
              number: 1,
              my: { name: '', food_category: null, processing_method: '剝皮' },
            },
          ],
          net: [2],
        })
        await openPhotos('yayo')
        await askFish(wrapper, 0)

        expect(npcLine(wrapper)).toBe(WRITE_LINE)
      })

      it.each([
        ['未齊', MISSING_CATEGORY],
        ['已齊', FILLED],
      ])(
        '按「問別條」後、還沒點下一條魚時舊的重新取回來（%s）：不開記錄視窗、不回答、不拿魚',
        async (_label, questions) => {
          const wrapper = await askPartly()
          await writeButton(wrapper).trigger('click')
          const late = lastReload()

          await dialogButton(wrapper, '問別條').trigger('click')
          await finishTyping()
          await wrapper.setProps({ record_questions: questions })
          late.onSuccess()
          late.onFinish()
          await flushPromises()

          expect(panelOf(wrapper).exists()).toBe(false)
          expect(deletes()).toHaveLength(0)
        }
      )

      it('這一步點對話框空白處或按空白鍵：不做事、不關掉對話框，要按「說說看」或「問別條」才往下（規格修訂 3）', async () => {
        const wrapper = await askPartly()
        await finishTyping()
        inertia.reload.mockClear()

        await clickDialog(wrapper)
        document.activeElement?.blur?.()
        await pressSpace()

        expect(dialog(wrapper).exists()).toBe(true)
        expect(npcLine(wrapper)).toBe(WRITE_LINE)
        expect(inertia.reload).not.toHaveBeenCalled()
        expect(deletes()).toHaveLength(0)
      })

      it('#293 這一步右下角不顯示「按空白鍵」提示', async () => {
        const wrapper = await askPartly()
        await finishTyping()

        expect(npcLine(wrapper)).toBe(WRITE_LINE)
        expect(dialog(wrapper).find('[data-testid="next-hint"]').exists()).toBe(false)
      })

      it('這一步檢查中、記錄視窗開著時、讀不到記錄時點空白處或按空白鍵：不再取、不關掉對話框', async () => {
        const wrapper = await askPartly()
        await writeButton(wrapper).trigger('click')
        expect(inertia.reload).toHaveBeenCalledTimes(1)

        await clickDialog(wrapper)
        await pressSpace()
        expect(inertia.reload).toHaveBeenCalledTimes(1)
        expect(dialog(wrapper).exists()).toBe(true)

        await reloadReturns(wrapper, MISSING_CATEGORY)
        await pressSpace()
        expect(inertia.reload).toHaveBeenCalledTimes(1)
        expect(panelOf(wrapper).exists()).toBe(true)
        expect(dialog(wrapper).exists()).toBe(true)
        await closePanel(wrapper)
        lastReload().onFinish()
        await flushPromises()
        await finishTyping()
        expect(npcLine(wrapper)).toBe('讀不到你的記錄。')

        inertia.reload.mockClear()
        await clickDialog(wrapper)
        expect(inertia.reload).not.toHaveBeenCalled()
        expect(dialog(wrapper).exists()).toBe(true)
      })

      it('AC 4 報讀軟體念這句與小字，「說說看」是按鈕；沒補齊關窗後焦點回到「說說看」', async () => {
        const wrapper = await mountAsking({ collection: PARTLY_WRITTEN })
        await openPhotos('yayo')
        await askFish(wrapper, 0)
        expect(wrapper.get('[data-testid="line-for-reader"]').text()).toBe(
          `${WRITE_LINE} ${WRITE_HINT}`
        )
        expect(writeButton(wrapper).element.tagName).toBe('BUTTON')

        await writeButton(wrapper).trigger('click')
        await reloadReturns(wrapper, MISSING_CATEGORY)
        await closePanel(wrapper)
        await reloadReturns(wrapper, MISSING_CATEGORY)

        expect(document.activeElement).toBe(writeButton(wrapper).element)

        await writeButton(wrapper).trigger('click')
        await reloadReturns(wrapper, MISSING_CATEGORY)
        await closePanel(wrapper)
        await reloadReturns(wrapper, FILLED)
        await finishTyping()

        expect(document.activeElement).toBe(wrapper.get('[data-testid="line-for-reader"]').element)
        expect(wrapper.get('[data-testid="line-for-reader"]').text()).toBe(YAYO_SPEECH)
      })
    })

    it('「改成…」送出後換問另一條魚，前一條的錯誤才回來：不顯示在新的魚（再審三第 2 項）', async () => {
      const wrapper = await mountAsking({
        collection: [
          { fish_id: 2, number: 1, my: { ...WRITTEN_MY, food_category: 'rahet' } },
          { fish_id: 14, number: 2, my: {} },
        ],
      })
      await openPhotos('yayo')
      await askFish(wrapper, 0)
      await dialogButton(wrapper, '改成 oyod').trigger('click')
      const options = inertia.post.mock.calls.at(-1)[2]

      await dialog(wrapper).get('[data-testid="ask-another"]').trigger('click')
      await finishTyping()
      await askFish(wrapper, 1)
      options.onError({ value: '請選一個選項' })
      options.onFinish()
      await flushPromises()

      expect(dialog(wrapper).find('[data-testid="change-notice"]').exists()).toBe(false)
    })

    it('從圖鑑打開記錄視窗、三題讀不到：寫「讀不到你的記錄」並可「再試一次」', async () => {
      const wrapper = await mountAsking()
      await editFromCollection(wrapper, 0)
      inertia.reload.mock.calls.at(-1)[0].onFinish()
      await flushPromises()
      const recordPanel = () => wrapper.get('[data-testid="record-panel"]')

      expect(recordPanel().text()).toContain('讀不到你的記錄')
      await recordPanel()
        .findAll('button')
        .find((b) => b.text() === '再試一次')
        .trigger('click')
      expect(inertia.reload).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: { record_fish: 2 } })
      )
    })

    it('換問另一條魚：不沿用前一條「改成…」的錯誤訊息（再審第 2 項）', async () => {
      const wrapper = await mountAsking({
        collection: [
          { fish_id: 2, number: 1, my: { ...WRITTEN_MY, food_category: 'rahet' } },
          { fish_id: 14, number: 2, my: {} },
        ],
      })
      await openPhotos('yayo')
      await askFish(wrapper, 0)
      await dialogButton(wrapper, '改成 oyod').trigger('click')
      const options = inertia.post.mock.calls.at(-1)[2]
      options.onError({ value: '請選一個選項' })
      options.onFinish()
      await flushPromises()

      await dialog(wrapper).get('[data-testid="ask-another"]').trigger('click')
      await finishTyping()
      await askFish(wrapper, 1)

      expect(dialog(wrapper).find('[data-testid="change-notice"]').exists()).toBe(false)
    })

    it('在別的部落：有說法也不出現「改成…」（只改自己部落的記錄）', async () => {
      const speech = { ...SPEECH, iratay: { ...SPEECH.iratay } }
      const fish = FISH_WITH_YAYO.map((item) =>
        item.id === 2
          ? {
              ...item,
              results: {
                food_category: { iratay: [{ value: 'oyod', count: 2 }] },
                processing_method: {},
              },
            }
          : item
      )
      const wrapper = await mountAsking({
        fish_speech: speech,
        island_fish: fish,
        collection: [{ fish_id: 2, number: 1, my: { ...WRITTEN_MY, food_category: 'rahet' } }],
      })

      await openPhotos('iratay')
      await askFish(wrapper, 0)

      expect(cells(wrapper, 'food_category')).toEqual(['rahet', 'oyod'])
      expect(dialog(wrapper).find('[data-testid="change-food_category"]').exists()).toBe(false)
    })

    it('這個部落沒有、別的部落有：照樣請回家問老人家，不指引去別的部落；兩題都寫「還沒有人說」', async () => {
      const wrapper = await mountAsking()

      await openPhotos('ivalino')
      await askFish(wrapper, 0)

      expect(npcLine(wrapper)).toBe(NOBODY_LINE)
      expect(npcLine(wrapper)).not.toContain('iratay')
      expect(cells(wrapper, 'food_category')).toEqual(['oyod', '還沒有人說'])
      expect(cells(wrapper, 'processing_method')).toEqual(['剝皮', '還沒有人說'])
    })

    it('全島都沒有：說全島還沒有人說過', async () => {
      const wrapper = await mountAsking()

      await openPhotos('yayo')
      await askFish(wrapper, 1)

      expect(npcLine(wrapper)).toBe(NOBODY_LINE)
    })

    it('「好」關掉對話框', async () => {
      const wrapper = await mountAsking()
      await openPhotos('yayo')
      await askFish(wrapper, 0)

      await dialog(wrapper).get('[data-testid="answer-done"]').trigger('click')

      expect(dialog(wrapper).exists()).toBe(false)
    })
  })
  describe('#243 釣魚的叔叔', () => {
    const TAUGHT_KEY = 'island.uncleTaught.7'
    // #241 AC 14：第一次教四段釣法；再聊說四段的重點（一段）
    const RULES = '先抓寄居蟹當餌，到水邊按『釣魚』；浮標沉下快按『拉竿』，拉線時讓黑線停在綠色。'
    const INTRO = [
      '釣魚要先有餌。沙灘上在爬的小影子是寄居蟹，抓一隻來。',
      '有餌了，走到水邊按『釣魚』把線甩出去。',
      '浮標沉下去就快按『拉竿』，慢了魚就跑了。',
      '拉線時讓黑線停在綠色，太緊線會斷，太鬆魚會跑。',
    ]
    const NET_FULL = '網袋滿了，帶回部落問問看吧。'
    /** 角色走進或離開釣點格（3D 畫面回報第幾格或 null） */
    const enterFishingSpot = async (index) => {
      sceneOptions().onFishingSpotChange(index)
      await flushPromises()
      await finishTyping()
    }
    /** 角色走到或離開叔叔旁邊（3D 畫面回報第幾格的叔叔或 null；在水邊時 3D 畫面回報 null） */
    const nearUncle = async (index) => {
      sceneOptions().onUncleChange(index)
      await flushPromises()
    }
    const npcLine = (wrapper) => wrapper.get('[data-testid="npc-line"]').text()
    const playerLine = (wrapper) => wrapper.get('[data-testid="player-line"]').text()
    const npcName = (wrapper) => wrapper.get('[data-testid="npc-name"]').text()
    const lastUncleLine = () => scene.showUncleLine.mock.calls.at(-1)?.[0]

    afterEach(() => vi.restoreAllMocks())

    it('第一次走進釣點格：對話框自動打開，釣魚的叔叔依序說四段釣法，按完關掉（#241 AC 14）', async () => {
      const wrapper = await mountPage()

      await enterFishingSpot(3)
      expect(dialog(wrapper).exists()).toBe(true)
      expect(npcName(wrapper)).toBe('釣魚的叔叔')
      expect(npcLine(wrapper)).toBe('釣魚要先有餌。沙灘上在爬的小影子是寄居蟹，抓一隻來。')
      expect(wrapper.get('[data-testid="line-for-reader"]').text()).toBe(INTRO[0])

      await pressSpace()
      expect(npcLine(wrapper)).toBe('有餌了，走到水邊按『釣魚』把線甩出去。')
      await pressSpace()
      expect(npcLine(wrapper)).toBe('浮標沉下去就快按『拉竿』，慢了魚就跑了。')
      await pressSpace()
      expect(npcLine(wrapper)).toBe('拉線時讓黑線停在綠色，太緊線會斷，太鬆魚會跑。')
      expect(npcName(wrapper)).toBe('釣魚的叔叔')

      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('字在跑時按空白鍵先整句顯示、點對話框空白處也是下一句（AC 9 同 #232）', async () => {
      const wrapper = await mountPage()
      sceneOptions().onFishingSpotChange(0)
      await flushPromises()

      await pressSpaceOnce()
      expect(npcLine(wrapper)).toBe(INTRO[0])
      await clickDialog(wrapper)
      expect(npcLine(wrapper)).toBe(INTRO[1])
    })

    it('自動打開那一刻就記下已教過；之後再走進釣點格不自動打開，叔叔頭上出現短話，走出去就消失（AC 11）', async () => {
      const wrapper = await mountPage()

      await enterFishingSpot(3)
      expect(window.localStorage.getItem(TAUGHT_KEY)).not.toBeNull()
      expect(lastUncleLine()).not.toBe(3)
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await pressSpace()
      await enterFishingSpot(null)

      await enterFishingSpot(5)
      expect(dialog(wrapper).exists()).toBe(false)
      expect(lastUncleLine()).toBe(5)

      await enterFishingSpot(null)
      expect(lastUncleLine()).toBeNull()
    })

    it('中途關掉或走開也算教過：重新整理後再走進釣點格不自動打開（AC 11）', async () => {
      await mountPage()
      await enterFishingSpot(0)
      await enterFishingSpot(null)
      mounted.splice(0).forEach((page) => page.unmount())
      scene.createIslandScene.mockClear()

      const wrapper = await mountPage()
      await enterFishingSpot(0)

      expect(dialog(wrapper).exists()).toBe(false)
      expect(lastUncleLine()).toBe(0)
    })

    it('「已教過」依角色分開：別的角色在同一台瀏覽器第一次走進釣點格照樣自動打開', async () => {
      window.localStorage.setItem(TAUGHT_KEY, '1')
      const wrapper = await mountPage({ character_id: 8 })

      await enterFishingSpot(0)

      expect(dialog(wrapper).exists()).toBe(true)
      expect(npcLine(wrapper)).toBe(INTRO[0])
      expect(window.localStorage.getItem('island.uncleTaught.8')).not.toBeNull()
    })

    it('瀏覽器儲存讀不到時當成已教過：不自動打開，頭上出現短話（質疑 6）', async () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('SecurityError')
      })
      const wrapper = await mountPage()

      await enterFishingSpot(0)

      expect(dialog(wrapper).exists()).toBe(false)
      expect(lastUncleLine()).toBe(0)
    })

    it('瀏覽器儲存寫不進去時也當成已教過：不自動打開（質疑 6）', async () => {
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('QuotaExceededError')
      })
      const wrapper = await mountPage()

      await enterFishingSpot(0)

      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('在叔叔旁邊、不在水邊：橫條顯示「釣魚的叔叔」＋「按空白鍵」；按空白鍵說規矩，按完關掉（AC 11）', async () => {
      window.localStorage.setItem(TAUGHT_KEY, '1')
      const wrapper = await mountPage()
      await enterFishingSpot(0)

      await nearUncle(0)
      expect(prompt(wrapper).text()).toContain('釣魚的叔叔')
      expect(prompt(wrapper).text()).toContain('按空白鍵')

      const event = await pressSpace()
      expect(event.defaultPrevented).toBe(true)
      expect(npcName(wrapper)).toBe('釣魚的叔叔')
      expect(npcLine(wrapper)).toBe(RULES)
      expect(scene.cast).not.toHaveBeenCalled()

      await pressSpace()
      expect(dialog(wrapper).exists()).toBe(false)
      expect(prompt(wrapper).text()).toContain('釣魚的叔叔')

      await nearUncle(null)
      expect(prompt(wrapper).exists()).toBe(false)
    })

    it('觸控裝置寫「點一下對方」；點叔叔（3D 畫面回報）打開對話（AC 11）', async () => {
      mockTouch(true)
      window.localStorage.setItem(TAUGHT_KEY, '1')
      const wrapper = await mountPage()
      await enterFishingSpot(0)
      await nearUncle(0)

      expect(prompt(wrapper).text()).toContain('點一下對方')
      sceneOptions().onUncleTap()
      await flushPromises()
      await finishTyping()

      expect(npcLine(wrapper)).toBe(RULES)
    })

    it('點橫條也打開對話', async () => {
      window.localStorage.setItem(TAUGHT_KEY, '1')
      const wrapper = await mountPage()
      await enterFishingSpot(0)
      await nearUncle(0)

      await prompt(wrapper).trigger('click')
      await finishTyping()

      expect(npcLine(wrapper)).toBe(RULES)
    })

    it('網袋滿了：叔叔說「網袋滿了，帶回部落問問看吧。」（AC 11）', async () => {
      window.localStorage.setItem(TAUGHT_KEY, '1')
      const wrapper = await mountPage({ net: [1, 2, 14] })
      await enterFishingSpot(0)
      await nearUncle(0)

      await pressSpace()

      expect(npcLine(wrapper)).toBe(NET_FULL)
    })

    it('走開叔叔旁邊時對話框關掉', async () => {
      window.localStorage.setItem(TAUGHT_KEY, '1')
      const wrapper = await mountPage()
      await enterFishingSpot(0)
      await nearUncle(0)
      await pressSpace()

      await nearUncle(null)

      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('在水邊（也在叔叔旁邊）時空白鍵照 #233 是甩竿，不會叫出叔叔；橫條是釣點（AC 11，規格修訂 2）', async () => {
      window.localStorage.setItem(TAUGHT_KEY, '1')
      const wrapper = await mountPage()
      await enterFishingSpot(0)
      await nearUncle(0)
      sceneOptions().onBeachChange({ tribe: 'iratay', name: '釣點' })
      await flushPromises()
      await holdBait()

      expect(prompt(wrapper).text()).toContain('釣點')
      expect(prompt(wrapper).text()).not.toContain('釣魚的叔叔')
      await pressSpace()

      expect(scene.cast).toHaveBeenCalledTimes(1)
      expect(dialog(wrapper).exists()).toBe(false)
    })

    it('在水邊點叔叔（3D 畫面回報）也能打開對話（規格修訂 2）', async () => {
      window.localStorage.setItem(TAUGHT_KEY, '1')
      const wrapper = await mountPage()
      await enterFishingSpot(0)
      await nearUncle(0)
      sceneOptions().onBeachChange({ tribe: 'iratay', name: '釣點' })
      await flushPromises()

      sceneOptions().onUncleTap()
      await flushPromises()
      await finishTyping()

      expect(npcName(wrapper)).toBe('釣魚的叔叔')
      expect(npcLine(wrapper)).toBe(RULES)
      expect(scene.cast).not.toHaveBeenCalled()
    })

    it('甩竿中點叔叔聊天，上鉤結束時換成找到魚的對話（AC 4 不被叔叔對話蓋住，宮城規格修訂 2 審查 1）', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0)
      window.localStorage.setItem(TAUGHT_KEY, '1')
      const wrapper = await mountPage()
      await enterFishingSpot(0)
      await nearUncle(0)
      sceneOptions().onBeachChange({ tribe: 'iratay', name: '釣點' })
      await flushPromises()
      await holdBait()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)

      sceneOptions().onUncleTap()
      await flushPromises()
      await finishTyping()
      expect(npcLine(wrapper)).toBe(RULES)

      await castDone()
      expect(npcLine(wrapper)).toBe('你找到一條魚！')
      expect(wrapper.find('[data-testid="found-photo"]').exists()).toBe(true)
      await pressSpace()
      expect(wrapper.find('[data-testid="npc-name"]').exists()).toBe(false)
      expect(wrapper.get('[data-testid="spot-dialog-speaker"]').text()).toBe('阿海')
      expect(playerLine(wrapper)).toBe('這條要帶回去嗎？')
    })

    it('第一次自動打開時走到水邊：教學對話框關掉，水邊照常可以甩竿', async () => {
      const wrapper = await mountPage()
      await enterFishingSpot(0)
      expect(dialog(wrapper).exists()).toBe(true)

      sceneOptions().onBeachChange({ tribe: 'iratay', name: '釣點' })
      await flushPromises()
      expect(dialog(wrapper).exists()).toBe(false)

      await holdBait()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)
    })
  })
  describe('#241 寄居蟹與餌（步驟 1）', () => {
    const TAUGHT_KEY = 'island.uncleTaught.7'
    const reachBeach = async (on = true) => {
      sceneOptions().onBeachChange(on ? { tribe: 'iratay', name: '釣點' } : null)
      await flushPromises()
    }
    const nearCrab = async (near) => {
      sceneOptions().onCrabChange(near)
      await flushPromises()
    }
    const enterSpot = async (index) => {
      sceneOptions().onFishingSpotChange(index)
      await flushPromises()
    }
    const castButton = (wrapper) => prompt(wrapper).get('[data-testid="cast-button"]')
    const announced = (wrapper) => wrapper.get('[data-testid="island-announcer"]').text()

    beforeEach(() => {
      window.localStorage.setItem(TAUGHT_KEY, '1')
      scene.grabCrab.mockReturnValue(true)
    })
    afterEach(() => vi.restoreAllMocks())

    it('走到寄居蟹旁邊：橫條是「寄居蟹」＋「傳統的魚餌」＋「抓寄居蟹」；按了那一隻被抓走、手上有餌（AC 5）', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      await nearCrab(true)

      expect(prompt(wrapper).text()).toContain('寄居蟹')
      expect(prompt(wrapper).text()).toContain('傳統的魚餌')
      await prompt(wrapper).get('[data-testid="grab-crab"]').trigger('click')

      expect(scene.grabCrab).toHaveBeenCalledTimes(1)
      await nearCrab(false)
      await reachBeach()
      expect(prompt(wrapper).text()).toContain('手上有一隻寄居蟹。按『釣魚』朝海裡甩竿')
    })

    it('在寄居蟹旁邊按空白鍵也是抓（AC 5）；擋掉網頁捲動', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      await nearCrab(true)

      const event = await pressSpace()

      expect(event.defaultPrevented).toBe(true)
      expect(scene.grabCrab).toHaveBeenCalledTimes(1)
      expect(prompt(wrapper).text()).toContain('手上已經有一隻了')
    })

    it('點寄居蟹（3D 畫面回報）：沒有餌時抓，有餌時不算點到（照點地面走過去）（AC 6 優先序）', async () => {
      await mountPage()
      await enterSpot(0)
      await nearCrab(true)
      expect(sceneOptions().crabTappable()).toBe(true)

      sceneOptions().onCrabTap()
      await flushPromises()

      expect(scene.grabCrab).toHaveBeenCalledTimes(1)
      expect(sceneOptions().crabTappable()).toBe(false)
    })

    it('不在寄居蟹旁邊時點不到寄居蟹', async () => {
      await mountPage()
      await enterSpot(0)

      expect(sceneOptions().crabTappable()).toBe(false)
    })

    it('3D 畫面說那一隻已經不在（剛好重新分配）：手上沒有餌', async () => {
      scene.grabCrab.mockReturnValue(false)
      const wrapper = await mountPage()
      await enterSpot(0)
      await nearCrab(true)

      await pressSpace()

      expect(prompt(wrapper).text()).toContain('傳統的魚餌')
      expect(prompt(wrapper).find('[data-testid="grab-crab"]').exists()).toBe(true)
    })

    it('手上已經有一隻時走到別隻旁邊：「寄居蟹」＋「手上已經有一隻了」，沒有抓的按鈕，空白鍵不做事（AC 6）', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      await nearCrab(true)
      await pressSpace()
      await nearCrab(false)
      await nearCrab(true)

      expect(prompt(wrapper).text()).toContain('寄居蟹')
      expect(prompt(wrapper).text()).toContain('手上已經有一隻了')
      expect(prompt(wrapper).find('[data-testid="grab-crab"]').exists()).toBe(false)
      await pressSpace()
      expect(scene.grabCrab).toHaveBeenCalledTimes(1)
    })

    it('水邊沒有餌：說明「先在這裡的海邊抓一隻寄居蟹當餌」、按鈕「先抓寄居蟹當餌」不能按，空白鍵不甩竿（AC 7）', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      await reachBeach()

      expect(prompt(wrapper).text()).toContain('先在這裡的海邊抓一隻寄居蟹當餌')
      expect(castButton(wrapper).text()).toBe('先抓寄居蟹當餌')
      expect(castButton(wrapper).attributes('disabled')).toBeDefined()
      await pressSpace()
      expect(scene.cast).not.toHaveBeenCalled()
    })

    it('水邊旁邊有寄居蟹、沒有餌：先顯示寄居蟹橫條；抓到後換成水邊橫條，再按空白鍵就甩竿（AC 6 優先序）', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      await reachBeach()
      await nearCrab(true)
      expect(prompt(wrapper).text()).toContain('傳統的魚餌')

      await pressSpace()
      expect(scene.cast).not.toHaveBeenCalled()
      expect(prompt(wrapper).text()).toContain('手上有一隻寄居蟹。按『釣魚』朝海裡甩竿')
      expect(prompt(wrapper).text()).not.toContain('手上已經有一隻了')
      expect(castButton(wrapper).text()).toBe('釣魚')
      expect(castButton(wrapper).attributes('disabled')).toBeUndefined()

      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)
    })

    it('抓到寄居蟹：在水邊時焦點移到「釣魚」，報讀念「抓到一隻寄居蟹」（AC 15）', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      await reachBeach()
      await nearCrab(true)

      await pressSpace()

      expect(document.activeElement).toBe(castButton(wrapper).element)
      expect(announced(wrapper)).toBe('抓到一隻寄居蟹')
    })

    it('抓到寄居蟹時不在水邊：焦點留在原處，報讀照樣念（AC 15）', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      await nearCrab(true)
      const before = document.activeElement

      await pressSpace()

      expect(document.activeElement).toBe(before)
      expect(announced(wrapper)).toBe('抓到一隻寄居蟹')
    })

    it('網袋滿了：有餌也顯示「網袋滿了，先回部落」、不能甩竿（AC 7）', async () => {
      const wrapper = await mountPage({ net: [1, 2, 14] })
      await enterSpot(0)
      await nearCrab(true)
      await pressSpace()
      await nearCrab(false)
      await reachBeach()

      expect(prompt(wrapper).text()).toContain('網袋滿了，先回部落')
      expect(castButton(wrapper).attributes('disabled')).toBeDefined()
      await pressSpace()
      expect(scene.cast).not.toHaveBeenCalled()
    })

    it('網袋滿了在水邊抓到寄居蟹：可以抓、仍不能甩竿；焦點移到水邊橫條（「釣魚」不能按、接不到焦點），報讀照樣念（AC 7、15）', async () => {
      const wrapper = await mountPage({ net: [1, 2, 14] })
      await enterSpot(0)
      await reachBeach()
      await nearCrab(true)

      await pressSpace()

      expect(scene.grabCrab).toHaveBeenCalledTimes(1)
      expect(castButton(wrapper).attributes('disabled')).toBeDefined()
      expect(document.activeElement).toBe(prompt(wrapper).element)
      expect(announced(wrapper)).toBe('抓到一隻寄居蟹')
      await pressSpace()
      expect(scene.cast).not.toHaveBeenCalled()
    })

    it('走出這個釣點格，手上的寄居蟹就沒了；走回來要重新抓（AC 8）', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      await nearCrab(true)
      await pressSpace()
      await nearCrab(false)

      await enterSpot(null)
      await enterSpot(0)
      await reachBeach()

      expect(prompt(wrapper).text()).toContain('先在這裡的海邊抓一隻寄居蟹當餌')
    })

    it('從一個釣點格直接走進另一格也沒了（AC 8）', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      await nearCrab(true)
      await pressSpace()
      await nearCrab(false)

      await enterSpot(1)
      await reachBeach()

      expect(prompt(wrapper).text()).toContain('先在這裡的海邊抓一隻寄居蟹當餌')
    })

    it('甩竿釣到魚：餌用掉，關掉對話後水邊要再抓一隻（步驟 1 一定釣到）', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0)
      const wrapper = await mountPage()
      await enterSpot(0)
      await reachBeach()
      await nearCrab(true)
      await pressSpace()
      await nearCrab(false)
      await pressSpace()
      await castDone()
      expect(dialog(wrapper).exists()).toBe(true)

      await pressSpace()
      await pressSpace()
      await pressSpace()
      sceneOptions().onBeachChange(null)
      await reachBeach()

      expect(dialog(wrapper).exists()).toBe(false)
      expect(prompt(wrapper).text()).toContain('先在這裡的海邊抓一隻寄居蟹當餌')
    })

    it('甩竿中：不顯示寄居蟹橫條（AC 6 優先序）', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      await reachBeach()
      await nearCrab(true)
      await pressSpace()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)

      await nearCrab(false)
      await nearCrab(true)

      expect(prompt(wrapper).text()).not.toContain('手上已經有一隻了')
      expect(prompt(wrapper).text()).not.toContain('傳統的魚餌')
      expect(castButton(wrapper).exists()).toBe(true)
    })

    it('沒有餌時寄居蟹旁邊優先於叔叔旁邊；有餌時是「手上已經有一隻了」，走開寄居蟹後回到叔叔（AC 6 優先序）', async () => {
      const wrapper = await mountPage()
      await enterSpot(0)
      sceneOptions().onUncleChange(0)
      await nearCrab(true)
      await flushPromises()

      expect(prompt(wrapper).text()).toContain('傳統的魚餌')
      expect(prompt(wrapper).text()).not.toContain('釣魚的叔叔')
      await pressSpace()
      expect(prompt(wrapper).text()).toContain('手上已經有一隻了')

      await nearCrab(false)
      expect(prompt(wrapper).text()).toContain('釣魚的叔叔')
    })
  })

  describe('#241 拉竿與拉線（步驟 2）', () => {
    const TAUGHT_KEY = 'island.uncleTaught.7'
    const reachBeach = async (on = true) => {
      sceneOptions().onBeachChange(on ? { tribe: 'iratay', name: '釣點' } : null)
      await flushPromises()
    }
    const castButton = (wrapper) => prompt(wrapper).get('[data-testid="cast-button"]')
    const hookButton = (wrapper) => prompt(wrapper).find('[data-testid="hook-button"]')
    const reelPanel = (wrapper) => wrapper.find('[data-testid="reel-panel"]')
    const reelButton = (wrapper) => reelPanel(wrapper).get('[data-testid="reel-button"]')
    const announced = (wrapper) => wrapper.get('[data-testid="island-announcer"]').text()
    const progressOf = (wrapper) =>
      Number(reelPanel(wrapper).get('[data-testid="reel-progress"]').attributes('aria-valuenow'))
    const lineAt = (wrapper) =>
      parseFloat(
        reelPanel(wrapper)
          .get('[data-testid="reel-line"]')
          .attributes('style')
          .match(/left:\s*([\d.]+)%/)[1]
      )
    /** 拉線的時間往前走 ms 毫秒（requestAnimationFrame 換成假的，每 16 毫秒一張） */
    const elapse = async (ms) => {
      vi.advanceTimersByTime(ms)
      await flushPromises()
    }
    /** 進釣點格、到水邊、抓一隻寄居蟹、甩竿（還沒有魚咬） */
    const castWithBait = async () => {
      sceneOptions().onFishingSpotChange(0)
      await flushPromises()
      await reachBeach()
      await holdBait()
      await pressSpace()
      expect(scene.cast).toHaveBeenCalledTimes(1)
    }
    const bite = async () => {
      sceneOptions().onCastBite()
      await flushPromises()
    }
    /** 甩竿、浮標沉下、按空白鍵拉竿，進入拉線（只按一次，不等字跑完：等字會讓拉線的時間一起往前走） */
    const startReeling = async (wrapper) => {
      await castWithBait()
      await bite()
      await pressSpaceOnce()
      expect(reelPanel(wrapper).exists()).toBe(true)
    }
    const press = async (wrapper) => {
      await reelButton(wrapper).trigger('pointerdown', { pointerId: 1 })
    }
    const release = async (wrapper) => {
      await reelButton(wrapper).trigger('pointerup', { pointerId: 1 })
    }

    beforeEach(() => {
      // 外層已裝了只換 setInterval 的假時鐘：先拆掉，再連 requestAnimationFrame 一起換
      vi.useRealTimers()
      vi.useFakeTimers({
        toFake: [
          'setInterval',
          'clearInterval',
          'requestAnimationFrame',
          'cancelAnimationFrame',
          'performance',
        ],
      })
      window.localStorage.setItem(TAUGHT_KEY, '1')
      // 魚不猛拉、抽到第一條魚
      vi.spyOn(Math, 'random').mockReturnValue(0.99)
    })
    afterEach(() => vi.restoreAllMocks())

    describe('沒魚咬（AC 9）', () => {
      it('橫條「沒有魚來咬」＋「寄居蟹還在，再甩一次」＋「釣魚」；餌留著，按空白鍵再甩一次、提示消失', async () => {
        const wrapper = await mountPage()
        await castWithBait()

        sceneOptions().onCastNoBite()
        await flushPromises()

        expect(prompt(wrapper).text()).toContain('沒有魚來咬')
        expect(prompt(wrapper).text()).toContain('寄居蟹還在，再甩一次')
        expect(castButton(wrapper).text()).toBe('釣魚')
        expect(castButton(wrapper).attributes('disabled')).toBeUndefined()
        await pressSpace()
        expect(scene.cast).toHaveBeenCalledTimes(2)
        expect(prompt(wrapper).text()).not.toContain('沒有魚來咬')
      })

      it('焦點移到「釣魚」，報讀念標題與說明（AC 15）', async () => {
        const wrapper = await mountPage()
        await castWithBait()

        sceneOptions().onCastNoBite()
        await flushPromises()

        expect(document.activeElement).toBe(castButton(wrapper).element)
        expect(announced(wrapper)).toBe('沒有魚來咬。寄居蟹還在，再甩一次')
      })
    })

    describe('有魚咬、拉竿（AC 10）', () => {
      it('浮標沉下：「有魚上鉤了！」＋「快按拉竿」＋「拉竿」與倒數條；焦點到「拉竿」、報讀念「有魚上鉤了，按拉竿」（AC 15）', async () => {
        const wrapper = await mountPage()
        await castWithBait()

        await bite()

        expect(prompt(wrapper).get('[data-testid="bite-notice"]').text()).toBe('有魚上鉤了！')
        expect(prompt(wrapper).text()).toContain('快按拉竿')
        expect(hookButton(wrapper).text()).toBe('拉竿')
        expect(prompt(wrapper).find('[data-testid="hook-countdown"]').exists()).toBe(true)
        expect(prompt(wrapper).find('[data-testid="cast-button"]').exists()).toBe(false)
        expect(document.activeElement).toBe(hookButton(wrapper).element)
        expect(announced(wrapper)).toBe('有魚上鉤了，按拉竿')
      })

      it('減少動態效果：倒數條改成 3 格、每 0.5 秒少一格，沒有連續動畫的橫條（#279）', async () => {
        vi.stubGlobal('matchMedia', (query) => ({
          matches: query === '(prefers-reduced-motion: reduce)',
        }))
        const wrapper = await mountPage()
        await castWithBait()

        await bite()

        const filled = () =>
          prompt(wrapper).findAll('[data-testid="hook-countdown-cell"][data-filled="true"]').length
        expect(prompt(wrapper).findAll('[data-testid="hook-countdown-cell"]').length).toBe(3)
        expect(prompt(wrapper).find('.island-hook-countdown').exists()).toBe(false)
        expect(filled()).toBe(3)

        vi.advanceTimersByTime(500)
        await flushPromises()
        expect(filled()).toBe(2)

        vi.advanceTimersByTime(500)
        await flushPromises()
        expect(filled()).toBe(1)

        vi.advanceTimersByTime(500)
        await flushPromises()
        expect(filled()).toBe(0)
        expect(prompt(wrapper).findAll('[data-testid="hook-countdown-cell"]').length).toBe(3)
      })

      it('沒開減少動態效果：照舊是連續動畫的橫條，沒有分格（#279）', async () => {
        const wrapper = await mountPage()
        await castWithBait()

        await bite()

        expect(prompt(wrapper).find('.island-hook-countdown').exists()).toBe(true)
        expect(prompt(wrapper).find('[data-testid="hook-countdown-cell"]').exists()).toBe(false)
      })

      it('浮標還沒沉下：沒有「拉竿」，按空白鍵不拉竿', async () => {
        const wrapper = await mountPage()
        await castWithBait()

        await pressSpaceOnce()

        expect(hookButton(wrapper).exists()).toBe(false)
        expect(scene.hook).not.toHaveBeenCalled()
      })

      it('點「拉竿」：叫 3D 畫面拉竿，進入拉線', async () => {
        const wrapper = await mountPage()
        await castWithBait()
        await bite()

        await hookButton(wrapper).trigger('click')

        expect(scene.hook).toHaveBeenCalledTimes(1)
        expect(reelPanel(wrapper).exists()).toBe(true)
      })

      it('按空白鍵也是拉竿；進入拉線：「拉線：讓黑線停在綠色」、焦點到「按住收線」、報讀念（AC 11、15）', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)

        expect(scene.hook).toHaveBeenCalledTimes(1)
        expect(reelPanel(wrapper).text()).toContain('拉線：讓黑線停在綠色')
        expect(reelPanel(wrapper).text()).toContain('太鬆')
        expect(reelPanel(wrapper).text()).toContain('剛好')
        expect(reelPanel(wrapper).text()).toContain('太緊')
        expect(reelButton(wrapper).text()).toBe('按住收線')
        expect(document.activeElement).toBe(reelButton(wrapper).element)
        expect(announced(wrapper)).toBe('拉線，按住收線，讓力道停在剛好')
      })

      it('3D 畫面說拉不到（剛好過了 1.5 秒）：不進入拉線', async () => {
        scene.hook.mockReturnValue(false)
        const wrapper = await mountPage()
        await castWithBait()
        await bite()

        await hookButton(wrapper).trigger('click')

        expect(reelPanel(wrapper).exists()).toBe(false)
      })

      it('1.5 秒內沒拉竿：「魚跑掉了」＋「寄居蟹被吃掉了，再抓一隻試試」，餌用掉、按鈕「先抓寄居蟹當餌」不能按', async () => {
        const wrapper = await mountPage()
        await castWithBait()
        await bite()

        sceneOptions().onCastLate()
        await flushPromises()

        expect(prompt(wrapper).text()).toContain('魚跑掉了')
        expect(prompt(wrapper).text()).toContain('寄居蟹被吃掉了，再抓一隻試試')
        expect(hookButton(wrapper).exists()).toBe(false)
        expect(castButton(wrapper).text()).toBe('先抓寄居蟹當餌')
        expect(castButton(wrapper).attributes('disabled')).toBeDefined()
        await pressSpace()
        expect(scene.cast).toHaveBeenCalledTimes(1)
      })

      it('魚跑掉：「先抓寄居蟹當餌」不能按，焦點移到橫條；報讀念標題與說明（AC 15）', async () => {
        const wrapper = await mountPage()
        await castWithBait()
        await bite()

        sceneOptions().onCastLate()
        await flushPromises()

        expect(document.activeElement).toBe(prompt(wrapper).element)
        expect(announced(wrapper)).toBe('魚跑掉了。寄居蟹被吃掉了，再抓一隻試試')
      })

      it('結果提示在抓到寄居蟹時消失，可以再甩（AC 13 結果提示）', async () => {
        const wrapper = await mountPage()
        await castWithBait()
        await bite()
        sceneOptions().onCastLate()
        await flushPromises()

        // 結果橫條的按鈕不能按、空白鍵不做事（AC 6），去點旁邊那隻寄居蟹
        sceneOptions().onCrabChange(true)
        sceneOptions().onCrabTap()
        sceneOptions().onCrabChange(false)
        await flushPromises()

        expect(prompt(wrapper).text()).not.toContain('魚跑掉了')
        expect(prompt(wrapper).text()).toContain('手上有一隻寄居蟹')
        await pressSpace()
        expect(scene.cast).toHaveBeenCalledTimes(2)
      })

      it('結果提示在離開水邊時消失', async () => {
        const wrapper = await mountPage()
        await castWithBait()
        sceneOptions().onCastNoBite()
        await flushPromises()

        await reachBeach(false)
        await reachBeach()

        expect(prompt(wrapper).text()).not.toContain('沒有魚來咬')
        expect(prompt(wrapper).text()).toContain('手上有一隻寄居蟹')
      })
    })

    describe('拉線（AC 11、12）', () => {
      it('按住收線黑線往右（緊）、放開往左（鬆）', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)
        const start = lineAt(wrapper)

        await press(wrapper)
        await elapse(300)
        const held = lineAt(wrapper)
        await release(wrapper)
        await elapse(300)

        expect(held).toBeGreaterThan(start)
        expect(lineAt(wrapper)).toBeLessThan(held)
      })

      it('一按一放讓黑線停在綠色：累積 3 秒釣到，餌用掉、收線、打開「你找到一條魚！」，只抽一條魚', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)

        // 按 0.25 秒（＋10）、放 0.35 秒（－10.5）：力道在 44～55 之間來回，一直在綠色
        for (let i = 0; i < 8 && reelPanel(wrapper).exists(); i += 1) {
          await press(wrapper)
          await elapse(250)
          if (!reelPanel(wrapper).exists()) break
          if (i === 1) expect(progressOf(wrapper)).toBeGreaterThan(0)
          await release(wrapper)
          await elapse(350)
        }

        expect(reelPanel(wrapper).exists()).toBe(false)
        expect(scene.endCast).toHaveBeenCalledTimes(1)
        expect(dialog(wrapper).exists()).toBe(true)
        await finishTyping()
        expect(wrapper.get('[data-testid="npc-line"]').text()).toBe('你找到一條魚！')
        expect(inertia.post).toHaveBeenCalledTimes(1)
        await pressSpace()
        await pressSpace()
        await pressSpace()
        await reachBeach(false)
        await reachBeach()
        expect(prompt(wrapper).text()).toContain('先在這裡的海邊抓一隻寄居蟹當餌')
      })

      it('一直按住：進入紅色時報讀念「太緊」，紅色連續 1 秒「線斷了，魚跑掉了」，餌用掉、收線、沒有釣到魚', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)

        // 按住每秒 +25：45 到 70 要 1 秒，再 1 秒線斷
        await press(wrapper)
        await elapse(1200)
        expect(announced(wrapper)).toBe('太緊')
        await elapse(1100)

        expect(reelPanel(wrapper).exists()).toBe(false)
        expect(scene.endCast).toHaveBeenCalledTimes(1)
        expect(prompt(wrapper).text()).toContain('線斷了，魚跑掉了')
        expect(prompt(wrapper).text()).toContain('寄居蟹被吃掉了，再抓一隻試試')
        expect(castButton(wrapper).text()).toBe('先抓寄居蟹當餌')
        expect(dialog(wrapper).exists()).toBe(false)
        expect(inertia.post).not.toHaveBeenCalled()
        expect(document.activeElement).toBe(prompt(wrapper).element)
        expect(announced(wrapper)).toBe('線斷了，魚跑掉了。寄居蟹被吃掉了，再抓一隻試試')
      })

      it('一直不按：進入黃色時報讀念「太鬆」，黃色連續 2 秒「魚脫鉤跑掉了」，餌用掉', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)

        await elapse(800)
        expect(announced(wrapper)).toBe('太鬆')
        await elapse(2100)

        expect(reelPanel(wrapper).exists()).toBe(false)
        expect(prompt(wrapper).text()).toContain('魚脫鉤跑掉了')
        expect(prompt(wrapper).text()).toContain('寄居蟹被吃掉了，再抓一隻試試')
        expect(castButton(wrapper).attributes('disabled')).toBeDefined()
      })

      it('區間改變時才念（回到綠色念「剛好」），焦點不動（AC 15）', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)

        await elapse(800)
        expect(announced(wrapper)).toBe('太鬆')
        await press(wrapper)
        await elapse(300)

        expect(announced(wrapper)).toBe('剛好')
        expect(document.activeElement).toBe(reelButton(wrapper).element)
      })

      it('進度條：還沒進綠色累積時是 0，離開綠色時停住不歸零', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)
        expect(progressOf(wrapper)).toBe(0)

        await elapse(800)
        const atSlack = progressOf(wrapper)
        await elapse(500)

        expect(atSlack).toBeGreaterThan(0)
        expect(progressOf(wrapper)).toBe(atSlack)
      })

      it('鍵盤：在「按住收線」上按住空白鍵等於按住（連發不重算），放開等於放開；不觸發甩竿', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)
        const start = lineAt(wrapper)

        await reelButton(wrapper).trigger('keydown', { key: ' ' })
        await reelButton(wrapper).trigger('keydown', { key: ' ', repeat: true })
        await elapse(300)
        const held = lineAt(wrapper)
        await reelButton(wrapper).trigger('keyup', { key: ' ' })
        await elapse(300)

        expect(held).toBeGreaterThan(start)
        expect(lineAt(wrapper)).toBeLessThan(held)
        expect(scene.cast).toHaveBeenCalledTimes(1)
      })

      it('鍵盤：Enter 也等於按住', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)
        const start = lineAt(wrapper)

        await reelButton(wrapper).trigger('keydown', { key: 'Enter' })
        await elapse(300)

        expect(lineAt(wrapper)).toBeGreaterThan(start)
      })

      it('手指滑出按鈕仍算按住；指標被取消（pointercancel）算放開', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)

        await press(wrapper)
        await reelButton(wrapper).trigger('pointerleave', { pointerId: 1 })
        await elapse(200)
        const held = lineAt(wrapper)
        await reelButton(wrapper).trigger('pointercancel', { pointerId: 1 })
        await elapse(200)

        expect(held).toBeGreaterThan(45)
        expect(lineAt(wrapper)).toBeLessThan(held)
      })

      it('失去指標（lostpointercapture）、按鈕失去焦點、視窗失去焦點都算放開', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)

        for (const leave of [
          () => reelButton(wrapper).trigger('lostpointercapture', { pointerId: 1 }),
          () => reelButton(wrapper).trigger('blur'),
          () => window.dispatchEvent(new Event('blur')),
        ]) {
          await press(wrapper)
          await elapse(100)
          await leave()
          await flushPromises()
          const released = lineAt(wrapper)
          await elapse(100)
          expect(lineAt(wrapper)).toBeLessThan(released)
        }
      })
    })

    describe('失敗時旁邊還有寄居蟹（宮城第 2 步審查 1）', () => {
      const nearCrab = async (near) => {
        sceneOptions().onCrabChange(near)
        await flushPromises()
      }

      it('拉竿太慢：結果提示不被寄居蟹橫條蓋住，焦點在結果橫條；按鈕不能按，空白鍵不做事（AC 6）', async () => {
        const wrapper = await mountPage()
        await castWithBait()
        await nearCrab(true)
        await bite()

        sceneOptions().onCastLate()
        await flushPromises()

        expect(prompt(wrapper).text()).toContain('魚跑掉了')
        expect(prompt(wrapper).text()).toContain('寄居蟹被吃掉了，再抓一隻試試')
        expect(prompt(wrapper).text()).not.toContain('傳統的魚餌')
        expect(document.activeElement).toBe(prompt(wrapper).element)

        await pressSpace()
        expect(scene.grabCrab).toHaveBeenCalledTimes(1)
        expect(scene.cast).toHaveBeenCalledTimes(1)
        expect(prompt(wrapper).text()).toContain('魚跑掉了')
      })

      it('結果提示顯示時點旁邊那隻寄居蟹是抓（AC 6：旁邊那一隻且沒有餌）；抓到後提示消失、空白鍵再甩', async () => {
        const wrapper = await mountPage()
        await castWithBait()
        await nearCrab(true)
        await bite()
        sceneOptions().onCastLate()
        await flushPromises()

        expect(sceneOptions().crabTappable()).toBe(true)
        sceneOptions().onCrabTap()
        await flushPromises()

        expect(scene.grabCrab).toHaveBeenCalledTimes(2)
        expect(prompt(wrapper).text()).not.toContain('魚跑掉了')
        expect(castButton(wrapper).text()).toBe('釣魚')
        await pressSpace()
        expect(scene.cast).toHaveBeenCalledTimes(2)
      })

      it('線斷：結果提示與焦點照樣在結果橫條', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)
        await nearCrab(true)

        await press(wrapper)
        await elapse(2300)

        expect(prompt(wrapper).text()).toContain('線斷了，魚跑掉了')
        expect(prompt(wrapper).text()).not.toContain('傳統的魚餌')
        expect(document.activeElement).toBe(prompt(wrapper).element)
      })

      it('脫鉤：結果提示照樣在結果橫條', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)
        await nearCrab(true)

        await elapse(2900)

        expect(prompt(wrapper).text()).toContain('魚脫鉤跑掉了')
        expect(prompt(wrapper).text()).not.toContain('傳統的魚餌')
      })

      it('沒魚咬（餌還在）：結果提示照樣顯示，空白鍵是再甩一次', async () => {
        const wrapper = await mountPage()
        await castWithBait()
        await nearCrab(true)

        sceneOptions().onCastNoBite()
        await flushPromises()

        expect(prompt(wrapper).text()).toContain('沒有魚來咬')
        await pressSpace()
        expect(scene.cast).toHaveBeenCalledTimes(2)
        expect(scene.grabCrab).toHaveBeenCalledTimes(1)
      })
    })

    describe('取消（AC 13）', () => {
      it('還沒有魚咬時離開水邊：餌留著', async () => {
        const wrapper = await mountPage()
        await castWithBait()

        sceneOptions().onCastCancel()
        await reachBeach(false)
        await reachBeach()

        expect(prompt(wrapper).text()).toContain('手上有一隻寄居蟹')
      })

      it('拉竿倒數中離開水邊：餌用掉', async () => {
        const wrapper = await mountPage()
        await castWithBait()
        await bite()

        sceneOptions().onCastCancel()
        await reachBeach(false)
        await reachBeach()

        expect(prompt(wrapper).text()).toContain('先在這裡的海邊抓一隻寄居蟹當餌')
      })

      it('拉線中切到背景：拉線取消、收線、餌用掉、不釣到魚', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)

        Object.defineProperty(document, 'hidden', { configurable: true, value: true })
        document.dispatchEvent(new Event('visibilitychange'))
        Object.defineProperty(document, 'hidden', { configurable: true, value: false })
        await flushPromises()

        expect(reelPanel(wrapper).exists()).toBe(false)
        expect(scene.endCast).toHaveBeenCalled()
        expect(dialog(wrapper).exists()).toBe(false)
        expect(inertia.post).not.toHaveBeenCalled()
        expect(castButton(wrapper).text()).toBe('先抓寄居蟹當餌')
      })

      it('拉線中離開水邊：拉線取消、餌用掉', async () => {
        const wrapper = await mountPage()
        await startReeling(wrapper)

        sceneOptions().onCastCancel()
        await reachBeach(false)
        await elapse(5000)
        await reachBeach()

        expect(reelPanel(wrapper).exists()).toBe(false)
        expect(dialog(wrapper).exists()).toBe(false)
        expect(prompt(wrapper).text()).toContain('先在這裡的海邊抓一隻寄居蟹當餌')
      })
    })
  })

  describe('#238 全視窗：畫面上的圖示', () => {
    const netIcon = (wrapper) => wrapper.get('[data-testid="open-net"]')
    const bookIcon = (wrapper) => wrapper.get('[data-testid="open-collection"]')
    const helpButton = (wrapper) => wrapper.find('[data-testid="open-help"]')
    const netDialog = (wrapper) => wrapper.find('[data-testid="net-dialog"]')
    const helpDialog = (wrapper) => wrapper.find('[data-testid="help-dialog"]')
    const closeOf = (dialogWrapper) =>
      dialogWrapper.findAll('button').find((button) => button.text() === '關閉')
    const pressEsc = async (target) => {
      target.element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await flushPromises()
    }

    it('AC 1 主畫面不再有「魚島」標題列、角色名、下方資訊區與操作說明', async () => {
      const wrapper = await mountPage()

      expect(wrapper.find('header').exists()).toBe(false)
      expect(wrapper.find('h1').exists()).toBe(false)
      expect(wrapper.text()).not.toContain('阿海')
      expect(wrapper.text()).not.toContain('你現在在')
      expect(wrapper.text()).not.toContain('你的部落')
      expect(wrapper.text()).not.toContain('我的圖鑑')
      expect(wrapper.text()).not.toContain('用方向鍵走路')
    })

    it('AC 1 版面滿版：高度是可見範圍、不能捲動，3D 畫面填滿', async () => {
      const wrapper = await mountPage()

      const root = wrapper.get('[data-testid="island-layout"]')
      expect(root.classes()).toEqual(expect.arrayContaining(['h-dvh', 'overflow-hidden']))
      expect(root.classes()).not.toContain('min-h-screen')
      expect(wrapper.get('[data-testid="world-stage"]').classes()).toContain('h-full')
      expect(wrapper.get('[data-testid="world-stage"]').classes()).not.toContain('h-[70vh]')
    })

    it('AC 1 魚島其他頁面（不是滿版）照舊有標題列與邊距', () => {
      const wrapper = mount(IslandLayout, {
        slots: { header: '<h1>部落</h1>', default: '<p>內容</p>' },
      })

      expect(wrapper.get('header').text()).toBe('部落')
      expect(wrapper.get('[data-testid="island-layout"]').classes()).toContain('min-h-screen')
      wrapper.unmount()
    })

    it('AC 2 沒有中文對照的部落只顯示族語一行', async () => {
      const wrapper = await mountPage({ current_tribe: 'xyz' })

      expect(wrapper.get('[data-testid="world-tribe"]').text()).toBe('xyz')
      expect(wrapper.find('[data-testid="world-tribe-chinese"]').exists()).toBe(false)
    })

    it('AC 3 網袋圖示：0 格沒有魚、角標「0/3」、名稱「網袋，0 格」', async () => {
      const wrapper = await mountPage()

      expect(netIcon(wrapper).attributes('aria-label')).toBe('網袋，0 格')
      expect(netIcon(wrapper).get('[data-testid="net-badge"]').text()).toBe('0/3')
      expect(netIcon(wrapper).findAll('[data-testid="net-icon-fish"]')).toHaveLength(0)
      expect(netIcon(wrapper).find('[data-testid="net-icon-tail"]').exists()).toBe(false)
    })

    it('AC 3 網袋圖示：2 格畫 2 條魚；同一條魚放兩格也算 2 格', async () => {
      const wrapper = await mountPage({ net: [1, 1] })

      expect(netIcon(wrapper).attributes('aria-label')).toBe('網袋，2 格')
      expect(netIcon(wrapper).get('[data-testid="net-badge"]').text()).toBe('2/3')
      expect(netIcon(wrapper).findAll('[data-testid="net-icon-fish"]')).toHaveLength(2)
      expect(netIcon(wrapper).find('[data-testid="net-icon-tail"]').exists()).toBe(false)
    })

    it('AC 3 網袋圖示：3 格畫 3 條魚、袋口露出魚尾；軟刪除的魚不算', async () => {
      const full = await mountPage({ net: [1, 2, 14] })
      expect(netIcon(full).findAll('[data-testid="net-icon-fish"]')).toHaveLength(3)
      expect(netIcon(full).find('[data-testid="net-icon-tail"]').exists()).toBe(true)

      const withDeleted = await mountPage({ net: [1, 999] })
      expect(netIcon(withDeleted).attributes('aria-label')).toBe('網袋，1 格')
      expect(netIcon(withDeleted).findAll('[data-testid="net-icon-fish"]')).toHaveLength(1)
    })

    it('AC 3 網袋視窗：標題、說明、三格（有魚是照片＋放回海裡、沒魚是虛線框），焦點在「關閉」', async () => {
      const wrapper = await mountPage({ net: [2, 1] })
      await atFishingSpot()
      expect(netDialog(wrapper).exists()).toBe(false)

      await netIcon(wrapper).trigger('click')

      const panel = netDialog(wrapper)
      expect(panel.attributes('role')).toBe('dialog')
      expect(panel.attributes('aria-modal')).toBe('true')
      expect(panel.text()).toContain('網袋 2 / 3')
      expect(panel.text()).toContain('帶回部落問家人，問過就會拿出來')
      expect(panel.findAll('[data-testid="net-fish"]')).toHaveLength(2)
      expect(panel.findAll('[data-testid="net-release"]')).toHaveLength(2)
      expect(panel.findAll('[data-testid="net-empty-slot"]')).toHaveLength(1)
      expect(document.activeElement).toBe(closeOf(panel).element)
    })

    it('AC 3 規格修訂 1：不在釣點格時沒有「放回海裡」，網袋有魚時寫「到釣點才能放回海裡」', async () => {
      const wrapper = await mountPage({ net: [2, 1] })

      await netIcon(wrapper).trigger('click')

      expect(netDialog(wrapper).findAll('[data-testid="net-fish"]')).toHaveLength(2)
      expect(netDialog(wrapper).findAll('[data-testid="net-release"]')).toHaveLength(0)
      expect(netDialog(wrapper).text()).toContain('到釣點才能放回海裡')
    })

    it('AC 3 規格修訂 1：走進釣點格才出現「放回海裡」，離開又消失', async () => {
      const wrapper = await mountPage({ net: [2] })
      await atFishingSpot()
      await netIcon(wrapper).trigger('click')
      expect(netDialog(wrapper).findAll('[data-testid="net-release"]')).toHaveLength(1)
      expect(netDialog(wrapper).text()).not.toContain('到釣點才能放回海裡')

      sceneOptions().onFishingSpotChange(null)
      await flushPromises()

      expect(netDialog(wrapper).findAll('[data-testid="net-release"]')).toHaveLength(0)
      expect(netDialog(wrapper).text()).toContain('到釣點才能放回海裡')
    })

    it('AC 3 規格修訂 1：網袋是空的時不寫「到釣點才能放回海裡」', async () => {
      const wrapper = await mountPage()

      await netIcon(wrapper).trigger('click')

      expect(netDialog(wrapper).text()).not.toContain('到釣點才能放回海裡')
    })

    it('AC 3 網袋視窗：網袋是空的寫「網袋是空的，去海邊釣魚」，三格都是虛線框', async () => {
      const wrapper = await mountPage()

      await netIcon(wrapper).trigger('click')

      expect(netDialog(wrapper).text()).toContain('網袋是空的，去海邊釣魚')
      expect(netDialog(wrapper).findAll('[data-testid="net-empty-slot"]')).toHaveLength(3)
    })

    it('AC 3 網袋視窗：「關閉」與 Esc 都關掉', async () => {
      const wrapper = await mountPage({ net: [1] })
      await netIcon(wrapper).trigger('click')
      await closeOf(netDialog(wrapper)).trigger('click')
      expect(netDialog(wrapper).exists()).toBe(false)

      await netIcon(wrapper).trigger('click')
      await pressEsc(netDialog(wrapper))
      expect(netDialog(wrapper).exists()).toBe(false)
    })

    it('AC 3 網袋視窗開著時按空白鍵不推進底下的對話', async () => {
      const wrapper = await mountPage({ net: [1] })
      await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
      await netIcon(wrapper).trigger('click')
      document.body.focus()

      const event = await pressSpaceOnce()

      expect(dialog(wrapper).exists()).toBe(false)
      expect(event.defaultPrevented).toBe(false)
    })

    it('AC 4 圖鑑圖示：角標是已收集條數、名稱「圖鑑，已收集 N 條」；0 條寫 0', async () => {
      const empty = await mountPage()
      expect(bookIcon(empty).attributes('aria-label')).toBe('圖鑑，已收集 0 條')
      expect(bookIcon(empty).get('[data-testid="collection-badge"]').text()).toBe('0')

      const two = await mountPage({ collection: COLLECTION_A_B })
      expect(bookIcon(two).attributes('aria-label')).toBe('圖鑑，已收集 2 條')
      expect(bookIcon(two).get('[data-testid="collection-badge"]').text()).toBe('2')
    })

    it('AC 4 圖鑑標題：第一行「<角色名> 的圖鑑」、第二行「自己的部落・已收集 N 條・完成 M 條」（#254 規格修訂 1）', async () => {
      const wrapper = await mountPage({ collection: COLLECTION_A_B_UNWRITTEN })

      await bookIcon(wrapper).trigger('click')

      expect(wrapper.get('#island-collection-title').text()).toBe('阿海 的圖鑑')
      expect(wrapper.get('[data-testid="collection-summary"]').text()).toBe(
        'yayo（椰油）・已收集 2 條・完成 0 條'
      )
    })

    it('AC 6 「？」：名稱「說明」；對話出現（只有橫條也算）時隱藏，離開後再出現', async () => {
      const wrapper = await mountPage()
      expect(helpButton(wrapper).attributes('aria-label')).toBe('說明')

      await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })
      expect(prompt(wrapper).exists()).toBe(true)
      expect(helpButton(wrapper).exists()).toBe(false)

      await reachSpot(null)
      expect(helpButton(wrapper).exists()).toBe(true)
    })

    it('AC 6 說明視窗：操作說明與完整來源，焦點在「關閉」；Esc 關掉', async () => {
      const wrapper = await mountPage()

      await helpButton(wrapper).trigger('click')

      const help = helpDialog(wrapper)
      expect(help.attributes('role')).toBe('dialog')
      expect(help.attributes('aria-modal')).toBe('true')
      expect(help.text()).toContain('用方向鍵走路，或點地面走過去')
      expect(help.get('[data-testid="map-credit"]').text()).toContain('OpenStreetMap contributors')
      expect(help.get('[data-testid="usage-notice"]').text()).toBe(
        '魚島裡的魚類知識屬於各部落，只供認識與學習，請勿用於研究、出版或商業用途。'
      )
      expect(document.activeElement).toBe(closeOf(help).element)

      await pressEsc(help)
      expect(helpDialog(wrapper).exists()).toBe(false)
    })

    it('AC 6 右下角一直有「© OpenStreetMap contributors」；對話出現時移到對話上方，不隱藏', async () => {
      const wrapper = await mountPage()
      const credits = () => wrapper.findAll('[data-testid="osm-credit"]')
      expect(credits()).toHaveLength(1)
      expect(credits()[0].text()).toBe('© OpenStreetMap contributors')

      await reachSpot({ tribe: 'iratay', hex: 0, slot: 1 })

      expect(credits()).toHaveLength(1)
      expect(wrapper.find('[data-testid="prompt-dock"] [data-testid="osm-credit"]').exists()).toBe(
        true
      )
    })
  })

  describe('#290 換個角色重來', () => {
    const CONFIRM = '舊角色會留在島上，但你回不來了。確定要換嗎？'
    const FAILED = '沒換成功，你還是原來的角色。可以再試一次，或先不要。'
    const UNKNOWN = '不確定有沒有換成功。請按『重新確認』看目前是哪個角色。'
    const guestPage = (overrides = {}) =>
      mountPage({ character: { name: '阿海', tribe: 'yayo', is_guest: true }, ...overrides })
    const openHelp = async (wrapper) => {
      await wrapper.get('[data-testid="open-help"]').trigger('click')
      await flushPromises()
    }
    const pressEsc = async (wrapper) => {
      document.activeElement.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      )
      await flushPromises()
    }
    const ask = async (wrapper) => {
      await openHelp(wrapper)
      await wrapper.get('[data-testid="leave-open"]').trigger('click')
      await flushPromises()
    }
    const fire = async (name, detail) => {
      const event = { detail, preventDefault: vi.fn() }
      inertia.handlers.filter((h) => h.name === name).forEach((h) => h.handler(event))
      await flushPromises()
      return event
    }
    const leavePosts = () =>
      inertia.post.mock.calls.filter(([url]) => url === '/island/character/leave')

    it('AC 1 訪客在說明視窗看得到入口；非訪客與沒帶 is_guest 看不到', async () => {
      const guest = await guestPage()
      await openHelp(guest)
      expect(guest.get('[data-testid="leave-open"]').text()).toBe('換個角色重來')
      expect(guest.find('[data-testid="leave-confirm"]').exists()).toBe(false)

      const member = await mountPage({
        character: { name: '阿海', tribe: 'yayo', is_guest: false },
      })
      await openHelp(member)
      expect(member.find('[data-testid="leave-open"]').exists()).toBe(false)
    })

    it('AC 2、5 按入口只出現確認區、不送請求，焦點在「先不要」，文字用 alert', async () => {
      const wrapper = await guestPage()
      await ask(wrapper)

      const alert = wrapper.get('[data-testid="leave-confirm"] [role="alert"]')
      expect(alert.text()).toBe(CONFIRM)
      expect(wrapper.get('[data-testid="leave-submit"]').text()).toBe('確定換')
      expect(document.activeElement).toBe(wrapper.get('[data-testid="leave-cancel"]').element)
      expect(leavePosts()).toHaveLength(0)
    })

    it('AC 2 「先不要」收起確認區、焦點回入口、不送請求', async () => {
      const wrapper = await guestPage()
      await ask(wrapper)

      await wrapper.get('[data-testid="leave-cancel"]').trigger('click')
      await flushPromises()

      expect(wrapper.find('[data-testid="leave-confirm"]').exists()).toBe(false)
      expect(document.activeElement).toBe(wrapper.get('[data-testid="leave-open"]').element)
      expect(wrapper.find('[data-testid="help-dialog"]').exists()).toBe(true)
      expect(leavePosts()).toHaveLength(0)
    })

    it('AC 2 確認中按 Esc 只收起確認區、說明視窗不關；沒開確認區時 Esc 關說明視窗', async () => {
      const wrapper = await guestPage()
      await ask(wrapper)

      await pressEsc(wrapper)

      expect(wrapper.find('[data-testid="leave-confirm"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="help-dialog"]').exists()).toBe(true)
      expect(document.activeElement).toBe(wrapper.get('[data-testid="leave-open"]').element)

      await pressEsc(wrapper)
      expect(wrapper.find('[data-testid="help-dialog"]').exists()).toBe(false)
    })

    it('AC 2 確認區開著、焦點在區外（說明視窗的「關閉」）按 Esc：只收起確認區、焦點回入口', async () => {
      const wrapper = await guestPage()
      await ask(wrapper)
      wrapper.get('[data-testid="help-dialog"] button').element.focus()

      await pressEsc(wrapper)

      expect(wrapper.find('[data-testid="leave-confirm"]').exists()).toBe(false)
      expect(wrapper.find('[data-testid="help-dialog"]').exists()).toBe(true)
      expect(document.activeElement).toBe(wrapper.get('[data-testid="leave-open"]').element)
    })

    it('AC 3 「確定換」送出目前角色的編號，送出中不能再按', async () => {
      const wrapper = await guestPage()
      await ask(wrapper)

      await wrapper.get('[data-testid="leave-submit"]').trigger('click')
      await wrapper.get('[data-testid="leave-submit"]').trigger('click')

      expect(leavePosts()).toHaveLength(1)
      expect(leavePosts()[0][1]).toEqual({ character_id: 7 })
      expect(wrapper.get('[data-testid="leave-submit"]').attributes('disabled')).toBeDefined()
    })

    it('AC 6 確定失敗（驗證失敗）：確認區保留、顯示原角色提示、焦點回「確定換」，可再試', async () => {
      const wrapper = await guestPage()
      await ask(wrapper)
      await wrapper.get('[data-testid="leave-submit"]').trigger('click')

      leavePosts()[0][2].onError({ character_id: 'x' })
      await flushPromises()

      expect(wrapper.get('[data-testid="leave-confirm"] [role="alert"]').text()).toBe(FAILED)
      expect(document.activeElement).toBe(wrapper.get('[data-testid="leave-submit"]').element)
      await wrapper.get('[data-testid="leave-submit"]').trigger('click')
      expect(leavePosts()).toHaveLength(2)
    })

    it('AC 6 確定失敗（419 過期）：攔下回應、顯示同樣提示', async () => {
      const wrapper = await guestPage()
      await ask(wrapper)
      await wrapper.get('[data-testid="leave-submit"]').trigger('click')

      const event = await fire('invalid', { response: { status: 419, headers: {} } })

      expect(event.preventDefault).toHaveBeenCalled()
      expect(wrapper.get('[data-testid="leave-confirm"] [role="alert"]').text()).toBe(FAILED)
      expect(document.activeElement).toBe(wrapper.get('[data-testid="leave-submit"]').element)
    })

    it.each([
      ['5xx 回應', 'invalid', { response: { status: 503, headers: {} } }],
      ['網路中斷', 'exception', { exception: new Error('Network Error') }],
    ])(
      'AC 6 結果不明（%s）：提示重新確認、不自動重送，按下重新載入 /island',
      async (_label, name, detail) => {
        const wrapper = await guestPage()
        await ask(wrapper)
        await wrapper.get('[data-testid="leave-submit"]').trigger('click')

        await fire(name, detail)

        expect(wrapper.get('[data-testid="leave-confirm"] [role="alert"]').text()).toBe(UNKNOWN)
        expect(wrapper.find('[data-testid="leave-submit"]').exists()).toBe(false)
        expect(document.activeElement).toBe(wrapper.get('[data-testid="leave-recheck"]').element)
        expect(leavePosts()).toHaveLength(1)

        await wrapper.get('[data-testid="leave-recheck"]').trigger('click')
        expect(inertia.visit).toHaveBeenCalledWith('/island')
        expect(leavePosts()).toHaveLength(1)
      }
    )

    it('沒在送出時收到的錯誤回應不影響換角畫面', async () => {
      const wrapper = await guestPage()
      await ask(wrapper)

      await fire('invalid', { response: { status: 503, headers: {} } })

      expect(wrapper.get('[data-testid="leave-confirm"] [role="alert"]').text()).toBe(CONFIRM)
    })

    it('導回 /island 時顯示「角色已經換過了」', async () => {
      const wrapper = await guestPage({ flash: { info: '角色已經換過了' } })

      expect(wrapper.get('[data-testid="flash-info"]').text()).toBe('角色已經換過了')
      expect((await mountPage()).find('[data-testid="flash-info"]').exists()).toBe(false)
    })
  })

  describe('#296 音效與聲音開關', () => {
    // 瀏覽器的播放器換成假的：記下建立了哪個聲音檔、播了幾次、停了沒有
    const created = []
    let playResult = () => Promise.resolve()
    class FakeAudio {
      constructor(src) {
        this.src = src
        this.loop = false
        this.volume = 1
        this.currentTime = 0
        this.paused = true
        this.plays = 0
        created.push(this)
      }
      play() {
        this.plays += 1
        this.paused = false
        return playResult()
      }
      pause() {
        this.paused = true
      }
    }
    // #296 規格修訂 3：背景聲經 Web Audio 的音量節點（GainNode）調音量與淡入淡出；換成假的，記下每個播放器最後要到的音量
    const gains = new Map()
    class FakeGain {
      constructor() {
        const param = {
          value: 1,
          target: null,
          setValueAtTime: (value) => {
            param.value = value
            param.target = null
          },
          linearRampToValueAtTime: (value) => {
            param.target = value
          },
          cancelScheduledValues: () => {
            param.target = null
          },
        }
        this.gain = param
      }
      connect(node) {
        return node
      }
    }
    const contexts = []
    let closeResult = () => Promise.resolve()
    class FakeAudioContext {
      constructor() {
        this.currentTime = 0
        this.destination = {}
        this.closed = 0
        contexts.push(this)
      }
      close() {
        this.closed += 1
        return closeResult()
      }
      createGain() {
        return new FakeGain()
      }
      createMediaElementSource(audio) {
        return {
          connect: (gain) => {
            gains.set(audio, gain)
            return gain
          },
        }
      }
      resume() {
        return Promise.resolve()
      }
    }
    /** 背景聲最後要到的音量（淡入淡出的終點；沒有在淡就是現在的音量） */
    const levelOf = (audio) => {
      const param = gains.get(audio).gain
      return param.target ?? param.value
    }
    const FADE_MS = 2000
    const passMs = async (ms) => {
      vi.advanceTimersByTime(ms)
      await flushPromises()
    }
    const fileOf = (audio) => audio.src.split('/').pop()
    const audioOf = (file) => created.find((audio) => fileOf(audio) === file)
    const playsOf = (file) => audioOf(file)?.plays ?? 0
    // 部落裡的背景聲（風聲＋遠處鳥叫）；走進釣點格換成海浪（規格修訂 2）
    const ambient = () => audioOf('village.mp3')
    const waves = () => audioOf('waves.mp3')
    const enterFishingSpot = async (index) => {
      sceneOptions().onFishingSpotChange(index)
      await flushPromises()
    }
    const soundButton = (wrapper) => wrapper.get('[data-testid="sound-toggle"]')
    const toggleSound = async (wrapper) => {
      await soundButton(wrapper).trigger('click')
      await flushPromises()
    }
    const reachBeach = async (tribe) => {
      sceneOptions().onBeachChange(tribe && { tribe, name: '釣點' })
      await flushPromises()
    }
    /** 在水邊抓好餌、按空白鍵甩竿（還沒上鉤） */
    const castAtBeach = async () => {
      await reachBeach('iratay')
      await holdBait()
      await pressSpace()
    }
    /** 這台裝置先前選了「開」：開過一次再離開首頁，清掉播放器紀錄 */
    const rememberOn = async () => {
      const first = await mountPage()
      await toggleSound(first)
      first.unmount()
      mounted.splice(mounted.indexOf(first), 1)
      created.length = 0
    }
    const firstInteraction = async (name = 'pointerdown') => {
      window.dispatchEvent(new Event(name))
      await flushPromises()
    }
    const setHidden = (hidden) => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
      document.dispatchEvent(new Event('visibilitychange'))
    }

    beforeEach(() => {
      created.length = 0
      gains.clear()
      contexts.length = 0
      closeResult = () => Promise.resolve()
      playResult = () => Promise.resolve()
      // 外層只換了 setInterval；淡出後停止、換位置冷卻用 setTimeout，重新換一次（同時保留 setInterval）
      vi.useRealTimers()
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout'] })
      vi.stubGlobal('Audio', FakeAudio)
      vi.stubGlobal('AudioContext', FakeAudioContext)
      vi.spyOn(Math, 'random').mockReturnValue(0)
    })
    afterEach(() => {
      setHidden(false)
      vi.restoreAllMocks()
    })

    describe('AC 1 預設關、不下載', () => {
      it('沒選過：開關念「聲音，關」、沒按下；不建立任何聲音檔', async () => {
        const wrapper = await mountPage()

        expect(soundButton(wrapper).attributes('aria-label')).toBe('聲音，關')
        expect(soundButton(wrapper).attributes('aria-pressed')).toBe('false')
        expect(created).toEqual([])
      })

      it('關著時甩竿、上鉤、釣起來都不出聲，也不下載', async () => {
        await mountPage()

        await castAtBeach()
        await castDone()

        expect(created).toEqual([])
      })
    })

    describe('AC 2 開與關', () => {
      it('點開關變「開」：背景聲循環播放、音量比動作聲音小；再點變「關」，背景聲停', async () => {
        const wrapper = await mountPage()

        await toggleSound(wrapper)
        expect(soundButton(wrapper).attributes('aria-label')).toBe('聲音，開')
        expect(soundButton(wrapper).attributes('aria-pressed')).toBe('true')
        expect(ambient().loop).toBe(true)
        expect(ambient().paused).toBe(false)
        expect(levelOf(ambient())).toBeGreaterThan(0)
        expect(levelOf(ambient())).toBeLessThan(audioOf('cast.mp3').volume)

        await toggleSound(wrapper)
        expect(soundButton(wrapper).attributes('aria-label')).toBe('聲音，關')
        expect(ambient().paused).toBe(true)
      })

      it('關掉之後動作聲音都不播', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        await toggleSound(wrapper)

        await castAtBeach()
        await castDone()

        expect(playsOf('cast.mp3')).toBe(0)
        expect(playsOf('bite.mp3')).toBe(0)
        expect(playsOf('caught.mp3')).toBe(0)
      })

      it('連點開關：背景聲只有一條', async () => {
        const wrapper = await mountPage()

        await toggleSound(wrapper)
        await toggleSound(wrapper)
        await toggleSound(wrapper)

        expect(created.filter((audio) => fileOf(audio) === 'village.mp3')).toHaveLength(1)
        expect(ambient().paused).toBe(false)
      })
    })

    describe('AC 2 規格修訂 2：背景聲跟著位置換', () => {
      it('部落裡播風聲（village）；走進釣點格交叉淡入淡出換成海浪，淡完只剩一條（規格修訂 3）', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        expect(ambient().loop).toBe(true)
        expect(ambient().paused).toBe(false)
        expect(waves()).toBeUndefined()
        const volume = levelOf(ambient())

        await enterFishingSpot(0)
        expect(waves().loop).toBe(true)
        expect(waves().paused).toBe(false)
        expect(levelOf(waves())).toBe(volume)
        expect(levelOf(ambient())).toBe(0)
        expect(ambient().paused).toBe(false)

        await passMs(FADE_MS)
        expect(ambient().paused).toBe(true)

        await enterFishingSpot(null)
        expect(levelOf(ambient())).toBe(volume)
        expect(ambient().paused).toBe(false)
        expect(levelOf(waves())).toBe(0)
        await passMs(FADE_MS)
        expect(waves().paused).toBe(true)
      })

      it('換過一次後 2 秒內離開：先不換回去，2 秒到了才換（規格修訂 3）', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        const volume = levelOf(ambient())
        await enterFishingSpot(0)

        await passMs(500)
        await enterFishingSpot(null)
        expect(levelOf(waves())).toBe(volume)
        expect(levelOf(ambient())).toBe(0)

        await passMs(FADE_MS - 500)
        expect(levelOf(ambient())).toBe(volume)
        expect(levelOf(waves())).toBe(0)
      })

      it('2 秒內進出好幾次、最後在釣點格裡：不來回換，一直是海浪（規格修訂 3）', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        const volume = levelOf(ambient())
        await enterFishingSpot(0)

        await enterFishingSpot(null)
        await enterFishingSpot(0)
        await passMs(FADE_MS)

        expect(levelOf(waves())).toBe(volume)
        expect(levelOf(ambient())).toBe(0)
        expect(ambient().paused).toBe(true)
        expect(ambient().plays).toBe(1)
      })

      it('離開首頁時關掉 Web Audio；關不掉只留警告（review）', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        closeResult = () => Promise.reject(new Error('close failed'))
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        expect(contexts).toHaveLength(1)

        wrapper.unmount()
        mounted.splice(mounted.indexOf(wrapper), 1)
        await flushPromises()

        expect(contexts[0].closed).toBe(1)
        expect(warn).toHaveBeenCalled()
      })

      it('沒播過背景聲就離開：不建立 Web Audio', async () => {
        const wrapper = await mountPage()

        wrapper.unmount()
        mounted.splice(mounted.indexOf(wrapper), 1)

        expect(contexts).toHaveLength(0)
      })

      it('瀏覽器沒有 Web Audio：直接切換，背景聲音量比動作聲音小（規格修訂 3）', async () => {
        vi.stubGlobal('AudioContext', undefined)
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        expect(ambient().volume).toBeLessThan(audioOf('cast.mp3').volume)

        await enterFishingSpot(0)

        expect(ambient().paused).toBe(true)
        expect(waves().paused).toBe(false)
      })

      it('在釣點格裡打開聲音：直接播海浪，不播風聲', async () => {
        const wrapper = await mountPage()
        await enterFishingSpot(0)

        await toggleSound(wrapper)

        expect(waves().paused).toBe(false)
        expect(ambient()?.plays ?? 0).toBe(0)
      })

      it('舊位置的播放晚回來才被拒絕：不影響新位置，切到背景再回來海浪接著播（review）', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        let rejectVillage
        playResult = () => new Promise((resolve, reject) => (rejectVillage = reject))
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        playResult = () => Promise.resolve()
        await enterFishingSpot(0)
        expect(waves().plays).toBe(1)

        rejectVillage(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }))
        await flushPromises()
        setHidden(true)
        setHidden(false)
        await flushPromises()

        expect(waves().plays).toBe(2)
        expect(waves().paused).toBe(false)
        expect(warn).not.toHaveBeenCalled()
      })

      it('部落→釣點→部落後，第一次部落的播放才被拒絕：不影響現在部落的背景聲（review）', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        let rejectFirst
        playResult = () => new Promise((resolve, reject) => (rejectFirst = reject))
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        playResult = () => Promise.resolve()
        await enterFishingSpot(0)
        await passMs(FADE_MS)
        await enterFishingSpot(null)
        expect(ambient().plays).toBe(2)

        rejectFirst(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }))
        await flushPromises()
        setHidden(true)
        setHidden(false)
        await flushPromises()

        expect(ambient().plays).toBe(3)
        expect(ambient().paused).toBe(false)
        expect(warn).not.toHaveBeenCalled()
      })

      it('關著時走進釣點格不出聲、不下載', async () => {
        await mountPage()

        await enterFishingSpot(0)
        await enterFishingSpot(null)

        expect(created).toEqual([])
      })

      it('關掉聲音：不論在哪裡背景聲都停', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        await enterFishingSpot(0)

        await toggleSound(wrapper)

        expect(waves().paused).toBe(true)
        expect(ambient().paused).toBe(true)
      })
    })

    describe('AC 3 動作聲音', () => {
      it('甩竿播拋竿、上鉤播魚上鉤、拉線釣到播釣起來，各一次', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)

        await castAtBeach()
        expect(playsOf('cast.mp3')).toBe(1)
        expect(playsOf('bite.mp3')).toBe(0)

        await castDone()
        expect(playsOf('bite.mp3')).toBe(1)
        expect(playsOf('caught.mp3')).toBe(1)
      })

      it.each(['snapped', 'slipped'])('拉線失敗（%s）不播釣起來', async (result) => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        await castAtBeach()
        sceneOptions().onCastBite()
        await flushPromises()
        document.querySelector('[data-testid="hook-button"]').click()
        await flushPromises()

        wrapper.findComponent({ name: 'IslandReelPanel' }).vm.$emit('end', result)
        await flushPromises()

        expect(playsOf('caught.mp3')).toBe(0)
      })

      it('沒魚咬、太慢都不播魚上鉤與釣起來', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        await castAtBeach()
        sceneOptions().onCastNoBite()
        await flushPromises()
        await pressSpace()
        sceneOptions().onCastLate()
        await flushPromises()

        expect(playsOf('bite.mp3')).toBe(0)
        expect(playsOf('caught.mp3')).toBe(0)
      })

      it('動作聲音再次觸發時從頭播', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        await castAtBeach()
        sceneOptions().onCastNoBite()
        await flushPromises()
        audioOf('cast.mp3').currentTime = 0.5

        await pressSpace()

        expect(playsOf('cast.mp3')).toBe(2)
        expect(audioOf('cast.mp3').currentTime).toBe(0)
      })

      describe('寫進筆記', () => {
        const QUESTIONS = (name = null) => [
          { key: 'name', options: ['魚K', 'kakan'], my_answer: name },
          { key: 'food_category', options: ['oyod', 'rahet'], my_answer: null },
          { key: 'processing_method', options: ['去魚鱗', '我不知道'], my_answer: null },
        ]
        /** 從圖鑑打開魚K（編號 1）的記錄並載入三題 */
        const openRecord = async (wrapper, name) => {
          await editFromCollection(wrapper, 0)
          const options = inertia.reload.mock.calls.at(-1)[0]
          await wrapper.setProps({ record_questions: QUESTIONS(name) })
          options.onSuccess?.()
          options.onFinish?.()
          await flushPromises()
        }
        const choose = async (wrapper, label) => {
          await wrapper
            .get('[data-testid="record-panel"]')
            .findAll('button')
            .find((b) => b.text().replace(/[›✎✓]/g, '').trim() === label)
            .trigger('click')
          await flushPromises()
        }
        const IN_COLLECTION = { collection: [{ fish_id: 1, number: 1, my: {} }] }

        it('送出成功才播寫進筆記；送出中不播', async () => {
          const wrapper = await mountPage(IN_COLLECTION)
          await toggleSound(wrapper)
          await openRecord(wrapper)

          await choose(wrapper, '魚K')
          expect(playsOf('note.mp3')).toBe(0)

          await wrapper.setProps({ record_questions: QUESTIONS('魚K') })
          inertia.formPosts.at(-1).options.onSuccess()
          await flushPromises()
          expect(playsOf('note.mp3')).toBe(1)
        })

        it('跟上次一樣直接下一題：不送出、不播', async () => {
          const wrapper = await mountPage(IN_COLLECTION)
          await toggleSound(wrapper)
          await openRecord(wrapper, '魚K')

          await choose(wrapper, '魚K')

          expect(inertia.formPosts).toHaveLength(0)
          expect(playsOf('note.mp3')).toBe(0)
        })

        it('關著時送出成功也不播', async () => {
          const wrapper = await mountPage(IN_COLLECTION)
          await openRecord(wrapper)

          await choose(wrapper, '魚K')
          inertia.formPosts.at(-1).options.onSuccess()
          await flushPromises()

          expect(created).toEqual([])
        })
      })
    })

    describe('AC 4 記住選擇', () => {
      it('選擇存在這台裝置；下次回來維持上次的選擇', async () => {
        const first = await mountPage()
        await toggleSound(first)
        first.unmount()
        mounted.splice(mounted.indexOf(first), 1)
        created.length = 0

        const again = await mountPage()
        expect(soundButton(again).attributes('aria-label')).toBe('聲音，開')
        await firstInteraction()
        expect(ambient().paused).toBe(false)

        await toggleSound(again)
        again.unmount()
        mounted.splice(mounted.indexOf(again), 1)
        created.length = 0

        const third = await mountPage()
        expect(soundButton(third).attributes('aria-label')).toBe('聲音，關')
        expect(created).toEqual([])
      })

      it('選「開」後回來：顯示「開」，即使瀏覽器允許自動播放，也等第一次點畫面才播背景聲（review 第 1 項）', async () => {
        await rememberOn()

        const wrapper = await mountPage()
        expect(soundButton(wrapper).attributes('aria-label')).toBe('聲音，開')
        expect(ambient()?.plays ?? 0).toBe(0)

        await firstInteraction()
        expect(ambient().plays).toBe(1)
        expect(ambient().paused).toBe(false)

        await firstInteraction()
        expect(ambient().plays).toBe(1)
      })

      it('選「開」後回來：按鍵也算第一次互動', async () => {
        await rememberOn()
        await mountPage()

        await firstInteraction('keydown')

        expect(ambient().plays).toBe(1)
      })

      it('選「開」後回來、還沒互動就切到背景再切回來：仍然不播', async () => {
        await rememberOn()
        await mountPage()

        setHidden(true)
        setHidden(false)
        await flushPromises()

        expect(ambient()?.plays ?? 0).toBe(0)
      })

      it('互動後瀏覽器仍拒絕播放：等下一次互動再試', async () => {
        await rememberOn()
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        const blocked = Object.assign(new Error('blocked'), { name: 'NotAllowedError' })
        playResult = () => Promise.reject(blocked)
        await mountPage()

        await firstInteraction()
        expect(ambient().plays).toBe(1)

        playResult = () => Promise.resolve()
        await firstInteraction()
        expect(ambient().plays).toBe(2)
      })

      it('瀏覽器不讓存：預設關，這次切換仍有效', async () => {
        vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
          throw new Error('denied')
        })
        vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
          throw new Error('denied')
        })
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        const wrapper = await mountPage()
        expect(soundButton(wrapper).attributes('aria-label')).toBe('聲音，關')

        await toggleSound(wrapper)

        expect(soundButton(wrapper).attributes('aria-label')).toBe('聲音，開')
        expect(ambient().paused).toBe(false)
      })
    })

    describe('AC 5 不打斷遊戲', () => {
      it('播放失敗：遊戲照常、不顯示錯誤，主控台留警告', async () => {
        playResult = () => Promise.reject(new Error('decode failed'))
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        const wrapper = await mountPage()
        await toggleSound(wrapper)

        await castAtBeach()
        await castDone()

        expect(warn).toHaveBeenCalled()
        expect(dialog(wrapper).exists()).toBe(true)
        expect(wrapper.find('[role="alert"]').exists()).toBe(false)
      })

      it('分頁切到背景，背景聲停、動作聲音不播；切回來接著播', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)

        setHidden(true)
        await flushPromises()
        expect(ambient().paused).toBe(true)

        setHidden(false)
        await flushPromises()
        expect(ambient().paused).toBe(false)
      })

      it('關著時切回前景不播背景聲', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        await toggleSound(wrapper)

        setHidden(true)
        setHidden(false)
        await flushPromises()

        expect(ambient().paused).toBe(true)
      })

      it('離開首頁後才回來的播放拒絕：之後在別的頁面點畫面也不重播背景聲（review 第 3 項）', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        let rejectLate
        playResult = () => new Promise((resolve, reject) => (rejectLate = reject))
        const wrapper = await mountPage()
        await toggleSound(wrapper)
        expect(ambient().plays).toBe(1)

        wrapper.unmount()
        mounted.splice(mounted.indexOf(wrapper), 1)
        rejectLate(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }))
        await flushPromises()
        playResult = () => Promise.resolve()
        await firstInteraction()

        expect(ambient().plays).toBe(1)
        expect(ambient().paused).toBe(true)
      })

      it('離開魚島首頁：背景聲停', async () => {
        const wrapper = await mountPage()
        await toggleSound(wrapper)

        wrapper.unmount()
        mounted.splice(mounted.indexOf(wrapper), 1)

        expect(ambient().paused).toBe(true)
      })
    })

    describe('AC 6 授權', () => {
      it('每個聲音檔在授權檔寫明來源網址、作者與 CC0', async () => {
        const { readdirSync, readFileSync } = await import('node:fs')
        const dir = `${process.cwd()}/public/island3d/sounds`
        const license = readFileSync(`${dir}/License.txt`, 'utf8')
        const files = readdirSync(dir).filter((name) => name.endsWith('.mp3'))

        expect(files.sort()).toEqual([
          'bite.mp3',
          'cast.mp3',
          'caught.mp3',
          'note.mp3',
          'village.mp3',
          'waves.mp3',
        ])
        expect(license).toContain('CC0')
        files.forEach((name) => {
          const entry = license.split('\n- ').find((part) => part.startsWith(name))
          expect(entry, name).toBeDefined()
          expect(entry).toMatch(/https:\/\/opengameart\.org\/content\//)
          expect(entry).toMatch(/來源：\S+/)
        })
      })
    })

    describe('AC 7 無障礙', () => {
      it('開關在網袋、圖鑑前面（Tab 先到）', async () => {
        const wrapper = await mountPage()
        const order = [...wrapper.element.querySelectorAll('[data-testid]')]
          .map((el) => el.dataset.testid)
          .filter((id) => ['sound-toggle', 'open-net', 'open-collection'].includes(id))

        expect(order).toEqual(['sound-toggle', 'open-net', 'open-collection'])
      })

      it('有提示橫條時焦點在開關按空白鍵：不攔下（交給按鈕切換）、不甩竿、不開對話框', async () => {
        const wrapper = await mountPage()
        await reachBeach('iratay')
        await holdBait()
        soundButton(wrapper).element.focus()

        const event = await pressSpaceOnce(soundButton(wrapper).element)

        expect(event.defaultPrevented).toBe(false)
        expect(scene.cast).not.toHaveBeenCalled()
        expect(dialog(wrapper).exists()).toBe(false)
      })

      describe('全畫面視窗開著時開關被遮住：Tab 走不到、按了不切換（review 第 2 項）', () => {
        const IN_COLLECTION = { collection: [{ fish_id: 1, number: 1, my: {} }] }
        const expectCovered = async (wrapper) => {
          const button = soundButton(wrapper)
          expect(button.attributes('inert')).toBeDefined()
          expect(button.attributes('tabindex')).toBe('-1')
          await toggleSound(wrapper)
          expect(button.attributes('aria-label')).toBe('聲音，關')
          expect(created).toEqual([])
        }
        const expectUncovered = (wrapper) => {
          expect(soundButton(wrapper).attributes('inert')).toBeUndefined()
          expect(soundButton(wrapper).attributes('tabindex')).toBeUndefined()
        }

        it('網袋', async () => {
          const wrapper = await mountPage()
          await wrapper.get('[data-testid="open-net"]').trigger('click')
          await expectCovered(wrapper)
        })

        it('圖鑑', async () => {
          const wrapper = await mountPage()
          await wrapper.get('[data-testid="open-collection"]').trigger('click')
          await expectCovered(wrapper)
        })

        it('說明；關掉後又按得到', async () => {
          const wrapper = await mountPage()
          await wrapper.get('[data-testid="open-help"]').trigger('click')
          await expectCovered(wrapper)

          await wrapper
            .get('[data-testid="help-dialog"]')
            .findAll('button')
            .find((button) => button.text() === '關閉')
            .trigger('click')
          expectUncovered(wrapper)
        })

        it('記錄', async () => {
          const wrapper = await mountPage(IN_COLLECTION)
          await editFromCollection(wrapper, 0)
          expect(wrapper.find('[data-testid="record-panel"]').exists()).toBe(true)
          await expectCovered(wrapper)
        })

        it('沒有視窗時按得到', async () => {
          expectUncovered(await mountPage())
        })
      })

      describe('規格修訂 1：全畫面視窗打開時焦點留在視窗裡、關掉後回到原來的按鈕', () => {
        const IN_COLLECTION = { collection: [{ fish_id: 1, number: 1, my: {} }] }
        const FOCUSABLE =
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        const tabStops = (root) =>
          [...root.element.querySelectorAll(FOCUSABLE)].filter(
            (el) => !el.closest('[style*="display: none"]')
          )
        const pressTab = async (shiftKey = false) => {
          const event = new KeyboardEvent('keydown', {
            key: 'Tab',
            shiftKey,
            bubbles: true,
            cancelable: true,
          })
          document.activeElement.dispatchEvent(event)
          await flushPromises()
          return event
        }
        /** 最後一個按 Tab 回第一個、第一個按 Shift+Tab 到最後一個（只有一個時停在原地）；中間的照瀏覽器原本的行為 */
        const expectTrapped = async (root) => {
          const stops = tabStops(root)
          expect(stops.length).toBeGreaterThan(0)

          stops.at(-1).focus()
          expect((await pressTab()).defaultPrevented).toBe(true)
          expect(document.activeElement).toBe(stops[0])

          stops[0].focus()
          expect((await pressTab(true)).defaultPrevented).toBe(true)
          expect(document.activeElement).toBe(stops.at(-1))

          if (stops.length > 2) {
            stops[0].focus()
            expect((await pressTab()).defaultPrevented).toBe(false)
          }
        }
        const closeBy = (root, label) =>
          root
            .findAll('button')
            .find((button) => accessibleName(button) === label)
            .trigger('click')
        const openFromButton = async (wrapper, testid) => {
          const button = wrapper.get(`[data-testid="${testid}"]`)
          button.element.focus()
          await button.trigger('click')
          await flushPromises()
          return button
        }

        it('網袋：Tab 在視窗裡循環；關掉後焦點回到網袋按鈕', async () => {
          const wrapper = await mountPage()
          const opener = await openFromButton(wrapper, 'open-net')

          await expectTrapped(wrapper.get('[data-testid="net-dialog"]'))

          await closeBy(wrapper.get('[data-testid="net-dialog"]'), '關閉')
          await flushPromises()
          expect(document.activeElement).toBe(opener.element)
        })

        it('圖鑑：Tab 在視窗裡循環；關掉後焦點回到圖鑑按鈕', async () => {
          const wrapper = await mountPage(IN_COLLECTION)
          const opener = await openFromButton(wrapper, 'open-collection')

          await expectTrapped(wrapper.get('[data-testid="collection"]'))

          await closeBy(wrapper.get('[data-testid="collection"]'), '關閉')
          await flushPromises()
          expect(document.activeElement).toBe(opener.element)
        })

        it('說明：Tab 在視窗裡循環；關掉後焦點回到「？」', async () => {
          const wrapper = await mountPage()
          const opener = await openFromButton(wrapper, 'open-help')

          await expectTrapped(wrapper.get('[data-testid="help-dialog"]'))

          await closeBy(wrapper.get('[data-testid="help-dialog"]'), '關閉')
          await flushPromises()
          expect(document.activeElement).toBe(opener.element)
        })

        it('記錄：Tab 在視窗裡循環；從圖鑑打開的關掉後回到圖鑑裡', async () => {
          const wrapper = await mountPage(IN_COLLECTION)
          await editFromCollection(wrapper, 0)
          const options = inertia.reload.mock.calls.at(-1)[0]
          await wrapper.setProps({
            record_questions: [
              { key: 'name', options: ['魚K', 'kakan'], my_answer: null },
              { key: 'food_category', options: ['oyod', 'rahet'], my_answer: null },
              { key: 'processing_method', options: ['去魚鱗', '我不知道'], my_answer: null },
            ],
          })
          options.onSuccess?.()
          options.onFinish?.()
          await flushPromises()

          await expectTrapped(wrapper.get('[data-testid="record-panel"]'))

          await closeBy(wrapper.get('[data-testid="record-panel"]'), '關閉')
          await flushPromises()
          expect(
            wrapper.get('[data-testid="collection"]').element.contains(document.activeElement)
          ).toBe(true)
        })
      })

      it('家人對話框開著時開關仍按得到；切換後焦點留在開關', async () => {
        const wrapper = await mountPage()
        await reachBeach('iratay')
        await holdBait()
        await pressSpace()
        await castDone()
        expect(dialog(wrapper).exists()).toBe(true)
        soundButton(wrapper).element.focus()

        await toggleSound(wrapper)

        expect(soundButton(wrapper).attributes('aria-label')).toBe('聲音，開')
        expect(document.activeElement).toBe(soundButton(wrapper).element)
        expect(dialog(wrapper).exists()).toBe(true)
      })
    })
  })
})
