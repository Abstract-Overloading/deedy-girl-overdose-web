// A repeatable route using only regular player actions.
export function campaignDay(day: number) {
  switch (day) {
    case 2: return ['EntameGame', 'InternetPoketterF0Y12', 'Imbouron_1']
    case 3: return ['EntameGame', 'InternetPoketterF0Y45', 'Imbouron_2']
    case 4: return ['EntameGame', 'InternetYoutube', 'Gamejikkyou_1']
    case 5: return ['OdekakeAkihabara', 'Gamejikkyou_2']
    default: return ['InternetYoutube', 'InternetYoutube', 'InternetYoutube']
  }
}

