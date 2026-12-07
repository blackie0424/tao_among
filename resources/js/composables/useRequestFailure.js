import { ref } from 'vue'

/**
 * 包住 Inertia 請求的回呼，抓出「斷線、逾時或伺服器錯誤」。
 * Inertia 2.0 沒有專用的網路錯誤回呼，但不論結果如何都會呼叫 onFinish：
 * 結束時既沒有成功（onSuccess）、也沒有驗證錯誤（onError），就是請求本身失敗。
 * message 可以是字串，或在失敗當下才算出文字的函式（例如要帶入目前勾選數）。
 */
export function useRequestFailure(message) {
  const failure = ref('')

  function clear() {
    failure.value = ''
  }

  function track(options = {}) {
    clear()
    let gotResult = false

    return {
      ...options,
      onSuccess: (...args) => {
        gotResult = true
        return options.onSuccess?.(...args)
      },
      onError: (...args) => {
        gotResult = true
        return options.onError?.(...args)
      },
      onFinish: (...args) => {
        if (!gotResult) failure.value = typeof message === 'function' ? message() : message
        return options.onFinish?.(...args)
      },
    }
  }

  return { failure, track, clear }
}

/**
 * 沒收到回應，不代表伺服器沒做：可能已經處理完、只是回應在途中遺失。
 * 所以提示不能斷言「沒有成功」，要說「還不確定」，並引導人重新確認實際狀態。
 */
export function unconfirmedMessage(action, next, done = '操作有可能已經完成') {
  return `還不確定有沒有${action}：可能是網路中斷或逾時，${done}。${next}`
}
