const experiences = {
  'brasa-burger': 'Brasa Burger — Cardápio 3D',
} as const

export const menuExperiences = Object.entries(experiences)

export function isMenuExperience(key: string | null): key is keyof typeof experiences {
  return key !== null && Object.hasOwn(experiences, key)
}
