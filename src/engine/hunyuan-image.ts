/** Encode one photo as standard Base64 for POST /send. Resizes in the browser to stay under the 16 MiB API body limit. */

const MAX_EDGE = 1280

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

export async function imageBlobToBase64(blob: Blob, maxEdge = MAX_EDGE): Promise<string> {
  if (typeof document === 'undefined' || typeof createImageBitmap !== 'function') {
    return bytesToBase64(new Uint8Array(await blob.arrayBuffer()))
  }
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    return bytesToBase64(new Uint8Array(await blob.arrayBuffer()))
  }
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const jpeg = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(encoded => (encoded ? resolve(encoded) : reject(new Error('Could not encode the photo.'))), 'image/jpeg', 0.86)
  })
  return bytesToBase64(new Uint8Array(await jpeg.arrayBuffer()))
}
