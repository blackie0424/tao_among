import { onBeforeUnmount, onMounted, ref } from 'vue'

// #296 魚島的聲音：預設關，玩家打開才出聲並記在這台裝置。關著時不建立播放器，也就不下載聲音檔。
// 海浪循環播放、分頁在背景時停；瀏覽器還不讓出聲（重新整理後還沒點過畫面）時，等第一次點畫面或按鍵再播。
// 播放失敗不打斷遊戲，只在主控台留一行警告。
const SOUND_STORAGE_KEY = 'island.sound'
const STORED_ON = 'on'
const STORED_OFF = 'off'
const SOUND_DIR = '/island3d/sounds'
const AMBIENT_FILE = 'waves.mp3'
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
  let ambient = null
  let effects = null
  let waitingForUnlock = false

  function ensureLoaded() {
    if (ambient) return
    ambient = createAudio(AMBIENT_FILE, AMBIENT_VOLUME)
    ambient.loop = true
    effects = Object.fromEntries(
      Object.entries(EFFECT_FILES).map(([name, file]) => [name, createAudio(file, EFFECT_VOLUME)])
    )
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
    stopWaitingForUnlock()
    startAmbient()
  }

  function startAmbient() {
    if (!enabled.value || document.hidden) return
    ensureLoaded()
    ambient.play().catch((error) => {
      warn('海浪播不出來', error)
      if (error?.name === 'NotAllowedError') waitForUnlock()
    })
  }
  function stopAmbient() {
    stopWaitingForUnlock()
    ambient?.pause()
  }

  /** 播一個動作聲音（cast、bite、caught、note）；關著或分頁在背景時不播，再次觸發從頭播 */
  function play(name) {
    if (!enabled.value || document.hidden) return
    ensureLoaded()
    const audio = effects[name]
    audio.currentTime = 0
    audio.play().catch((error) => warn(`${name} 播不出來`, error))
  }

  function toggle() {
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
    document.removeEventListener('visibilitychange', followVisibility)
    stopAmbient()
  })

  return { enabled, toggle, play }
}
