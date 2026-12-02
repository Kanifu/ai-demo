/* AI-kok — verzonnen voorbeelddata. Niets hiervan is echt. */
(function (root) {
  'use strict';

  // prijs = euro per kg (indicatief, verzonnen); eiwit = gram per 100 g
  // bron: 'plant' | 'dier'; soort: 'vlees' | 'vis' | undefined (voor vegetarisch/halal)
  // verpakking = gram per bestelbare eenheid; alleenRest = kan niet besteld worden (bereide restjes)
  const ING = {
    kipfilet:        { naam: 'Kipfilet', prijs: 9.0, eiwit: 23, bron: 'dier', soort: 'vlees', cat: 'Vlees en vis', verpakking: 1000, verpakNaam: 'kg' },
    gehakt:          { naam: 'Rundergehakt', prijs: 9.5, eiwit: 20, bron: 'dier', soort: 'vlees', cat: 'Vlees en vis', verpakking: 500, verpakNaam: 'pak 500 g' },
    zalm:            { naam: 'Zalmfilet', prijs: 22.0, eiwit: 20, bron: 'dier', soort: 'vis', cat: 'Vlees en vis', verpakking: 500, verpakNaam: 'pak 500 g' },
    koolvis:         { naam: 'Koolvisfilet', prijs: 13.0, eiwit: 18, bron: 'dier', soort: 'vis', cat: 'Vlees en vis', verpakking: 400, verpakNaam: 'pak 400 g' },
    ei:              { naam: 'Eieren', prijs: 5.0, eiwit: 12.5, bron: 'dier', cat: 'Zuivel en ei', verpakking: 600, verpakNaam: 'doos 10 st', perStuk: 60, allergeen: 'ei' },
    melk:            { naam: 'Melk', prijs: 1.2, eiwit: 3.4, bron: 'dier', cat: 'Zuivel en ei', verpakking: 1000, verpakNaam: 'liter', vloeibaar: true, allergeen: 'melk' },
    kaas:            { naam: 'Geraspte kaas', prijs: 11.0, eiwit: 25, bron: 'dier', cat: 'Zuivel en ei', verpakking: 500, verpakNaam: 'zak 500 g', allergeen: 'melk' },
    yoghurt:         { naam: 'Yoghurt', prijs: 2.0, eiwit: 4, bron: 'dier', cat: 'Zuivel en ei', verpakking: 1000, verpakNaam: 'liter', vloeibaar: true, allergeen: 'melk' },
    linzen:          { naam: 'Linzen (pot/blik)', prijs: 3.0, eiwit: 9, bron: 'plant', cat: 'Peulvruchten en tofu', verpakking: 400, verpakNaam: 'pot 400 g' },
    kidneybonen:     { naam: 'Kidneybonen (blik)', prijs: 2.8, eiwit: 8, bron: 'plant', cat: 'Peulvruchten en tofu', verpakking: 400, verpakNaam: 'blik 400 g' },
    kikkererwten:    { naam: 'Kikkererwten (blik)', prijs: 2.8, eiwit: 7, bron: 'plant', cat: 'Peulvruchten en tofu', verpakking: 400, verpakNaam: 'blik 400 g' },
    wittebonen:      { naam: 'Witte bonen (pot)', prijs: 2.5, eiwit: 7, bron: 'plant', cat: 'Peulvruchten en tofu', verpakking: 400, verpakNaam: 'pot 400 g' },
    tofu:            { naam: 'Tofu', prijs: 7.0, eiwit: 12, bron: 'plant', cat: 'Peulvruchten en tofu', verpakking: 375, verpakNaam: 'blok 375 g' },
    tempeh:          { naam: 'Tempeh', prijs: 9.0, eiwit: 19, bron: 'plant', cat: 'Peulvruchten en tofu', verpakking: 200, verpakNaam: 'pak 200 g' },
    pasta:           { naam: 'Volkorenpasta', prijs: 2.0, eiwit: 12, bron: 'plant', cat: 'Droogwaren', verpakking: 500, verpakNaam: 'pak 500 g', allergeen: 'gluten' },
    rijst:           { naam: 'Zilvervliesrijst', prijs: 2.2, eiwit: 7, bron: 'plant', cat: 'Droogwaren', verpakking: 1000, verpakNaam: 'pak 1 kg' },
    havermout:       { naam: 'Havermout', prijs: 2.0, eiwit: 13, bron: 'plant', cat: 'Droogwaren', verpakking: 500, verpakNaam: 'pak 500 g', allergeen: 'gluten' },
    tomatenblokjes:  { naam: 'Tomatenblokjes', prijs: 2.0, eiwit: 1, bron: 'plant', cat: 'Droogwaren', verpakking: 400, verpakNaam: 'blik 400 g' },
    kokosmelk:       { naam: 'Kokosmelk', prijs: 4.0, eiwit: 2, bron: 'plant', cat: 'Droogwaren', verpakking: 400, verpakNaam: 'blik 400 ml', vloeibaar: true },
    brood:           { naam: 'Volkorenbrood', prijs: 3.5, eiwit: 9, bron: 'plant', cat: 'Brood', verpakking: 800, verpakNaam: 'brood (22 sneetjes)', allergeen: 'gluten' },
    aardappelen:     { naam: 'Aardappelen', prijs: 1.2, eiwit: 2, bron: 'plant', cat: 'Groente en fruit', verpakking: 2500, verpakNaam: 'zak 2,5 kg' },
    broccoli:        { naam: 'Broccoli', prijs: 3.0, eiwit: 3, bron: 'plant', cat: 'Groente en fruit', verpakking: 500, verpakNaam: 'stuk ±500 g' },
    wortel:          { naam: 'Winterpeen', prijs: 1.2, eiwit: 1, bron: 'plant', cat: 'Groente en fruit', verpakking: 1000, verpakNaam: 'zak 1 kg' },
    ui:              { naam: 'Uien', prijs: 1.2, eiwit: 1, bron: 'plant', cat: 'Groente en fruit', verpakking: 1000, verpakNaam: 'net 1 kg' },
    paprika:         { naam: 'Paprika', prijs: 4.0, eiwit: 1, bron: 'plant', cat: 'Groente en fruit', verpakking: 500, verpakNaam: 'zak 3 st' },
    courgette:       { naam: 'Courgette', prijs: 2.5, eiwit: 1.5, bron: 'plant', cat: 'Groente en fruit', verpakking: 500, verpakNaam: '2 st' },
    spinazie:        { naam: 'Spinazie', prijs: 5.0, eiwit: 3, bron: 'plant', cat: 'Groente en fruit', verpakking: 400, verpakNaam: 'zak 400 g' },
    prei:            { naam: 'Prei', prijs: 2.5, eiwit: 1.5, bron: 'plant', cat: 'Groente en fruit', verpakking: 500, verpakNaam: '2 stengels' },
    champignons:     { naam: 'Champignons', prijs: 5.0, eiwit: 3, bron: 'plant', cat: 'Groente en fruit', verpakking: 250, verpakNaam: 'bakje 250 g' },
    pompoen:         { naam: 'Pompoen', prijs: 2.5, eiwit: 1, bron: 'plant', cat: 'Groente en fruit', verpakking: 1000, verpakNaam: 'stuk ±1 kg' },
    sperziebonen:    { naam: 'Sperziebonen', prijs: 4.0, eiwit: 2, bron: 'plant', cat: 'Groente en fruit', verpakking: 500, verpakNaam: 'zak 500 g' },
    appel:           { naam: 'Appels', prijs: 2.5, eiwit: 0.3, bron: 'plant', cat: 'Groente en fruit', verpakking: 1000, verpakNaam: 'zak 1 kg' },
    banaan:          { naam: 'Bananen', prijs: 1.8, eiwit: 1, bron: 'plant', cat: 'Groente en fruit', verpakking: 1000, verpakNaam: 'tros ±1 kg' },
    rijst_gekookt:   { naam: 'Gekookte rijst (restje)', prijs: 1.0, eiwit: 2.7, bron: 'plant', cat: 'Restjes', alleenRest: true, aanvullen: ['rijst', 0.4] },
    aardappel_gekookt: { naam: 'Gekookte aardappelen (restje)', prijs: 1.0, eiwit: 2, bron: 'plant', cat: 'Restjes', alleenRest: true, aanvullen: ['aardappelen', 1] },
    groente_rest:    { naam: 'Bereide groente (restje)', prijs: 2.0, eiwit: 1.5, bron: 'plant', cat: 'Restjes', alleenRest: true, aanvullen: ['wortel', 1] }
  };

  // Hoeveelheden in gram per portie. type: 'diner' | 'restje' (kan ook als diner) | 'lunch'
  // vega = vervanger voor vlees/vis bij vegetarische bewoners; pureerbaar = geschikt te maken voor gemalen/gepureerd
  const RECEPTEN = [
    { id: 'linzencurry', naam: 'Linzencurry met rijst en spinazie', type: 'diner', tijd: 35, pureerbaar: true,
      ing: { linzen: 150, rijst: 75, wortel: 80, ui: 40, spinazie: 60, kokosmelk: 60 },
      bereiding: 'Fruit ui, voeg wortel en linzen toe, blus met kokosmelk. Spinazie op het laatst erdoor. Rijst apart koken.' },
    { id: 'chilisin', naam: 'Chili sin carne met rijst', type: 'diner', tijd: 35, pureerbaar: false,
      ing: { kidneybonen: 150, rijst: 75, paprika: 80, ui: 40, tomatenblokjes: 120 },
      bereiding: 'Ui en paprika aanbakken, tomaat en bonen erbij, 20 minuten zacht laten pruttelen. Mild kruiden.' },
    { id: 'pastalinzen', naam: 'Pasta met tomaten-linzensaus en courgette', type: 'diner', tijd: 30, pureerbaar: false,
      ing: { pasta: 90, linzen: 100, tomatenblokjes: 120, courgette: 100, ui: 30 },
      bereiding: 'Courgette en ui bakken, tomaat en linzen toevoegen en inkoken. Door de pasta scheppen.' },
    { id: 'tofuroerbak', naam: 'Roerbak met tofu, broccoli en rijst', type: 'diner', tijd: 30, pureerbaar: false,
      ing: { tofu: 125, rijst: 75, broccoli: 150, paprika: 60, ui: 30 },
      bereiding: 'Tofu in blokjes krokant bakken, groente kort meeroerbakken. Serveren met rijst.' },
    { id: 'stamppotbonen', naam: 'Preistamppot met witte bonen', type: 'diner', tijd: 30, pureerbaar: true,
      ing: { aardappelen: 250, wittebonen: 120, prei: 120, wortel: 80 },
      bereiding: 'Aardappelen en wortel koken, prei kort meekoken. Stampen met de bonen en een scheut kookvocht.' },
    { id: 'pompoensoep', naam: 'Pompoensoep met kikkererwten en brood', type: 'diner', tijd: 40, pureerbaar: true,
      ing: { pompoen: 250, kikkererwten: 100, ui: 40, brood: 70 },
      bereiding: 'Pompoen en ui garen in bouillon, pureren. Kikkererwten meewarmen. Brood erbij.' },
    { id: 'tempehaardappel', naam: 'Tempeh met gebakken aardappel en sperziebonen', type: 'diner', tijd: 35, pureerbaar: false,
      ing: { tempeh: 100, aardappelen: 220, sperziebonen: 150 },
      bereiding: 'Tempeh marineren en bakken, aardappels in partjes uit de oven, sperziebonen beetgaar koken.' },
    { id: 'kikkerstoof', naam: 'Kikkererwtenstoof met spinazie en aardappel', type: 'diner', tijd: 35, pureerbaar: true,
      ing: { kikkererwten: 150, aardappelen: 180, spinazie: 100, tomatenblokjes: 100, ui: 30 },
      bereiding: 'Ui en aardappelblokjes aanbakken, tomaat en kikkererwten erbij, stoven. Spinazie op het laatst.' },
    { id: 'kipkerrie', naam: 'Kip-kerrie met rijst en paprika', type: 'diner', tijd: 30, pureerbaar: false, vega: 'tofu',
      ing: { kipfilet: 110, rijst: 75, paprika: 80, ui: 30, kokosmelk: 50 },
      bereiding: 'Kip in blokjes bakken, ui en paprika erbij, afblussen met kokosmelk en kerrie.' },
    { id: 'hutspot', naam: 'Hutspot met gehaktbal', type: 'diner', tijd: 45, pureerbaar: true, vega: 'wittebonen',
      ing: { aardappelen: 220, wortel: 150, ui: 60, gehakt: 100 },
      bereiding: 'Aardappel, wortel en ui samen koken en stampen. Gehaktballen rondom bruin bakken en gaar stoven.' },
    { id: 'ovenvis', naam: 'Ovenvis met spinazie en aardappelpuree', type: 'diner', tijd: 35, pureerbaar: true, vega: 'kikkererwten',
      ing: { koolvis: 120, aardappelen: 220, spinazie: 120, melk: 50 },
      bereiding: 'Vis op een bedje van spinazie 15 minuten in de oven. Puree van aardappel en warme melk.' },
    { id: 'zalmbroccoli', naam: 'Zalm uit de oven met broccoli en rijst', type: 'diner', tijd: 30, pureerbaar: false, vega: 'tofu',
      ing: { zalm: 110, broccoli: 150, rijst: 75 },
      bereiding: 'Zalm 12–15 minuten in de oven, broccoli beetgaar koken, rijst erbij.' },
    { id: 'bolognese', naam: 'Pasta bolognese', type: 'diner', tijd: 35, pureerbaar: false, vega: 'linzen',
      ing: { pasta: 90, gehakt: 90, tomatenblokjes: 120, wortel: 60, ui: 30, kaas: 15 },
      bereiding: 'Gehakt rul bakken, ui en geraspte wortel erbij, tomaat toevoegen en laten inkoken. Kaas apart serveren.' },
    { id: 'boerenomelet', naam: 'Boerenomelet met aardappel en prei', type: 'diner', tijd: 25, pureerbaar: false,
      ing: { ei: 120, aardappelen: 150, paprika: 60, prei: 60, kaas: 20 },
      bereiding: 'Aardappelblokjes en groente bakken, losgeklopte eieren erover, zacht laten stollen.' },
    { id: 'chilihalf', naam: 'Halfom-chili (half gehakt, half bonen)', type: 'diner', tijd: 35, pureerbaar: false, vega: 'kidneybonen',
      ing: { gehakt: 50, kidneybonen: 90, rijst: 75, paprika: 60, tomatenblokjes: 100, ui: 30 },
      bereiding: 'Gehakt rul bakken, groente en bonen erbij, laten pruttelen. Met rijst.' },
    { id: 'macaronikip', naam: 'Macaroni met kip, champignons en prei', type: 'diner', tijd: 30, pureerbaar: false, vega: 'kikkererwten',
      ing: { pasta: 90, kipfilet: 60, champignons: 60, prei: 80, kaas: 15 },
      bereiding: 'Kip en groente bakken, door de macaroni scheppen, kaas erover en kort in de oven.' },

    // Restjes-recepten (ook als diner te plannen als het restje er is)
    { id: 'nasirest', naam: 'Nasi van restje rijst met ei en groente', type: 'restje', tijd: 20, pureerbaar: false,
      ing: { rijst_gekookt: 200, ei: 60, groente_rest: 80, prei: 50 },
      bereiding: 'Koude rijst bakken met prei en de restgroente. Ei apart bakken of erdoor roeren.' },
    { id: 'boerenbakje', naam: 'Gebakken aardappeltjes met groente en ei', type: 'restje', tijd: 20, pureerbaar: false,
      ing: { aardappel_gekookt: 200, groente_rest: 100, ei: 60 },
      bereiding: 'Gekookte aardappels in schijfjes bakken, restgroente erdoor, gebakken ei erop.' },
    { id: 'restjessoep', naam: 'Restjessoep met witte bonen', type: 'restje', tijd: 25, pureerbaar: true,
      ing: { groente_rest: 200, wittebonen: 60, ui: 30, brood: 40 },
      bereiding: 'Restgroente en ui in bouillon koken, bonen erbij, (deels) pureren. Brood erbij.' },

    // Lunch / broodmaaltijd-ideeën
    { id: 'wentelteefjes', naam: 'Wentelteefjes met appel', type: 'lunch', tijd: 15, pureerbaar: false,
      ing: { brood: 90, ei: 60, melk: 80, appel: 50 },
      bereiding: 'Oud brood in ei-melk dopen en goudbruin bakken. Met appelpartjes en kaneel.' },
    { id: 'broodpudding', naam: 'Broodpudding met appel', type: 'lunch', tijd: 45, pureerbaar: true,
      ing: { brood: 80, melk: 120, ei: 30, appel: 80 },
      bereiding: 'Brood in stukjes met appel in een ovenschaal, ei-melkmengsel erover, 30 minuten in de oven.' },
    { id: 'bananenontbijt', naam: 'Havermoutbowl met rijpe banaan en yoghurt', type: 'lunch', tijd: 10, pureerbaar: true,
      ing: { banaan: 100, yoghurt: 150, havermout: 30 },
      bereiding: 'Rijpe banaan prakken, door yoghurt en havermout roeren. Ook lekker als smoothie.' },
    { id: 'tostiplus', naam: 'Tosti met kaas en restje groente', type: 'lunch', tijd: 10, pureerbaar: false,
      ing: { brood: 70, kaas: 30, groente_rest: 50 },
      bereiding: 'Brood beleggen met kaas en dun gesneden restgroente, in het tostiapparaat.' }
  ];

  const LOCATIES = [
    { id: 'linde', naam: 'De Linde', bewoners: 8, weekendWeg: 2,
      dieet: { halal: 1, gemalen: 1, lactosevrij: 1 } },
    { id: 'baken', naam: 'Het Baken', bewoners: 12, weekendWeg: 3,
      dieet: { vegetarisch: 2, glutenvrij: 1 } },
    { id: 'zonnehof', naam: 'Zonnehof', bewoners: 6, weekendWeg: 1,
      dieet: { vegetarisch: 1, halal: 1 } }
  ];

  // Voorraad als [ingrediënt, gram, dagen tot THT]
  const VOORRAAD = {
    linde: [
      ['spinazie', 300, 1], ['kipfilet', 600, 2], ['rijst_gekookt', 800, 1], ['brood', 1200, 1],
      ['paprika', 400, 3], ['courgette', 500, 2], ['melk', 2000, 5], ['kaas', 400, 14],
      ['aardappelen', 3000, 20], ['ui', 1500, 30], ['linzen', 800, 200], ['kidneybonen', 400, 300],
      ['pasta', 1000, 300], ['rijst', 2000, 300], ['tomatenblokjes', 1200, 400], ['ei', 600, 10],
      ['banaan', 700, 2], ['groente_rest', 500, 1], ['yoghurt', 500, 3]
    ],
    baken: [
      ['broccoli', 600, 2], ['gehakt', 500, 1], ['aardappel_gekookt', 1000, 1], ['brood', 1600, 1],
      ['appel', 1000, 4], ['tofu', 375, 5], ['wortel', 1500, 12], ['ui', 1000, 30],
      ['aardappelen', 5000, 20], ['pasta', 1500, 300], ['rijst', 1000, 300], ['tomatenblokjes', 800, 400],
      ['melk', 1000, 3], ['ei', 600, 8], ['prei', 500, 3], ['kikkererwten', 800, 300]
    ],
    zonnehof: [
      ['zalm', 400, 1], ['pompoen', 1500, 6], ['prei', 500, 2], ['champignons', 250, 1],
      ['brood', 800, 2], ['groente_rest', 400, 1], ['yoghurt', 1000, 2], ['banaan', 500, 1],
      ['aardappelen', 2500, 15], ['ui', 1000, 30], ['rijst', 1000, 300], ['wittebonen', 800, 300],
      ['ei', 600, 9], ['kaas', 300, 10]
    ]
  };

  // Weggooilog: [weken geleden, omschrijving, kg, euro, reden]
  const WEGGOOI = {
    linde: [
      [5, 'Brood', 2.4, 10.5, 'over datum'], [5, 'Magnetronmaaltijden', 3.0, 19.5, 'te veel besteld'], [5, 'Bordresten', 2.2, 4.4, 'bordrest'],
      [4, 'Brood', 2.0, 8.8, 'over datum'], [4, 'Magnetronmaaltijden', 2.5, 16.3, 'te veel besteld'], [4, 'Groente', 1.6, 4.8, 'over datum'],
      [3, 'Brood', 2.2, 9.6, 'over datum'], [3, 'Bordresten', 2.0, 4.0, 'bordrest'], [3, 'Zuivel', 1.5, 3.0, 'over datum'],
      [2, 'Brood', 1.4, 6.1, 'over datum'], [2, 'Te veel gekookt', 1.8, 5.4, 'te veel bereid'],
      [1, 'Brood', 1.0, 4.4, 'over datum'], [1, 'Bordresten', 1.2, 2.4, 'bordrest'], [1, 'Groente', 0.6, 1.8, 'over datum'],
      [0, 'Brood', 0.6, 2.6, 'over datum']
    ],
    baken: [
      [5, 'Brood', 3.6, 15.8, 'over datum'], [5, 'Magnetronmaaltijden', 4.5, 29.3, 'te veel besteld'],
      [4, 'Brood', 3.2, 14.0, 'over datum'], [4, 'Vlees', 1.2, 11.4, 'over datum'], [4, 'Bordresten', 2.5, 5.0, 'bordrest'],
      [3, 'Brood', 3.0, 13.1, 'over datum'], [3, 'Te veel gekookt', 2.6, 7.8, 'te veel bereid'],
      [2, 'Brood', 2.1, 9.2, 'over datum'], [2, 'Groente', 1.4, 4.2, 'over datum'],
      [1, 'Brood', 1.6, 7.0, 'over datum'], [1, 'Bordresten', 1.5, 3.0, 'bordrest'],
      [0, 'Zuivel', 0.8, 1.6, 'over datum']
    ],
    zonnehof: [
      [5, 'Magnetronmaaltijden', 2.0, 13.0, 'te veel besteld'], [5, 'Brood', 1.4, 6.1, 'over datum'],
      [4, 'Brood', 1.2, 5.3, 'over datum'], [4, 'Fruit', 1.0, 2.2, 'over datum'],
      [3, 'Bordresten', 1.1, 2.2, 'bordrest'], [3, 'Brood', 1.0, 4.4, 'over datum'],
      [2, 'Groente', 0.8, 2.4, 'over datum'], [1, 'Brood', 0.6, 2.6, 'over datum'],
      [0, 'Fruit', 0.4, 0.9, 'over datum']
    ]
  };

  const AANNAMES = {
    prijsMagnetron: 5.25,   // euro per magnetronmaaltijd (verzonnen)
    doelPlant: 0.60,        // 60% plantaardig eiwit
    sneetjesPerDag: 4,      // ontbijt + lunch
    sneetjesPerBrood: 22,
    startWeekKok: 2         // aantal weken geleden dat de 'AI-kok'-werkwijze startte (voor de trendlijn)
  };

  const api = { ING, RECEPTEN, LOCATIES, VOORRAAD, WEGGOOI, AANNAMES };
  root.KokData = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
