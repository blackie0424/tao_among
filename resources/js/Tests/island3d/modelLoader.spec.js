import { afterEach, describe, expect, it, vi } from 'vitest'
import { ImageBitmapLoader, TextureLoader } from 'three'
import { createModelLoader } from '../../island3d/modelLoader'

const SAFARI_17_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
const MINIMAL_GLTF = JSON.stringify({ asset: { version: '2.0' } })

function textureLoaderOf(loader) {
  return new Promise((resolve, reject) => {
    loader.parse(MINIMAL_GLTF, '', (gltf) => resolve(gltf.parser.textureLoader), reject)
  })
}

describe('魚島模型載入器', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('Safari 17 且支援 createImageBitmap 時，貼圖仍用一般圖片載入，不用 ImageBitmap', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.resolve())
    vi.stubGlobal('navigator', { userAgent: SAFARI_17_USER_AGENT })

    const textureLoader = await textureLoaderOf(createModelLoader())

    expect(textureLoader).toBeInstanceOf(TextureLoader)
    expect(textureLoader).not.toBeInstanceOf(ImageBitmapLoader)
  })
})
