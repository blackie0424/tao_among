const NAME_SEPARATOR = '、'

/** 魚名依「、」拆成拼字：去頭尾空白、略過空字串、重複的只留第一個（與後端 FishNameSplitter 同規則）。 */
export function splitFishName(name) {
  const parts = String(name ?? '')
    .split(NAME_SEPARATOR)
    .map((part) => part.trim())
    .filter((part) => part !== '')
  return [...new Set(parts)]
}

/** 一個拼字底下的錄音，魚頁播哪一段：被指定為主要發音（is_primary）的，沒有就播最早（編號最小）的一段。 */
export function chooseRecording(audios) {
  const sorted = [...(audios ?? [])].sort((a, b) => a.id - b.id)
  return sorted.find((audio) => audio.is_primary) ?? sorted[0] ?? null
}

/**
 * 每個拼字在魚頁上播哪一段（見 chooseRecording）。沒有錄音的拼字不回傳。
 * @returns {{ spelling: string, audio: object }[]}
 */
export function pickSpellingRecordings(fish) {
  const audios = fish?.audios ?? []
  return splitFishName(fish?.name).flatMap((spelling) => {
    const chosen = chooseRecording(audios.filter((audio) => audio.spoken_name === spelling && audio.url))
    return chosen ? [{ spelling, audio: chosen }] : []
  })
}

/**
 * 魚頁每個名稱的顯示列（#350）。名稱來源：後端組好的 fish.names（[{ name, name_tribes }]，
 * 主要名稱＋舊名稱＋部落名稱，相同文字一次）；沒有（舊資料或其他頁面）就用魚名拆出的名稱。
 *
 * 名稱有部落標籤：每個部落一個 tag，播那一組（部落、名稱）的錄音（沒指定就最早）；
 * 名稱沒有標籤：播這個名稱所有錄音裡選出的一段（行為與以前相同）。沒有可播的錄音時 audio 為 null。
 * 一般使用者拿不到 name_tribes 與錄音，所以沒有 tag。
 * @returns {{ name: string, audio: object|null, tags: { tribe: string, audio: object|null }[] }[]}
 */
export function pickNameRows(fish) {
  const audios = (fish?.audios ?? []).filter((audio) => audio.url)
  const names = Array.isArray(fish?.names)
    ? fish.names.map((item) => ({ name: item.name, tribes: item.name_tribes ?? [] }))
    : splitFishName(fish?.name).map((name) => ({ name, tribes: [] }))

  return names.map(({ name, tribes }) => ({
    name,
    audio: chooseRecording(audios.filter((audio) => audio.spoken_name === name)),
    tags: tribes.map((tribe) => ({
      tribe,
      audio: chooseRecording(audios.filter((audio) => audio.spoken_name === name && audio.locate === tribe)),
    })),
  }))
}
