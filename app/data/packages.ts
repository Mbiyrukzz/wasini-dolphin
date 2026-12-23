/**
 * The trips, before staff change anything. Prices, names and texts are
 * edited on /staff/settings, and what is saved there wins over this file.
 * Stops and packing lists are edited here.
 *
 * Prices are in Kenyan shillings, per person. `null` means "not set yet":
 * the site then says the price is confirmed on request.
 */
import { swahili } from './packages.sw.js'

export type Category = 'sea' | 'island'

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
}

export const departures = ['Shimoni', 'Diani Beach', 'Mombasa'] as const

/** Most guests one online booking may have, until the number of seats is set. */
export const MAX_GUESTS = 20

export const packages: TourPackage[] = [
  {
    slug: 'wasini-island-day',
    name: 'Wasini Island Day',
    category: 'sea',
    summary: 'Dolphins, the reef, a seafood lunch and the village, all in one day on the boat.',
    description:
      'Our full day out. We leave Shimoni by boat, look for dolphins on the way to Kisite-Mpunguti Marine Park, stop to snorkel over the reef, then cross to Wasini Island for seafood and a walk through the village.',
    image: '/images/beach.webp',
    imageAlt: 'The black-hulled Dolphin I pulled up on white sand beside turquoise water',
    stops: [
      { title: 'Board at Shimoni', text: 'Meet the crew, pick a life jacket and find a seat in the shade.' },
      { title: 'Look for dolphins', text: 'We cruise the channel slowly and keep our distance when we find them.' },
      { title: 'Snorkel at Kisite', text: 'Down the ladder and over the coral in the marine park.' },
      { title: 'Lunch on Wasini', text: 'A seafood lunch on the island.' },
      { title: 'Walk the village', text: 'Meet the people who live here before the ride back.' },
    ],
    bring: ['Swimwear and a towel', 'Sunscreen and a hat', 'Shoes for walking', 'A dry bag for your phone'],
    priceAdult: null,
    priceChild: null,
    usesBoat: true,
    sw: swahili['wasini-island-day'],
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
