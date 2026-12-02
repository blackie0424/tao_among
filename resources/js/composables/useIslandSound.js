import { onBeforeUnmount, onMounted, ref } from 'vue'

// #296 魚島的聲音：預設關，玩家打開才出聲並記在這台裝置。關著時不建立播放器，也就不下載聲音檔。
// 背景聲循環播放、分頁在背景時停，跟著位置換：港灣的釣點格是海浪、部落裡是風聲加遠處鳥叫（規格修訂 2）；選過「開」的玩家回來時，等這一頁第一次點畫面或按鍵才播（瀏覽器仍拒絕就等下一次）。
// 離開首頁後，還沒回來的播放結果不再重掛等待、不再播。
// 播放失敗不打斷遊戲，只在主控台留一行警告。
const SOUND_STORAGE_KEY = 'island.sound'
const STORED_ON = 'on'
const STORED_OFF = 'off'
const SOUND_DIR = '/island3d/sounds'
// 背景聲：sea 釣點格、village 部落裡
const AMBIENT_FILES = {
  sea: 'waves.mp3',
  village: 'village.mp3',
}
const DEFAULT_PLACE = 'village'
// 動作聲音：拋竿、魚上鉤、釣起來、寫進筆記
const EFFECT_FILES = {
  cast: 'cast.mp3',
  bite: 'bite.mp3',
  caught: 'caught.mp3',
  note: 'note.mp3',
}
const AMBIENT_VOLUME = 0.4
const EFFECT_VOLUME = 1
const UNLOCK_EVENTS = ['pointerdown', 'keydown']

const warn = (what, error) => console.warn(`[魚島聲音] ${what}`, error)

function readChoice() {
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) === STORED_ON
  } catch (error) {
    warn('讀不到聲音設定，當作關', error)
    return false
  }
}

function saveChoice(on) {
  try {
    window.localStorage.setItem(SOUND_STORAGE_KEY, on ? STORED_ON : STORED_OFF)
  } catch (error) {
    warn('存不了聲音設定，只在這次有效', error)
  }
}

function createAudio(file, volume) {
  const audio = new Audio(`${SOUND_DIR}/${file}`)
  audio.volume = volume
  return audio
}

export function useIslandSound() {
  const enabled = ref(readChoice())
  let place = DEFAULT_PLACE
  // 背景聲依位置各建一個，用到才建
  const ambients = {}
  let effects = null
  let waitingForUnlock = false
  // 玩家在這一頁點過畫面、按過鍵或按過開關（之後才能播背景聲）
  let interacted = false
  // 首頁還在（卸載後為 false）
  let active = true
  // 背景聲每次開始或停止加一；播放結果回來時已經不是同一次就不理（換過位置、關掉、離開首頁）
  let ambientRound = 0

  function ensureEffects() {
    if (effects) return
    effects = Object.fromEntries(
      Object.entries(EFFECT_FILES).map(([name, file]) => [name, createAudio(file, EFFECT_VOLUME)])
    )
  }
  function ambientOf(at) {
    if (!ambients[at]) {
      ambients[at] = createAudio(AMBIENT_FILES[at], AMBIENT_VOLUME)
      ambients[at].loop = true
    }
    return ambients[at]
  }

  function stopWaitingForUnlock() {
    waitingForUnlock = false
    UNLOCK_EVENTS.forEach((name) => window.removeEventListener(name, retryAmbient))
  }
  function waitForUnlock() {
    if (waitingForUnlock) return
    waitingForUnlock = true
    UNLOCK_EVENTS.forEach((name) => window.addEventListener(name, retryAmbient))
  }
  function retryAmbient() {
    interacted = true
    stopWaitingForUnlock()
    startAmbient()
  }

  function startAmbient() {
    if (!active || !enabled.value || document.hidden) return
    if (!interacted) {
      waitForUnlock()
      return
    }
    ensureEffects()
    const at = place
    const round = ++ambientRound
    ambientOf(at)
      .play()
      .catch((error) => {
        if (!active || round !== ambientRound) return
        warn(`背景聲（${at}）播不出來`, error)
        if (error?.name !== 'NotAllowedError') return
        interacted = false
        waitForUnlock()
      })
  }
  function stopAmbient() {
    ambientRound += 1
    stopWaitingForUnlock()
    Object.values(ambients).forEach((audio) => audio.pause())
  }

  /** 換位置（sea 釣點格、village 部落裡）：停掉原本的背景聲，開著時改播新位置的 */
  function setPlace(at) {
    if (at === place) return
    ambientRound += 1
    ambients[place]?.pause()
    place = at
    startAmbient()
  }

  /** 播一個動作聲音（cast、bite、caught、note）；關著或分頁在背景時不播，再次觸發從頭播 */
  function play(name) {
    if (!enabled.value || document.hidden) return
    ensureEffects()
    const audio = effects[name]
    audio.currentTime = 0
    audio.play().catch((error) => warn(`${name} 播不出來`, error))
  }

  function toggle() {
    interacted = true
    enabled.value = !enabled.value
    saveChoice(enabled.value)
    if (enabled.value) startAmbient()
    else stopAmbient()
  }

  function followVisibility() {
    if (document.hidden) stopAmbient()
    else startAmbient()
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', followVisibility)
    startAmbient()
  })
  onBeforeUnmount(() => {
    active = false
    document.removeEventListener('visibilitychange', followVisibility)
    stopAmbient()
  })

  return { enabled, toggle, play, setPlace }
}
