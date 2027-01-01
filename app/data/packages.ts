/**
 * The trips, before staff change anything. Prices, names and texts are
 * edited on /staff/settings, and what is saved there wins over this file.
 * Stops and packing lists are edited here.
 *
 * Prices are in Kenyan shillings, per person, unless a field says otherwise.
 * `null` means "not set yet": the site then says the price is confirmed on
 * request.
 */
import { swahili } from './packages.sw.js'

export type Category = 'sea' | 'island'

export const departures = ['Shimoni', 'Ukunda / Diani', 'Mombasa'] as const
export type Departure = (typeof departures)[number]

/** What one adult pays from one place. null: confirmed on request. */
export interface Fare {
  from: Departure
  /** For Kenyan citizens, in shillings. */
  citizen: number | null
  /** For everyone else, in US dollars. */
  foreigner: number | null
}

export type Currency = 'KES' | 'USD'

/** Something each person pays on top of the trip's own price. */
export interface Extra {
  id: string
  /** Everyone on board needs one ticket, so tickets also count the group. Options are up to the guests. */
  kind: 'ticket' | 'option'
  /** A ticket for children. */
  child?: boolean
  label: string
  /** More about it, in a sentence. */
  note?: string
  /** What one costs. null: confirmed on request. */
  each: number | null
  currency: Currency
}

export interface TourPackage {
  slug: string
  name: string
  category: Category
  /** One line, on the cards. */
  summary: string
  /** A short paragraph, on the trip's own page. */
  description: string
  image: string
  imageAlt: string
  /** What happens, in order. */
  stops: { title: string; text: string }[]
  /** What guests should bring. */
  bring: string[]
  priceAdult: number | null
  priceChild: number | null
  /** For residents of Kenya. null: they pay the normal price. */
  priceAdultResident?: number | null
  priceChildResident?: number | null
  /** Prices that depend on where guests leave from. They replace the ones above. */
  fares?: Fare[]
  /** One price for the whole group, in shillings. It replaces every other price. */
  priceBoat?: number | null
  /** What guests pay on top, per person. The Swahili words are in packages.sw.ts. */
  extras?: Extra[]
  /** Transport to Shimoni is not in the price: staff agree it with each group. */
  transportOnTop?: boolean
  /** The largest group the boat may carry on this trip. */
  maxGuests?: number
  /** What the price covers, and what it doesn't. Filled in by staff. */
  includes?: string[]
  excludes?: string[]
  /** Takes seats on the boat. Trips on land don't count towards its limit. */
  usesBoat: boolean
  sw: TripText
}

/** The parts of a trip that are written per language. */
export interface TripText {
  name: string
  summary: string
  description: string
  imageAlt: string
  stops: { title: string; text: string }[]
  bring: string[]
  includes?: string[]
  excludes?: string[]
  extras?: Record<string, { label: string; note?: string }>
}

/** Most guests one online booking may have, until the number of seats is set. */
export const MAX_GUESTS = 20

