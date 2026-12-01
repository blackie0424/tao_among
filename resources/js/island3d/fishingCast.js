// #233 甩竿到上鉤的節奏（驗收條件 7、8，規格修訂 3）：按「釣魚」開始甩竿（swing）→ 浮標落水、浮動等待
// （wait，每次隨機 2～4 秒）→ 上鉤（bite，1 秒）→ 完成。整段都算甩竿中：再按不重新計時，取消就回到沒在甩竿。
// 時間用場景的經過秒數（elapsedSeconds）。不依賴 three.js，場景只照 phase、stage 與 progress 畫。
// #241 起玩家的甩竿不一定上鉤（AC 9、10）：等待結束時 70% 有魚來咬，浮標沉下後 1.5 秒內拉竿（hookCast）
// 才進入拉線（reel），太慢或沒魚咬就結束（missed）。叔叔的甩竿動畫（family.js，沒有 bites）照舊一定上鉤 1 秒。

/** 甩竿動作幾秒 */
export const SWING_SECONDS = 0.7
/** 浮標落水後等多久才上鉤（秒，每次在這個範圍裡隨機） */
export const WAIT_SECONDS = { min: 2, max: 4 }
/** 叔叔的上鉤（浮標下沉、水花）幾秒 */
export const BITE_SECONDS = 1
/** #241 玩家甩竿後有魚來咬的機率 */
export const BITE_CHANCE = 0.7
/** #241 浮標沉下後幾秒內拉竿都算（含剛好這個秒數） */
export const HOOK_WINDOW_SECONDS = 1.5
// 秒數相減的浮點誤差（剛好 1.5 秒不會算成 1.5000000000000004）
const TIME_EPSILON = 1e-9

/** 沒在甩竿 */
export function createCast() {
  return { phase: 'idle' }
}

/**
 * 在 now 秒開始甩竿，用 random（0～1）先抽這一次的等待時間、再抽有沒有魚來咬（bites）；
 * 已經在甩竿中就不變
 */
export function startCast(cast, now, random = Math.random) {
  if (cast.phase === 'casting') {
    return cast
  }
  const waitSeconds = WAIT_SECONDS.min + random() * (WAIT_SECONDS.max - WAIT_SECONDS.min)
  return { phase: 'casting', startedAt: now, waitSeconds, bites: random() < BITE_CHANCE }
}

/** 浮標沉下後經過幾秒（還沒沉下為負數） */
const sinceBite = (cast, now) => now - cast.startedAt - SWING_SECONDS - cast.waitSeconds

/** 玩家甩竿等待結束之後：沒魚咬就結束；有魚咬是上鉤（拉竿窗口），太慢就結束；拉到了是拉線 */
function afterWait(cast, elapsed) {
  if (cast.hooked) {
    return { ...cast, stage: 'reel', progress: 0 }
  }
  if (!cast.bites) {
    return { phase: 'missed', reason: 'nobite' }
  }
  if (elapsed > HOOK_WINDOW_SECONDS + TIME_EPSILON) {
    return { phase: 'missed', reason: 'late' }
  }
  return { ...cast, stage: 'bite', progress: Math.min(elapsed / HOOK_WINDOW_SECONDS, 1) }
}

/**
 * 時間走到 now：甩竿中帶上這一段 stage（swing／wait／bite／reel）與這一段的進度 progress（0～1）。
 * 叔叔（沒有 bites）三段都走完變成 done；玩家見 afterWait（結束時是 { phase: 'missed', reason }）；
 * 其他情況不變
 */
export function advanceCast(cast, now) {
  if (cast.phase !== 'casting') {
    return cast
  }
  const uncle = cast.bites === undefined
  const stages = [
    ['swing', SWING_SECONDS],
    ['wait', cast.waitSeconds],
    ...(uncle ? [['bite', BITE_SECONDS]] : []),
  ]
  let elapsed = now - cast.startedAt
  for (const [stage, seconds] of stages) {
    if (elapsed < seconds) {
      return { ...cast, stage, progress: elapsed / seconds }
    }
    elapsed -= seconds
  }
  return uncle ? { phase: 'done' } : afterWait(cast, elapsed)
}

/** #241 在 now 秒拉竿：浮標沉下後 1.5 秒內（含剛好 1.5 秒）就上鉤、進入拉線（hooked）；其他時候不變 */
export function hookCast(cast, now) {
  if (cast.phase !== 'casting' || !cast.bites || cast.hooked) {
    return cast
  }
  const elapsed = sinceBite(cast, now)
  if (elapsed < 0 || elapsed > HOOK_WINDOW_SECONDS + TIME_EPSILON) {
    return cast
  }
  return { ...cast, hooked: true }
}

/** 取消（走開、切到背景、離開頁面）；#241 拉線結束時也用它收線 */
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
