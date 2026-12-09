// Startdaten für eine neue Kampagne – Spielwerte aus dem ABOREA-Spielerheft (v8).
// Alles hier ist nur der Ausgangspunkt: Der Spielleiter kann jeden Wert in der App unter
// "Spielleiter → Regeln" anpassen (Hausregeln, neue Berufe, Talente usw.).

export const SKILLS = [
  ['athletik', 'Athletik', 'ST/GE/KO'],
  ['einfluss', 'Einflussnahme', 'CH'],
  ['gezielt', 'Gezielte Sprüche', 'IN/CH'],
  ['kunst', 'Kunst', 'GE/CH'],
  ['list', 'List', 'GE/IN'],
  ['magie', 'Magie entwickeln', ''],
  ['natur', 'Natur', 'IN'],
  ['reiten', 'Reiten', 'GE'],
  ['schwimmen', 'Schwimmen', 'ST/KO'],
  ['spruch', 'Spruchlisten', 'IN/CH'],
  ['waffen', 'Waffen', ''],
  ['wahrnehmung', 'Wahrnehmung', 'IN'],
  ['wissen', 'Wissen', 'IN'],
];
// Fertigkeiten, die mehrfach mit Spezialisierung vorkommen (z. B. "Waffen (Bogen)")
export const MULTI = { waffen: 'Waffengruppe', spruch: 'Spruchliste', wissen: 'Wissensgebiet' };