export const packages: TourPackage[] = [
  {
    slug: 'wasini-island-day',
    name: 'Kisite-Mpunguti Marine Tour',
    category: 'sea',
    summary: 'A full day at the marine park with snorkelling, diving and meals, and dolphins to look for on the way.',
    description:
      'Our full day out. We leave Shimoni by boat and look for dolphins on the way to Kisite-Mpunguti Marine Park, where you can snorkel and dive over the reef. Then we cross to Wasini Island for a seafood lunch and a walk through the village. The price covers everything, from park fees to diving gear. Tell us when you book if you want to dive.',
    image: '/images/beach.webp',
    imageAlt: 'The black-hulled Dolphin I pulled up on white sand beside turquoise water',
    stops: [
      { title: 'Board at Shimoni', text: 'Meet the crew, pick a life jacket and find a seat in the shade.' },
      { title: 'Look for dolphins', text: 'We cruise the channel slowly and keep our distance when we find them.' },
      { title: 'Snorkel and dive at Kisite', text: 'Down the ladder and over the coral in the marine park.' },
      { title: 'Lunch on Wasini', text: 'A seafood lunch on the island.' },
      { title: 'Walk the village', text: 'Meet the people who live here before the ride back.' },
    ],
    bring: ['Swimwear and a towel', 'Sunscreen and a hat', 'Shoes for walking', 'Your passport, or your ID if you are a Kenyan citizen', 'A dry bag for your phone'],
    priceAdult: null,
    priceChild: null,
    fares: [
      { from: 'Shimoni', citizen: 4500, foreigner: 70 },
      { from: 'Ukunda / Diani', citizen: 6000, foreigner: 90 },
      { from: 'Mombasa', citizen: 7000, foreigner: 110 },
    ],
    includes: ['Transport from where you start', 'The boat trip to the marine park', 'Marine park fees', 'Snorkelling and diving, with all the gear', 'Meals'],
    usesBoat: true,
    sw: swahili['wasini-island-day'],
  },
  {
    slug: 'private-tour',
    name: 'Private Wasini Island Boat Trip',
    category: 'sea',
    summary: 'The boat, her crew and a guide for your group only, up to 12 people, at one price for everyone on board.',
    description:
      'Your own day on the water, with nobody else on board. We look for dolphins, snorkel with a guide and stop at Wasini, at a pace that suits your group of up to 12. Drinks, fruit and Swahili snacks are on board. Marine park tickets are paid on top, and you can add a scuba dive or a lunch buffet when you book.',
    image: '/images/breakfast.webp',
    imageAlt: 'Two guests having breakfast on the cushioned benches under the canopy, close to a green shore',
    stops: [
      { title: 'Plan it with us', text: 'Say who is coming and what you want to see. We confirm the plan before you travel.' },
      { title: 'Board with your group', text: 'Meet the crew, pick a life jacket and sit where you like.' },
      { title: 'Go at your own pace', text: 'Dolphins, the reef or the island, in the order that suits you and the sea.' },
    ],
    bring: ['Swimwear and a towel', 'Sunscreen and a hat', 'Your passport, or your ID if you are a Kenyan citizen', 'Music, if you like'],
    priceAdult: null,
    priceChild: null,
    priceBoat: 30_000,
    maxGuests: 12,
    transportOnTop: true,
    extras: [
      { id: 'citizen', kind: 'ticket', label: 'Kenyan adults', note: 'Bring your ID.', each: 500, currency: 'KES' },
      { id: 'citizenChild', kind: 'ticket', child: true, label: 'Kenyan children', each: 250, currency: 'KES' },
      { id: 'resident', kind: 'ticket', label: 'Foreigners who live, work or study in Kenya', note: 'Bring your passport.', each: 700, currency: 'KES' },
      { id: 'african', kind: 'ticket', label: 'Visitors from other African countries', note: 'Bring your passport.', each: 17, currency: 'USD' },
      { id: 'visitor', kind: 'ticket', label: 'Visitors from outside Africa', note: 'Bring your passport.', each: 25, currency: 'USD' },
      { id: 'visitorChild', kind: 'ticket', child: true, label: 'Children who are not Kenyan', note: 'Bring their passports.', each: null, currency: 'USD' },
      { id: 'dive', kind: 'option', label: 'Scuba dive', note: '45 to 60 minutes with a guide and all the gear, for beginners and experienced divers.', each: 70, currency: 'USD' },
      { id: 'lunch', kind: 'option', label: 'Lunch buffet', note: 'Coconut rice, coconut sauce, potato, chapati, seaweed and cassava, with crab, fish, chicken or a vegetarian dish. Tell us your choice when you book.', each: 1500, currency: 'KES' },
    ],
    includes: ['The whole boat, with her crew', 'Looking for dolphins', 'Guided snorkelling, with the gear', 'Life jackets', 'Water, soda, fruit and Swahili snacks', 'A personal guide for your group'],
    excludes: ['Transport from Mombasa or Diani. We can arrange it: the price depends on where we pick you up and how many you are.'],
    usesBoat: true,
    sw: swahili['private-tour'],
  },
  {
    slug: 'dolphin-watching',
    name: 'Dolphin Watching',
    category: 'sea',
    summary: 'A slower trip on open water with one job: finding the dolphins.',
    description:
      'For anyone who would rather stay dry. We take the boat out into the waters around Wasini and spend the time looking for dolphins. They are wild, so we can never promise a sighting.',
    image: '/images/at-sea.webp',
    imageAlt: 'Guests in life jackets under the canopy of Dolphin I out on open water',
    stops: [
      { title: 'Board at Shimoni', text: 'Life jackets on, then out past the island.' },
      { title: 'Search the channel', text: 'The crew watch the water and head for where dolphins usually pass.' },
      { title: 'Watch quietly', text: 'Engine low, cameras out, no chasing.' },
    ],
    bring: ['Sunscreen and a hat', 'A light layer for the wind', 'A camera'],
    priceAdult: null,
    priceChild: null,
    usesBoat: true,
    sw: swahili['dolphin-watching'],
  },
  {
    slug: 'kisite-snorkelling',
    name: 'Kisite Snorkelling',
    category: 'sea',
    summary: 'Time in the water over the coral at Kisite-Mpunguti Marine Park.',
    description:
      'More reef, less rush. We take you to Kisite-Mpunguti Marine Park and give you proper time in the water. Tell us when you book if anyone in your group is new to snorkelling or not a strong swimmer.',
    image: '/images/wade-in.webp',
    imageAlt: 'Swimmers beside the boat in shallow water, with its blue and white painted bow',
    stops: [
      { title: 'Board at Shimoni', text: 'A short safety talk before we leave.' },
      { title: 'Cross to the marine park', text: 'Keep an eye out for dolphins on the way.' },
      { title: 'Swim the reef', text: 'In by the ladder, and back aboard whenever you want a rest.' },
    ],
    bring: ['Swimwear and a towel', 'Reef-safe sunscreen', 'Your own mask, if you prefer it'],
    priceAdult: null,
    priceChild: null,
    usesBoat: true,
    sw: swahili['kisite-snorkelling'],
  },
  {
    slug: 'village-and-seafood',
    name: 'Village & Seafood Lunch',
    category: 'island',
    summary: 'Cross to Wasini, walk the village and sit down to a seafood lunch.',
    description:
      'A gentle day for people who like food and company more than swimming. We cross from Shimoni to Wasini Island, walk through the village with a guide, and stay for a seafood lunch.',
    image: '/images/island.svg',
    imageAlt: 'Illustration of a sailing boat off a green island with palm trees and houses',
    stops: [
      { title: 'Cross from Shimoni', text: 'The boat ride over to the island.' },
      { title: 'Walk the village', text: 'See daily life on Wasini at walking pace.' },
      { title: 'Seafood lunch', text: 'Tell us about allergies when you book.' },
    ],
    bring: ['Comfortable shoes', 'Clothes that cover shoulders and knees for the village', 'Sunscreen'],
    priceAdult: null,
    priceChild: null,
    usesBoat: true,
    sw: swahili['village-and-seafood'],
  },
  {
    slug: 'shimoni-caves',
    name: 'Shimoni Slave Caves',
    category: 'island',
    summary: 'A visit to the coastal caves and the hard history they hold.',
    description:
      'The caves at Shimoni are tied to the slave trade on this coast. We visit with time to listen and ask questions. It is a serious stop, and it pairs well with a crossing to Wasini.',
    image: '/images/cave.svg',
    imageAlt: 'Illustration of two people standing at the bright mouth of a dark cave',
    stops: [
      { title: 'Meet in Shimoni', text: 'The caves are in the village, close to the shore.' },
      { title: 'Visit the caves', text: 'Hear what happened here and along the coast.' },
      { title: 'Time in Shimoni', text: 'Walk the waterfront before heading back.' },
    ],
    bring: ['Closed shoes with grip', 'Water'],
    priceAdult: null,
    priceChild: null,
    usesBoat: false,
    sw: swahili['shimoni-caves'],
  },
]
