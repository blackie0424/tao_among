// #232 拿著魚問家人：「你記的／我們部落說」並排（AC 10）。
// #285 起家人說的話與右欄的值由後端 family 給（田調→玩家多數→回家問老人家），這裡只負責並排與「改成…」的判斷
/** 自己沒記的那一題 */
export const NOT_RECORDED = '還沒記'
/** 這一題沒有田調也沒有玩家說法 */
export const NOBODY_SAID = '還沒有人說'
/** 右欄的值是玩家說的（不是田調）時加在後面的標示 */
export const FROM_PLAYERS = '（玩家說的）'

/** 家人的回答載入中與讀取失敗時家人說的話（#285 AC 6） */
export const FAMILY_LOADING = '嗯……我想一下。'
export const FAMILY_FAILED = '我現在想不起來，等一下再問我。'

/**
 * 並排的兩列（分類、處理方式）：{ question, mine 自己記的（沒記為 null）, values 家人講的值（沒有為空）,
 * source field 田調｜players 玩家說的｜none 都沒有, differs 自己有記、家人有講、而且自己的選擇不在家人講的值裡 }。
 * rows 是後端 family 回的 rows
 */
export function comparisonRows({ my, rows }) {
  return rows.map(({ question, values, source }) => {
    const mine = my?.[question] || null
    return {
      question,
      mine,
      values,
      source,
      differs: mine !== null && values.length > 0 && !values.includes(mine),
    }
  })
}