const COSTS = {
  //            Ath Ein Gez Kun Lis Mag   Nat Rei Sch Spr   Waf   Wah Wis
  Barde:      ['2', '1', '3', '1', '2', '3/4', '2', '2', '2', '3/4', '3/5', '1', '1'],
  Dieb:       ['1', '1', '4', '1', '2', '3/6', '2', '2', '2', '3/6', '2/4', '1', '2'],
  Krieger:    ['1', '2', '4', '1', '2', '4/8', '2', '1', '2', '4/8', '1/3', '1', '2'],
  Priester:   ['2', '1', '3', '1', '4', '2/3', '3', '2', '2', '2/4', '2/4', '2', '1'],
  Schamane:   ['2', '1', '3', '1', '3', '3/4', '1', '2', '2', '3/4', '3/6', '1', '1'],
  Waldläufer: ['2', '2', '4', '1', '3', '3/6', '1', '1', '1', '3/6', '2/3', '1', '2'],
  Zauberer:   ['3', '2', '2', '1', '4', '1/2', '3', '3', '3', '1/3', '4/8', '2', '1'],
};
const PROFS = [
  // name, TP-Basis, MP-Attribut, Spruchlisten, Besonderheiten Stufe 1, Rüstungsbonus, kein Ungeübt-Malus
  ['Barde', 6, 'CH', 'Bardenmagie, Schwarze Magie', 'Informationen +1, Zeichen (Geheimschrift), Gemeinsames Spiel (MP-Pool)', 0, false],
  ['Dieb', 6, 'IN', 'Schwarze Magie', 'Schlösser +1, Fallen +1, Geheimtüren +1, Heimlichkeit +1, Überraschte mit doppeltem Schaden, Ausweichen, Gift +1, mag. Gegenstände', 0, false],
  ['Krieger', 10, 'IN', 'Weiße, Schwarze und Wilde Magie', 'Mag. Waffen/Rüstungen, alle Waffen mind. +0, bei 0 TP nicht bewusstlos, Drohen/Führen +1', 0, true],
  ['Priester', 8, 'CH', 'Zeichen & Wunder', 'Heiliges Symbol (+1 Rüstung), Schriftrollen, Heilen +1, Göttliche Waffen +0', 1, false],
  ['Schamane', 6, 'CH', 'Schamanenmagie, Wilde Magie', 'Fokus (Speicher für Zauber), Blutmagie (TP in MP wandeln)', 0, false],
  ['Waldläufer', 8, 'IN', 'Wilde Magie', 'Bogen/Armbrust mind. +0, Naturverbundenheit +1', 0, false],
  ['Zauberer', 4, 'IN', 'alle außer Leitmagie (Zeichen, Wunder, Schamanen- und Bardenmagie)', 'Magie wahrnehmen, Grundzauber, Zauberbuch, Schriftrollen, Zauberstab', 0, false],
];
const RACES = [
  // name, ST GE KO IN CH, Berufe, TP Stufe 1, Rüstungsbonus, Besonderes
  ['Mensch', [0, 0, 0, 0, 0], 'Alle', 0, 0, 'Einmalig 2 Ausbildungspunkte mehr auf Stufe 1'],
  ['Elf', [-1, 1, -1, 0, 1], 'Keine Krieger', 0, 0, 'Verbesserte Sicht (+1 auf Manöver), immun gegen natürliche Krankheiten'],
  ['Zwerg', [0, -1, 2, 0, -1], 'Keine Zauberer', 2, 1, 'Wärmesicht, Bonus Geheimtüren & Fallen'],
  ['Halbling', [-2, 1, 0, 0, 1], 'Alle', 0, 1, 'Zauberresistenz'],
  ['Gnom', [0, 1, -2, 1, 0], 'Alle', 0, 1, 'Mechanik (+1 auf Manöver), Bonus Geheimtüren & Fallen'],
];
const WEAPONS = [
  // name, Gruppen, Mind. ST, Schaden, Attribut, kg, Ini, Preis
  ['Armbrust', 'Armbrust', '', 3, 'GE', 5, 2, '5 GF'],
  ['Bastardschwert', 'Lange Klingenwaffe', '6/5', 0, 'ST/GE', 3, 0, '2 GF'],
  ['Dolch', 'Kurze Klingenwaffe, Wurfwaffe, Stichwaffe', '', -2, 'ST/GE', 0.5, 2, '6 TT'],
  ['Einhand-Axt', 'Axt, Wurfwaffe', '', 0, 'ST/GE', 3, 0, '4 TT'],
  ['Flegel', 'Wuchtwaffe', '', 1, 'ST', 4.5, 0, '38 TT'],
  ['Florett', 'Stichwaffe', '', 0, 'GE', 2.5, 2, '48 TT'],
  ['Hellebarde', 'Stangenwaffe', '', 1, 'ST', 5, -1, '28 TT'],
  ['Kompositbogen', 'Bogen', 7, 1, 'ST/GE', 1.5, -1, '34 TT'],
  ['Kriegshammer', 'Wuchtwaffe', '', 1, 'ST', 3.5, 0, '3 GF'],
  ['Kurzbogen', 'Bogen', '', -1, 'GE', 1.5, 1, '12 TT'],
  ['Kurzschwert', 'Kurze Klingenwaffe', '', -1, 'ST/GE', 2, 1, '14 TT'],
  ['Langbogen', 'Bogen', 6, 0, 'ST/GE', 2, 0, '2 GF'],
  ['Langschwert', 'Lange Klingenwaffe', 5, 1, 'ST', 4, 0, '26 TT'],
  ['Morgenstern', 'Wuchtwaffe', '', 1, 'ST', 4, 0, '24 TT'],
  ['Rapier', 'Stichwaffe', '', 0, 'ST/GE', 1.5, 1, '44 TT'],
  ['Schleuder', 'Schleuder', '', -1, 'GE', 0, 1, '2 MU'],
  ['Speer', 'Stangenwaffe, Wurfwaffe', '', 0, 'ST/GE', 4, 0, '46 KL'],
  ['Stab', 'Stangenwaffe', '', -1, 'ST/GE', 3, 1, '1 KL'],
  ['Waffenlos', 'Waffenlos', '', -2, 'ST/GE', 0, 1, '–'],
  ['Zweihand-Axt', 'Axt', 6, 2, 'ST', 6, -1, '4 GF'],
  ['Zweihänder', 'Lange Klingenwaffe', 6, 2, 'ST', 4, 0, '4 GF'],
];
const ARMORS = [
  // name, Mind. ST, Rüstung, Manöver, Preis, Schild
  ['Lederrüstung', 3, 6, 0, '9 TT', false],
  ['Kettenhemd', 4, 7, -1, '13 GF', false],
  ['Halbe Platte', 5, 8, -2, '20 GF', false],
  ['Plattenpanzer', 6, 9, -3, '40 GF', false],
  ['Ritterrüstung', 7, 10, -4, '80 GF', false],
  ['Schild', 3, 1, 0, '11 TT', true],
  ['Turmschild', 4, 2, -1, '18 TT', true],
];

