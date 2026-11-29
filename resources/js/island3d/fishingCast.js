// #233 甩竿到上鉤的節奏（驗收條件 7、8，規格修訂 3）：按「釣魚」開始甩竿（swing）→ 浮標落水、浮動等待
// （wait，每次隨機 2～4 秒）→ 上鉤（bite，1 秒）→ 完成。整段都算甩竿中：再按不重新計時，取消就回到沒在甩竿。
// 時間用場景的經過秒數（elapsedSeconds）。不依賴 three.js，場景只照 phase、stage 與 progress 畫。
// 之後由 #241 換成真正的釣法。

/** 甩竿動作幾秒 */
export const SWING_SECONDS = 0.7
/** 浮標落水後等多久才上鉤（秒，每次在這個範圍裡隨機） */
export const WAIT_SECONDS = { min: 2, max: 4 }
/** 上鉤（浮標下沉、水花、「有魚上鉤了！」）幾秒 */
export const BITE_SECONDS = 1

/** 沒在甩竿 */
export function createCast() {
  return { phase: 'idle' }
}

/** 在 now 秒開始甩竿，用 random（0～1）抽這一次的等待時間；已經在甩竿中就不變 */
export function startCast(cast, now, random = Math.random) {
  if (cast.phase === 'casting') {
    return cast
  }
  const waitSeconds = WAIT_SECONDS.min + random() * (WAIT_SECONDS.max - WAIT_SECONDS.min)
  return { phase: 'casting', startedAt: now, waitSeconds }
}

/**
 * 時間走到 now：甩竿中帶上這一段 stage（swing／wait／bite）與這一段的進度 progress（0～1），
 * 三段都走完變成 done；其他情況不變
 */
export function advanceCast(cast, now) {
  if (cast.phase !== 'casting') {
    return cast
  }
  const stages = [
    ['swing', SWING_SECONDS],
    ['wait', cast.waitSeconds],
    ['bite', BITE_SECONDS],
  ]
  let elapsed = now - cast.startedAt
  for (const [stage, seconds] of stages) {
    if (elapsed < seconds) {
      return { ...cast, stage, progress: elapsed / seconds }
    }
    elapsed -= seconds
  }
  return { phase: 'done' }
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
