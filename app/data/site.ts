/**
 * Business details, before staff change anything on /staff/settings. What
 * is saved there wins over this file. Anything empty is hidden on the site,
 * so nothing made-up is ever published.
 */
export interface Review {
  name: string
  text: string
  /** 1 to 5. Only reviews sent on /reviews have one. */
  rating?: number
}

export interface Site {
  name: string
  phone: string
  whatsapp: string
  email: string
  instagram: string
  facebook: string
  googleReviews: string
  tripadvisor: string
  /** Guests the boat may carry. null: no limit is checked. */
  seats: number | null
  /** Share of the price asked for as a deposit, in percent. 0: none. */
  depositPercent: number
  /** Shillings for one US dollar and one euro, for a rough price. 0: not shown. */
  usdRate: number
  eurRate: number
  reviews: Review[]
}

export const site: Site = {
  name: 'Wasini Dolphin One',
  phone: '',
  whatsapp: '',
  email: '',
  instagram: '',
  facebook: '',
  googleReviews: '',
  tripadvisor: '',
  seats: null,
  depositPercent: 0,
  usdRate: 0,
  eurRate: 0,
  reviews: [],
}