let n = 0;
const id = (p) => p + (++n).toString(36) + Math.random().toString(36).slice(2, 6);

export function defaultRules() {
  const r = {
    bonus: '1=-3; 2=-2; 3=-1; 4=-1; 5=0; 6=1; 7=1; 8=2; 9=2; 10=3; 11=3; 12=4; 13=4; 14=5',
    ms: 'Routine=5; sehr einfach=7; einfach=8; schwer=10; sehr schwer=12; äußerst schwer=14; blanker Leichtsinn=16; absurd=18',
    levels: '0; 1000; 4000; 8000; 13000; 19000; 26000; 34000; 43000; 53000; 64000; 76000; 89000; 103000; 118000; 134000; 151000; 169000; 188000; 208000; 250000; 300000',
    groups: 'Armbrust, Axt, Belagerungs- und Kriegswaffe, Blasrohr, Bogen, Kurze Klingenwaffe, Lange Klingenwaffe, Schleuder, Stangenwaffe, Stichwaffe, Waffenlos, Wuchtwaffe, Wurfwaffe',
    spells: 'Weiße Magie, Schwarze Magie, Wilde Magie, Bardenmagie, Schamanenmagie, Zeichen, Wunder',
    knowledge: 'Alchemie, Heilkunst, Magie, Militär & Taktik, Kultur (…), Religion (…), Sprache (…), Handwerk (…), Wissenschaft (…), Kunst (…)',
    baseArmor: 5,
    unskilled: -2,
    openDie: true,
    attrs: {}, skills: {}, profs: {}, races: {}, weapons: {}, armors: {}, perks: {}, crafts: {},
  };
  ['Stärke:ST', 'Geschicklichkeit:GE', 'Konstitution:KO', 'Intelligenz:IN', 'Charisma:CH'].forEach((s, i) => {
    const [name, short] = s.split(':');
    r.attrs[short] = { name, short, o: i };
  });
  SKILLS.forEach(([sid, name, attr], i) => { r.skills[sid] = { name, attr, multi: !!MULTI[sid], o: i }; });
  PROFS.forEach(([name, tp, mp, spells, note, rb, noMalus], i) => {
    const costs = {};
    SKILLS.forEach(([sid], j) => { costs[sid] = COSTS[name][j]; });
    r.profs[id('p')] = { name, tp, mp, spells, note, rb, noMalus, costs, o: i };
  });
  RACES.forEach(([name, m, profs, tp, rb, note], i) => {
    r.races[id('r')] = { name, mods: { ST: m[0], GE: m[1], KO: m[2], IN: m[3], CH: m[4] }, profs, tp, rb, note, o: i };
  });
  WEAPONS.forEach(([name, group, minSt, dmg, attr, kg, ini, price], i) => {
    r.weapons[id('w')] = { name, group, minSt, dmg, attr, kg, ini, price, o: i };
  });
  ARMORS.forEach(([name, minSt, rs, man, price, shield], i) => {
    r.armors[id('a')] = { name, minSt, rs, man, price, shield, o: i };
  });
  [
    ['Alchemist', 'Zutaten, Gifte, Gegengifte, Salben, Tees, Aufbewahrung'],
    ['Lederer', 'Häute & Leder, Werkzeug, Fertige Stücke'],
    ['Schmied', 'Erze & Metalle, Brennstoff, Werkzeug, Fertige Stücke'],
    ['Koch', 'Zutaten, Gewürze, Vorräte, Gerichte'],
    ['Schneider', 'Stoffe, Garn & Zubehör, Fertige Stücke'],
    ['Schreiner', 'Holz, Werkzeug, Fertige Stücke'],
  ].forEach(([name, cats], i) => { r.crafts[id('c')] = { name, cats, o: i }; });
  r.perks[id('t')] = {
    name: 'Beispiel: Zweiter Atem', prof: '', lvl: 3, ok: false, o: 0,
    desc: 'Einmal pro Kampf als Aktion 1W10 TP zurückgewinnen. (Beispiel-Talent – anpassen oder löschen)',
  };
  return r;
}
