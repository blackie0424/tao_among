import { TextureLoader } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

/**
 * 魚島所有 glb 共用的載入器。
 * GLTFLoader 在 Safari 17 以上預設用 ImageBitmap 載貼圖，手機休眠回來後 iOS 可能已丟掉內容，
 * 重新上傳時人物與漁船變全黑（#257）；這裡改回一般圖片載入（three 給舊 Safari 的同一條路徑），圖片可重新解碼。
 */
function useImageTextures(parser) {
  const loader = new TextureLoader(parser.options.manager)
  loader.setCrossOrigin(parser.options.crossOrigin)
  loader.setWithCredentials(parser.options.withCredentials)
  parser.textureLoader = loader
  return { name: 'IslandImageTextures' }
}

export function createModelLoader() {
  const loader = new GLTFLoader()
  loader.register(useImageTextures)
  return loader
}
