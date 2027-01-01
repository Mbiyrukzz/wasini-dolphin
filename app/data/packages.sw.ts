import type { TripText } from './packages.js'

/** The trips in Swahili. */
export const swahili: Record<string, TripText> = {
  'wasini-island-day': {
    name: 'Safari ya Bahari ya Kisite-Mpunguti',
    summary: 'Siku nzima kwenye hifadhi ya bahari: kuogelea juu ya matumbawe, kupiga mbizi na chakula, na pomboo wa kutafuta njiani.',
    description:
      'Hii ni safari yetu ya siku nzima. Tunaondoka Shimoni kwa boti na kutafuta pomboo tukielekea Hifadhi ya Bahari ya Kisite-Mpunguti, ambako unaweza kuogelea juu ya matumbawe na kupiga mbizi. Kisha tunavuka hadi Kisiwa cha Wasini kwa chakula cha mchana cha baharini na matembezi kijijini. Bei inajumuisha kila kitu, kuanzia ada za hifadhi hadi vifaa vya kupiga mbizi. Tuambie unapoweka nafasi kama ungependa kupiga mbizi.',
    imageAlt: 'Boti nyeusi ya Dolphin I kwenye mchanga mweupe kando ya bahari ya samawati',
    stops: [
      { title: 'Panda boti Shimoni', text: 'Kutana na wahudumu, vaa jaketi la kuokoa maisha na utafute kiti kivulini.' },
      { title: 'Tafuta pomboo', text: 'Tunakwenda polepole na kukaa umbali mzuri tunapowaona.' },
      { title: 'Ogelea na upige mbizi Kisite', text: 'Shuka kwa ngazi uone matumbawe ndani ya hifadhi.' },
      { title: 'Chakula Wasini', text: 'Chakula cha mchana cha baharini kisiwani.' },
      { title: 'Tembea kijijini', text: 'Kutana na wenyeji kabla ya safari ya kurudi.' },
    ],
    bring: ['Nguo za kuogelea na taulo', 'Mafuta ya kujikinga na jua na kofia', 'Viatu vya kutembea', 'Pasipoti yako, au kitambulisho kama wewe ni raia wa Kenya', 'Mfuko usioingiza maji kwa simu yako'],
    includes: ['Usafiri kutoka unapoanzia', 'Safari ya boti hadi hifadhi ya bahari', 'Ada za hifadhi ya bahari', 'Kuogelea juu ya matumbawe na kupiga mbizi, pamoja na vifaa vyote', 'Chakula'],
  },
  'private-tour': {
    name: 'Safari ya Faragha ya Boti, Kisiwa cha Wasini',
    summary: 'Boti, wahudumu na mwongozaji kwa kikundi chako tu, hadi watu 12, kwa bei moja kwa wote.',
    description:
      'Siku yako mwenyewe baharini, bila wageni wengine botini. Tunatafuta pomboo, tunaogelea juu ya matumbawe pamoja na mwongozaji na kusimama Wasini, kwa mwendo unaokufaa kikundi chako cha hadi watu 12. Vinywaji, matunda na vitafunio vya Kiswahili vipo botini. Tiketi za hifadhi ya bahari hulipwa juu ya bei hii, na unaweza kuongeza kupiga mbizi au chakula cha mchana unapoweka nafasi.',
    imageAlt: 'Wageni wawili wakila kiamsha kinywa kwenye viti vyenye mito chini ya kivuli cha boti, karibu na ufuo wa kijani',
    stops: [
      { title: 'Panga nasi', text: 'Tuambie nani anakuja na mnataka kuona nini. Tunathibitisha mpango kabla ya safari.' },
      { title: 'Panda na kikundi chako', text: 'Kutana na wahudumu, vaa jaketi la kuokoa maisha na ukae unapopenda.' },
      { title: 'Nenda kwa mwendo wako', text: 'Pomboo, matumbawe au kisiwa, kwa mpangilio unaokufaa wewe na bahari.' },
    ],
    bring: ['Nguo za kuogelea na taulo', 'Mafuta ya kujikinga na jua na kofia', 'Pasipoti yako, au kitambulisho kama wewe ni raia wa Kenya', 'Muziki, ukipenda'],
    includes: ['Boti nzima, pamoja na wahudumu wake', 'Kutafuta pomboo', 'Kuogelea juu ya matumbawe na mwongozaji, pamoja na vifaa', 'Majaketi ya kuokoa maisha', 'Maji, soda, matunda na vitafunio vya Kiswahili', 'Mwongozaji wa kikundi chako'],
    excludes: ['Usafiri kutoka Mombasa au Diani. Tunaweza kuupanga: bei inategemea tunakowachukua na idadi yenu.'],
    extras: {
      citizen: { label: 'Watu wazima Wakenya', note: 'Beba kitambulisho chako.' },
      citizenChild: { label: 'Watoto Wakenya' },
      resident: { label: 'Wageni wanaoishi, kufanya kazi au kusoma Kenya', note: 'Beba pasipoti yako.' },
      african: { label: 'Wageni kutoka nchi nyingine za Afrika', note: 'Beba pasipoti yako.' },
      visitor: { label: 'Wageni kutoka nje ya Afrika', note: 'Beba pasipoti yako.' },
      visitorChild: { label: 'Watoto wasio Wakenya', note: 'Beba pasipoti zao.' },
      dive: { label: 'Kupiga mbizi', note: 'Dakika 45 hadi 60 na mwongozaji, pamoja na vifaa vyote, kwa wanaoanza na wazoefu.' },
      lunch: { label: 'Chakula cha mchana (bafe)', note: 'Wali wa nazi, mchuzi wa nazi, viazi, chapati, mwani na muhogo, pamoja na kaa, samaki, kuku au chakula cha mboga. Tuambie chaguo lako unapoweka nafasi.' },
    },
  },
  'dolphin-watching': {
    name: 'Kutazama Pomboo',
    summary: 'Safari ya utulivu baharini yenye kazi moja: kuwatafuta pomboo.',
    description:
      'Kwa wale ambao hawataki kulowa. Tunapeleka boti kwenye maji yanayozunguka Wasini na kutumia muda kuwatafuta pomboo. Ni wanyama wa porini, kwa hivyo hatuwezi kuahidi kwamba tutawaona.',
    imageAlt: 'Wageni wenye majaketi ya kuokoa maisha chini ya kivuli cha Dolphin I baharini',
    stops: [
      { title: 'Panda boti Shimoni', text: 'Vaa jaketi la kuokoa maisha, kisha tupite kisiwa.' },
      { title: 'Tafuta kwenye mkondo', text: 'Wahudumu wanaangalia maji na kuelekea pomboo wanakopita kwa kawaida.' },
      { title: 'Tazama kwa utulivu', text: 'Injini chini, kamera tayari, bila kuwafukuza.' },
    ],
    bring: ['Mafuta ya kujikinga na jua na kofia', 'Nguo nyepesi ya kujikinga na upepo', 'Kamera'],
  },
  'kisite-snorkelling': {
    name: 'Kuogelea Kisite',
    summary: 'Muda ndani ya maji juu ya matumbawe katika Hifadhi ya Bahari ya Kisite-Mpunguti.',
    description:
      'Muda zaidi kwenye matumbawe, bila haraka. Tunakupeleka Hifadhi ya Bahari ya Kisite-Mpunguti na kukupa muda wa kutosha majini. Tuambie unapoweka nafasi kama kuna mtu ambaye hajawahi kuogelea kwa barakoa au si mwogeleaji hodari.',
    imageAlt: 'Waogeleaji kando ya boti kwenye maji ya kina kifupi, mbele yake ikiwa na michoro ya samawati na nyeupe',
    stops: [
      { title: 'Panda boti Shimoni', text: 'Maelezo mafupi ya usalama kabla ya kuondoka.' },
      { title: 'Vuka hadi hifadhi', text: 'Angalia pomboo njiani.' },
      { title: 'Ogelea kwenye matumbawe', text: 'Ingia kwa ngazi, na urudi botini unapotaka kupumzika.' },
    ],
    bring: ['Nguo za kuogelea na taulo', 'Mafuta ya jua yasiyodhuru matumbawe', 'Barakoa yako mwenyewe, ukipenda'],
  },
  'village-and-seafood': {
    name: 'Kijiji na Chakula cha Baharini',
    summary: 'Vuka hadi Wasini, tembea kijijini na ufurahie chakula cha baharini.',
    description:
      'Siku tulivu kwa wanaopenda chakula na mazungumzo kuliko kuogelea. Tunavuka kutoka Shimoni hadi Kisiwa cha Wasini, tunatembea kijijini na mwongozaji, kisha tunakaa kwa chakula cha baharini.',
    imageAlt: 'Mchoro wa mashua karibu na kisiwa chenye minazi na nyumba',
    stops: [
      { title: 'Vuka kutoka Shimoni', text: 'Safari ya boti hadi kisiwani.' },
      { title: 'Tembea kijijini', text: 'Ona maisha ya kila siku Wasini bila haraka.' },
      { title: 'Chakula cha baharini', text: 'Tuambie kuhusu mzio wa chakula unapoweka nafasi.' },
    ],
    bring: ['Viatu vizuri vya kutembea', 'Nguo zinazofunika mabega na magoti ukiwa kijijini', 'Mafuta ya kujikinga na jua'],
  },
  'shimoni-caves': {
    name: 'Mapango ya Watumwa Shimoni',
    summary: 'Tembelea mapango ya pwani na historia nzito iliyomo.',
    description:
      'Mapango ya Shimoni yanahusishwa na biashara ya utumwa katika pwani hii. Tunatembelea tukiwa na muda wa kusikiliza na kuuliza maswali. Ni mahali pa heshima, na inafaa kuunganishwa na safari ya Wasini.',
    imageAlt: 'Mchoro wa watu wawili wakisimama kwenye mlango wenye mwanga wa pango lenye giza',
    stops: [
      { title: 'Kutana Shimoni', text: 'Mapango yapo kijijini, karibu na ufuo.' },
      { title: 'Tembelea mapango', text: 'Sikia yaliyotokea hapa na kando ya pwani.' },
      { title: 'Muda Shimoni', text: 'Tembea kando ya maji kabla ya kurudi.' },
    ],
    bring: ['Viatu vilivyofungwa visivyoteleza', 'Maji ya kunywa'],
  },
}
