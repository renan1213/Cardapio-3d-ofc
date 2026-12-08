export const BRAND_COLORS = [
  { value: '#1f3fae', name: 'Cobalto' },
  { value: '#2f6b3a', name: 'Manjericão' },
  { value: '#c2412d', name: 'Tomate' },
  { value: '#7a1f33', name: 'Vinho' },
  { value: '#d99a1e', name: 'Açafrão' },
  { value: '#6b4226', name: 'Café' },
  { value: '#0f5e66', name: 'Petróleo' },
  { value: '#2b2f36', name: 'Grafite' },
] as const

export const DEFAULT_BRAND_COLOR: string = BRAND_COLORS[0].value

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/

export function isHexColor(value: string) {
  return HEX_COLOR_PATTERN.test(value)
}

export function getBrandColorName(value: string) {
  return BRAND_COLORS.find((color) => color.value === value)?.name ?? 'Personalizada'
}

function toLinearChannel(channel: number) {
  const normalized = channel / 255
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
}

/** True when light text reaches WCAG AA contrast (4.5:1) on the given background. */
export function prefersLightText(hexColor: string) {
  const [red, green, blue] = [1, 3, 5].map((offset) =>
    toLinearChannel(Number.parseInt(hexColor.slice(offset, offset + 2), 16)),
  )
  const luminance = 0.2126 * red + 0.7152 * green + 0.0722 * blue
  return 1.05 / (luminance + 0.05) >= 4.5
}

const INITIALS_STOPWORDS = new Set(['a', 'o', 'e', 'de', 'da', 'do', 'das', 'dos', '&'])

export function getInitials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const significant = words.filter((word) => !INITIALS_STOPWORDS.has(word.toLowerCase()))
  const source = significant.length > 0 ? significant : words

  if (source.length === 0) return '?'
  if (source.length === 1) return Array.from(source[0]).slice(0, 2).join('').toUpperCase()
  return `${Array.from(source[0])[0]}${Array.from(source[1])[0]}`.toUpperCase()
}
