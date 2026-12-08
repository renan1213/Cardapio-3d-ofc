export type Restaurant = {
  id: string
  name: string
  slug: string
  menuKey: string | null
  externalMenuUrl: string | null
  description: string | null
  paymentDueDate: string | null
  brandColor: string
  isActive: boolean
  hasMenu: boolean
}

export type PublicRestaurant = Omit<Restaurant, 'id' | 'hasMenu' | 'paymentDueDate'>
