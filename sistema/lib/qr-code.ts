import { create } from 'qrcode'

const QUIET_ZONE_MODULES = 4
// Pure black on white keeps printed codes readable by every scanner.
const DARK_MODULE_COLOR = '#000000'
const LIGHT_MODULE_COLOR = '#ffffff'

export type QrCode = {
  /** Modules per side, including the quiet zone. */
  dimension: number
  /** SVG path data for the dark modules, already offset by the quiet zone. */
  path: string
  isDark: (row: number, column: number) => boolean
  size: number
}

export function createQrCode(text: string): QrCode {
  const { modules } = create(text, { errorCorrectionLevel: 'M' })
  const size = modules.size
  const isDark = (row: number, column: number) => modules.data[row * size + column] === 1

  const segments: string[] = []
  for (let row = 0; row < size; row++) {
    let column = 0
    while (column < size) {
      if (!isDark(row, column)) {
        column++
        continue
      }
      const runStart = column
      while (column < size && isDark(row, column)) column++
      const runLength = column - runStart
      segments.push(
        `M${runStart + QUIET_ZONE_MODULES} ${row + QUIET_ZONE_MODULES}h${runLength}v1h-${runLength}z`,
      )
    }
  }

  return {
    dimension: size + QUIET_ZONE_MODULES * 2,
    path: segments.join(''),
    isDark,
    size,
  }
}

export function qrCodeToSvg(qrCode: QrCode) {
  const { dimension, path } = qrCode
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dimension} ${dimension}" width="1024" height="1024" shape-rendering="crispEdges">`,
    `<rect width="${dimension}" height="${dimension}" fill="${LIGHT_MODULE_COLOR}"/>`,
    `<path d="${path}" fill="${DARK_MODULE_COLOR}"/>`,
    '</svg>',
  ].join('')
}

export function qrCodeToPngBlob(qrCode: QrCode, minimumPixels = 1024) {
  const scale = Math.ceil(minimumPixels / qrCode.dimension)
  const canvas = document.createElement('canvas')
  canvas.width = qrCode.dimension * scale
  canvas.height = qrCode.dimension * scale

  const context = canvas.getContext('2d')
  if (!context) return Promise.reject(new Error('Canvas indisponível neste navegador.'))

  context.fillStyle = LIGHT_MODULE_COLOR
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = DARK_MODULE_COLOR

  for (let row = 0; row < qrCode.size; row++) {
    for (let column = 0; column < qrCode.size; column++) {
      if (qrCode.isDark(row, column)) {
        context.fillRect(
          (column + QUIET_ZONE_MODULES) * scale,
          (row + QUIET_ZONE_MODULES) * scale,
          scale,
          scale,
        )
      }
    }
  }

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Não foi possível gerar a imagem.'))
    }, 'image/png')
  })
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
