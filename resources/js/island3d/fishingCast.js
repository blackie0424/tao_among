// #233 甩竿的計時（驗收條件 7、8）：按「釣魚」開始，CAST_SECONDS 秒後完成；甩竿中再按不重新計時，
// 取消就回到沒在甩竿。時間用場景的經過秒數（elapsedSeconds）。不依賴 three.js，場景只照 phase 與 progress 畫。
// 之後由 #241 換成真正的釣法。

/** 甩竿到釣到要幾秒 */
export const CAST_SECONDS = 2

/** 沒在甩竿 */
export function createCast() {
  return { phase: 'idle' }
}

/** 在 now 秒開始甩竿；已經在甩竿中就不變 */
export function startCast(cast, now) {
  return cast.phase === 'casting' ? cast : { phase: 'casting', startedAt: now }
}

/** 時間走到 now：甩竿中帶上進度 progress（0～1），滿 CAST_SECONDS 秒變成 done；其他情況不變 */
export function advanceCast(cast, now) {
  if (cast.phase !== 'casting') {
    return cast
  }
  const progress = Math.min(1, (now - cast.startedAt) / CAST_SECONDS)
  return progress >= 1 ? { phase: 'done', progress: 1 } : { ...cast, progress }
}

/** 取消（走開、切到背景、離開頁面） */
export function cancelCast() {
  return createCast()
}

/**
 * 玩家要面向哪裡：甩竿中一直面海（seaward() 算面海方向，在水邊範圍裡移動也一樣），否則照 otherwise
 *（移動方向或面向家人）
 */
export function facingWhileCasting(cast, seaward, otherwise) {
  return cast.phase === 'casting' ? seaward() : otherwise
}
