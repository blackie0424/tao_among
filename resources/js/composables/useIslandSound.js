import { onBeforeUnmount, onMounted, ref } from 'vue'

// #296 魚島的聲音：預設關，玩家打開才出聲並記在這台裝置。關著時不建立播放器，也就不下載聲音檔。
// 背景聲循環播放、分頁在背景時停，跟著位置換：港灣的釣點格是海浪、部落裡是風聲加遠處鳥叫（規格修訂 2），
// 換位置時交叉淡入淡出約 2 秒，換過一次後 2 秒內不再換（規格修訂 3）。iPhone 不能用 audio.volume 調音量，
// 所以背景聲經 Web Audio 的音量節點；瀏覽器沒有 Web Audio 時直接切換。選過「開」的玩家回來時，等這一頁第一次點畫面或按鍵才播（瀏覽器仍拒絕就等下一次）。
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
const FADE_SECONDS = 2
const MS_PER_SECOND = 1000
// 換過一次位置後這段時間內不再換（淡完才看最後在哪裡）
const SETTLE_MS = FADE_SECONDS * MS_PER_SECOND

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

function createAudioContext() {
  const AudioContextClass = window.AudioContext ?? window.webkitAudioContext
  if (!AudioContextClass) return null
  try {
    return new AudioContextClass()
  } catch (error) {
    warn('不能用 Web Audio，背景聲直接切換', error)
    return null
  }
}

/** 一條背景聲：有 Web Audio 時經音量節點淡入淡出（fades）；沒有時用 audio.volume、不淡 */
function createAmbient(file, context) {
  if (!context) {
    const audio = createAudio(file, AMBIENT_VOLUME)
    audio.loop = true
    return { audio, fades: false, fadeTo: () => {}, mute: () => {} }
  }
  const audio = createAudio(file, 1)
  audio.loop = true
  const gain = context.createGain()
  const level = gain.gain
  level.setValueAtTime(0, context.currentTime)
  context.createMediaElementSource(audio).connect(gain).connect(context.destination)
  return {
    audio,
    fades: true,
    fadeTo(target) {
      const now = context.currentTime
      level.cancelScheduledValues(now)
      level.setValueAtTime(level.value, now)
      level.linearRampToValueAtTime(target, now + FADE_SECONDS)
    },
    mute() {
      level.cancelScheduledValues(context.currentTime)
      level.setValueAtTime(0, context.currentTime)
    },
  }
}

export function useIslandSound() {
  const enabled = ref(readChoice())
  let place = DEFAULT_PLACE
  // 最後回報的位置（換位置的冷卻期間先記著）；冷卻中為 true
  let wanted = DEFAULT_PLACE
  let settling = false
  // 背景聲依位置各建一個，用到才建；Web Audio 在第一次要播背景聲時才建（undefined＝還沒試）
  const ambients = {}
  let context
  const timers = new Set()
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
    if (context === undefined) context = createAudioContext()
    ambients[at] ??= createAmbient(AMBIENT_FILES[at], context)
    return ambients[at]
  }
  function later(callback, ms) {
    const id = setTimeout(() => {
      timers.delete(id)
      callback()
    }, ms)
    timers.add(id)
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
    const ambient = ambientOf(at)
    context?.resume?.().catch((error) => warn('Web Audio 沒有開始', error))
    ambient.fadeTo(AMBIENT_VOLUME)
    ambient.audio.play().catch((error) => {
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
    Object.values(ambients).forEach((ambient) => {
      ambient.mute()
      ambient.audio.pause()
    })
  }

  /** 舊位置的背景聲淡出，淡完還不是目前位置就停；不能淡時直接停 */
  function fadeOut(ambient) {
    if (!ambient.fades) {
      ambient.audio.pause()
      return
    }
    ambient.fadeTo(0)
    later(() => {
      if (ambients[place] !== ambient) ambient.audio.pause()
    }, SETTLE_MS)
  }
  function switchPlace(at) {
    const before = ambients[place]
    ambientRound += 1
    place = at
    if (before) fadeOut(before)
    startAmbient()
  }

  /** 換位置（sea 釣點格、village 部落裡）：交叉淡入淡出；換過一次後 2 秒內先記著，到時以最後的位置為準 */
  function setPlace(at) {
    wanted = at
    if (settling || at === place) return
    switchPlace(at)
    settling = true
    later(() => {
      settling = false
      setPlace(wanted)
    }, SETTLE_MS)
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
    timers.forEach(clearTimeout)
    document.removeEventListener('visibilitychange', followVisibility)
    stopAmbient()
    // 釋放這一頁建的 Web Audio，反覆進出首頁不累積
    context?.close?.().catch((error) => warn('Web Audio 關不掉', error))
  })

  return { enabled, toggle, play, setPlace }
}
