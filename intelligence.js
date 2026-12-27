"use strict";

/* Views of the forecast module. They read report.intelligence, which holds public data only on the public page. */

const LEVELS = {niedrig: ["○", "good"], mittel: ["◔", "plain"], erhöht: ["◑", "warning"], hoch: ["◕", "serious"], extrem: ["●", "critical"]};
const FACTORS = {extreme_rain: "Extremregen", water_stress: "Wasserstress", heat: "Hitze", disease: "Krankheitsdruck"};
const slot = view => $(view).querySelector(".slot");
const signed = (value, digits = 1, unit = " %") => value == null ? "–" : de(value, digits, true) + unit;
const portion = country => country.share == null ? "–" : de(100 * country.share) + " %";

function chip(text, kind = "plain", icon = "") {
  return block("span", "chip " + kind, icon ? block("i", "", icon) : null, text);
}
const level = name => name ? chip(name, LEVELS[name]?.[1], LEVELS[name]?.[0]) : chip("ohne Wert");

/* A titled card. kind names what the reader sees: Beobachtung, Prognose, Modell, Historie. */
function panel(view, title, {kind, note} = {}) {
  const tools = block("div", "tools", kind ? chip(kind, "kind") : null), body = block("div");
  const box = block("section", "panel", block("div", "section-head", block("h2", "", title), tools), body, note ? block("small", "note", note) : null);
  slot(view).append(box);
  return {box, body, tools};
}

function pair(view, ...parts) {
  const row = block("div", "columns");
  slot(view).append(row);
  parts.forEach(part => row.append(part.box));
}

function tile(host, label, value, {sub, hero, extra, link} = {}) {
  const box = block(link ? "a" : "section", "tile" + (hero ? " hero" : ""), block("h2", "", label), block("strong", "", value), extra, sub ? block("small", "", sub) : null);
  if (link) box.href = link;
  host.append(box);
}

/* Discord text: bold marks become elements, everything else stays plain text. */
const rich = text => text.split("\n").map(line => block("p", "", ...line.split("**").map((part, i) => i % 2 ? block("b", "", part) : part)));

const list = (items, name = "") => block("ul", name, ...items.map(item => block("li", "", ...[item].flat())));

function seasonOf(source) {
  const last = source.horizons.find(h => h.name.startsWith("Saison"));
  return last && {name: last.name, from: Number(last.target.slice(0, 4)) - 1 + "-10-01", to: last.target, q: last.quantiles};
}

function drawFan(host, b, scope, years, height) {
  const source = b[scope], monthly = scope === "world";
  fanChart(host, {history: since(monthly ? source.series : b.market.series, years), base: [source.as_of, source.base], unit: source.unit, height,
    steps: source.horizons.filter(h => !h.name.startsWith("Saison")).map(h => ({name: h.name, day: h.target, q: h.quantiles})), season: seasonOf(source),
    grain: monthly ? "month" : "day", name: source.name + " mit Prognoseintervallen"});
}

/* Price and forecast. Without London prices the world market takes their place, without both the tiles are left out. */
function priceTiles(tiles, b, source) {
  const local = Boolean(b.london), prices = local ? [] : b.world.series.map(p => p[1]), moves = local ? b.market.change :
    {"1 Monat": 100 * (prices.at(-1) / prices.at(-2) - 1), "3 Monate": 100 * (prices.at(-1) / prices.at(-4) - 1), "1 Jahr": 100 * (prices.at(-1) / prices.at(-13) - 1)};
  tile(tiles, local ? "London Cocoa · Mittel der drei nächsten Kontrakte" : "Weltmarktpreis Kakao · Monatsmittel", de(source.base) + " GBP/t", {hero: true,
    extra: block("div", "moves", ...Object.entries(moves).map(([k, v]) => block("span", "", k + " ", block("b", "", signed(v))))),
    sub: when(source.as_of, local ? "day" : "month") + " · " + (local ? "ICCO" : "Weltbank") + (source.stale ? " · veraltet" : "")});
  const middle = source.horizons.find(h => h.name.startsWith(local ? "90" : "3 ")) ?? source.horizons.at(-1);
  tile(tiles, "Prognose · " + middle.name, de(middle.quantiles["10"]) + " bis " + de(middle.quantiles["90"]), {sub: "80-%-Intervall in GBP/t. Median " + de(middle.median) + ", keine Richtungsaussage.", link: "#prognose"});
}

function overviewView(b, report) {
  const local = Boolean(b.london), source = b.london ?? b.world, index = b.csri, tiles = block("div", local ? "tiles" : "tiles compact");
  slot("ueberblick").append(tiles);
  if (source) priceTiles(tiles, b, source);
  tile(tiles, "Versorgungsrisiko · CSRI", de(index.total.value, 1), {extra: level(index.total.level), link: "#risiko",
    sub: (index.partial ? "Ohne Lagerkomponente. " : "") + (index.total.change_week == null ? "Kein vergleichbarer Vorwochenwert." : signed(index.total.change_week, 1, "") + " zur Vorwoche.")});
  const near = b.monitor[0];
  tile(tiles, "Frühwarnungen", b.warnings.length ? b.warnings.length + " offen" : "Keine offen", {link: "#risiko",
    sub: b.warnings.length ? b.warnings.map(w => w.title).slice(0, 2).join(", ") : near ? "Am nächsten an der Schwelle: " + near.name + ", " + near.region + "." : ""});
  const sources = Object.values(b.quality.sources), good = sources.filter(s => s.status === "aktuell").length;
  tile(tiles, "Datenqualität", de(b.quality.score) + " von 100", {sub: good + " von " + sources.length + " Quellen aktuell. Lauf " + when(report.date) + ".", link: "#daten"});
  const own = report.contracts["4RUP"];
  if (own) tile(tiles, "4RUP · Xetra", own.last_settlement == null ? "–" : de(own.last_settlement, 2) + " €", {sub: (own.as_of ? when(own.as_of) + ". " : "") + (own.strategy?.action ?? (own.strategy?.invested ? "Modellportfolio investiert." : "Kein neues Signal.")), link: "#etc"});

  if (source) {
    const fan = panel("ueberblick", "Preis und Prognoseintervalle", {kind: "Beobachtung und Prognose", note: "Die gestrichelte Linie ist der Median. Er entspricht dem letzten Preis, weil im Rücktest kein Modell die Richtung besser vorhersagte."});
    drawFan(fan.body, b, local ? "london" : "world", local ? 1 : 5);
  }
  if (b.notices.length) {
    const hints = panel("ueberblick", "Hinweise zur heutigen Prognose");
    hints.body.append(list(b.notices.map(n => n.text)));
  }
  const risk = panel("ueberblick", "Risikokomponenten", {kind: "Beobachtung"}), force = panel("ueberblick", "Was für höhere, was für tiefere Preise spricht", {kind: "Beobachtung", note: "Eine Ordnung der Lage, keine Prognose."});
  components(risk.body, index);
  for (const [side, title] of [["bullisch", "Bullisch"], ["bärisch", "Bärisch"]]) {
    const rows = b.forces.filter(f => f.side === side);
    force.body.append(block("h3", "", title), rows.length ? list(rows.map(f => [f.text, block("small", "", " · " + f.source + ", " + when(f.date))])) : block("p", "", "Derzeit kein Faktor in dieser Liste."));
  }
  pair("ueberblick", risk, force);
  if (b.research) sections(panel("ueberblick", "Einordnung", {kind: b.research.mode}).body, b.research);
}

function components(host, index) {
  barList(host, Object.values(index.components).map(c => ({name: c.name, value: c.value, before: c.change_week == null ? null : c.value - c.change_week,
    detail: c.method + ". Gewicht " + de(100 * c.weight) + " %, Datenqualität " + de(c.quality) + ".", note: c.value != null ? "Stufe " + c.level + (c.change_week == null ? "" : ", " + signed(c.change_week, 1, "") + " zur Vorwoche") : "noch keine Daten"})));
}

function forecastView(b) {
  const filters = block("div", "filters"), scopes = [["london", "London, Tagespreise"], ["world", "Weltmarkt, Monatsmittel"]].filter(([key]) => b[key]);
  if (!scopes.length) return panel("prognose", "Derzeit keine Prognose").body.append(block("p", "", "Es fehlen Preise. Die Hinweise im Überblick nennen den Grund."));
  slot("prognose").append(filters);
  const fan = panel("prognose", "Kurs und Prognose", {kind: "Beobachtung und Prognose"}), values = panel("prognose", "Prognosen je Horizont", {kind: "Prognose",
    note: "Der Median entspricht dem letzten Preis. Der Erwartungswert liegt höher, weil Preise nach oben mehr Raum haben als nach unten. Die Saisonprognose gilt für den Durchschnitt der Saison."});
  const limits = panel("prognose", "Wahrscheinlichkeit für Preise über einer Marke", {kind: "Prognose"}), trust = panel("prognose", "Wie belastbar sind die Intervalle?", {kind: "Modell",
    note: "Die Konfidenz bewertet das Intervall und keine Richtung. Sie ist das Mittel der vier Kriterien, jeweils 0 bis 100. Ab 75 gilt sie als hoch, ab 50 als mittel."});
  pair("prognose", limits, trust);
  const drivers = panel("prognose", "Einflussfaktoren", {kind: "Modell"}), regimes = panel("prognose", "Preisregime der Saison " + (b.scenarios?.season ?? ""), {kind: "Prognose",
    note: "Durchschnittspreis der Saison gegenüber dem letzten Monatsmittel. Statistisch aus der Saisonprognose abgeleitet, unabhängig von der Ursache. Die Klassengrenzen sind Festlegungen."});
  pair("prognose", drivers, regimes);
  let scope, years = 1;
  function draw() {
    const source = b[scope];
    drawFan(fan.body, b, scope, years, 380);
    table(values.body, ["Ziel", "Bis", "Median", "Erwartungswert", "50-%-Intervall", "80-%-Intervall", "95-%-Intervall", "Anstieg", "Rückgang", "Seitwärts ±5 %", "Konfidenz"], source.horizons.map(h => {
      const q = h.quantiles, range = (a, c) => de(q[a]) + " bis " + de(q[c]);
      return [h.name, when(h.target), de(h.median), de(h.expected), range("25", "75"), range("10", "90"), range("2.5", "97.5"), chance(h.probability.up), chance(h.probability.down), chance(h.probability.sideways),
        de(h.confidence.score) + " · " + h.confidence.level];
    }));
    const marks = Object.keys(source.horizons[0].thresholds);
    heatTable(limits.body, ["Ziel", ...marks.map(m => "Über " + de(Number(m)))], source.horizons.map(h => [h.name, ...marks.map(m => [h.thresholds[m], chance(h.thresholds[m])])]));
    const criteria = Object.keys(source.horizons[0].confidence.parts);
    heatTable(trust.body, ["Ziel", "Konfidenz", ...criteria], source.horizons.map(h => [h.name, [h.confidence.score], ...criteria.map(c => [h.confidence.parts[c]])]));
    const seen = new Map();
    for (const h of source.horizons) for (const d of h.drivers) {
      const key = d.name + "|" + d.value;
      seen.set(key, {...d, names: [...(seen.get(key)?.names ?? []), h.name]});
    }
    table(drivers.body, ["Faktor", "Wirkung", "Wert", "Gilt für"], [...seen.values()].map(d => [d.name, d.effect, d.value, d.names.length === source.horizons.length ? "alle Ziele" : d.names.join(", ")]));
  }
  choice(filters, scopes, scopes[0][0], key => { scope = key; draw(); }, "Preisreihe");
  choice(filters, [[1, "1 Jahr"], [3, "3 Jahre"], [10, "10 Jahre"], [0, "Alles"]], 1, key => { years = key; draw(); }, "Zeitraum");
  if (b.scenarios?.available) regimeBars(regimes.body, b.scenarios);
  else regimes.body.append(block("p", "", b.scenarios?.reason ?? "Nicht verfügbar."));
}

const regimeRange = r => r.low_pct == null ? "unter " + de(r.high_pct) + " %" : r.high_pct == null ? "über " + signed(r.low_pct, 0) : de(r.low_pct, 0, true) + " bis " + signed(r.high_pct, 0);
const regimeBars = (host, s) => barList(host, s.prices.map(r => ({name: r.name, value: r.probability, text: r.probability + " %", note: regimeRange(r)})), {max: 50});

function futuresView(b) {
  if (b.market) {
    const m = b.market, tiles = block("div", "tiles");
    slot("futures").append(tiles);
    tile(tiles, "London · GBP/t", de(m.price), {sub: when(m.as_of) + " · ICCO, Mittel der drei nächsten Kontrakte"});
    tile(tiles, "New York · USD/t", de(m.newyork), {sub: when(m.newyork_as_of) + " · ICCO, Mittel der drei nächsten Kontrakte"});
    tile(tiles, "New York gegen London", m.arbitrage_usd == null ? "–" : de(m.arbitrage_usd, 0, true) + " USD/t", {sub: m.fx == null ? "Ohne Wechselkurse der EZB nicht vergleichbar" : "London entspricht " + de(m.london_usd) + " USD/t beim EZB-Kurs " + de(m.fx, 4)});
    tile(tiles, "Schwankung", de(b.london.volatility.annual_pct, 1) + " %", {sub: "auf ein Jahr, aus " + b.london.volatility.window + ". Rang " + b.london.volatility.rank + " von 100."});
    const london = panel("futures", "London", {kind: "Beobachtung"}), york = panel("futures", "New York", {kind: "Beobachtung"});
    lineChart(london.body, {series: [{name: "London", points: m.series}], unit: "GBP/t", name: "London Cocoa, Tagespreise"});
    lineChart(york.body, {series: [{name: "New York", points: m.newyork_series}], unit: "USD/t", name: "New York Cocoa, Tagespreise"});
    pair("futures", london, york);
  }
  const f = b.futures, prices = new Map((f.curve?.contracts ?? []).map(c => [c.code, c]));
  const contracts = panel("futures", "Londoner Kontrakte bis " + f.calendar.at(-1).name, {kind: f.available ? "Beobachtung" : "Kalender", note: f.roll_rule + ". " + (f.reason ?? "")});
  table(contracts.body, ["Kontrakt", "Liefermonat", "Letzter Handelstag", "Rolltag", ...(f.available ? ["Kurs GBP/t", "Abstand zum Vorkontrakt", "Rollertrag im Jahr", "Volumen", "Offene Kontrakte"] : ["Tage bis zum Handelsende"])],
    f.calendar.map(c => [c.code, c.name, when(c.last_trading_day), when(c.roll), ...(f.available ? [de(prices.get(c.code)?.price), de(prices.get(c.code)?.spread, 0, true), signed(prices.get(c.code)?.annual_pct), de(prices.get(c.code)?.volume), de(prices.get(c.code)?.open_interest)] : [de(c.days)])]));
  if (f.available) {
    const curve = panel("futures", "Terminkurve vom " + when(f.curve.day) + " · " + f.curve.state, {kind: "Beobachtung"}), chain = panel("futures", "Fortlaufender Kontrakt", {kind: "Historie", note: "Unbereinigt zeigt Rollsprünge. Bereinigt sind sie herausgerechnet, das Niveau früherer Tage ist dann kein gehandelter Preis."});
    lineChart(curve.body, {series: [{name: "Abrechnungspreis", points: f.curve.contracts.map(c => [c.days, c.price])}], unit: "GBP/t", numeric: v => de(v) + " Tage", name: "Terminkurve"});
    lineChart(chain.body, {series: [{name: "Unbereinigt", points: f.continuous.map(r => r.slice(0, 2))}, {name: "Bereinigt", points: f.adjusted.map(r => r.slice(0, 2))}], unit: "GBP/t"});
    pair("futures", curve, chain);
  }
}

function climateView(b, report) {
  const c = b.climate, countries = Object.values(c.countries);
  const now = panel("klima", "Wetterstress je Anbauland", {kind: "Beobachtung", note: "Rang von 0 bis 100 innerhalb der eigenen Historie seit 1984. 100 bedeutet: so extrem wie nie zuvor in diesem Kalendermonat. Quelle NASA POWER, Vegetation NOAA STAR."});
  heatTable(now.body, ["Land", "Anteil Welt", "Gesamt", "Vegetation", ...Object.values(FACTORS)], countries.map(row => [row.name, [null, portion(row)], [row.climate], [row.vegetation], ...Object.keys(FACTORS).map(k => [row.factors[k]])]));
  const ocean = panel("klima", "Ozeanindizes", {kind: "Beobachtung"}), past = panel("klima", "Wetterstress im Zeitverlauf", {kind: "Historie"}), drawn = block("div"), line = block("div");
  const waters = [["ONI", "Oceanic Niño Index"], ["SOI", "Southern Oscillation Index"], ["Niño-3.4", "Niño 3.4, Temperatur"], ["Niño-3", "Niño 3, Temperatur"]].filter(o => c.ocean[o[0]]);
  if (!waters.length) drawn.append(block("p", "", "Noch keine Daten der NOAA."));
  else picker(ocean.tools, waters, key =>
    lineChart(drawn, {series: [{name: key, points: since(c.ocean[key], 20)}], unit: key === "SOI" ? "" : "°C", digits: 1, grain: "month", name: key,
      refs: key === "ONI" ? [{value: .5, name: "El Niño ab"}, {value: -.5, name: "La Niña ab"}] : []}), "Index");
  const atlantic = report.ocean["Atlantic Niño (ATL3)"], week = report.ocean["Niño-3.4 · Woche"];
  ocean.body.append(drawn, block("small", "note", [atlantic && "Atlantic Niño (ATL3) " + signed(atlantic.value, 2, " °C") + ", " + when(atlantic.as_of, "month"), week && "Niño 3.4 Wochenwert " + signed(week.value, 1, " °C") + ", " + when(week.as_of)].filter(Boolean).join(" · ")));
  picker(past.tools, Object.entries(c.countries).map(([code, row]) => [code, row.name]), code =>
    lineChart(line, {series: [{name: c.countries[code].name, points: c.dates.map((d, i) => [d, c.countries[code].history[i]])}], low: 0, high: 100, digits: 1, grain: "month", name: "Klimastress " + c.countries[code].name}), "Land");
  past.body.append(line);
  pair("klima", ocean, past);
  if (c.seasonal) seasonalPanels(c.seasonal);
  const study = b.performance?.climate;
  const season = panel("klima", "Wann das Wetter zählt", {kind: "Einschätzung", note: "Empfindlichkeit der Ernte in Westafrika je Monat, 0 bis 1. Expertenannahme aus dem Erntekalender. Von der Blüte bis zur reifen Schote vergehen fünf bis sechs Monate."});
  heatTable(season.body, ["Faktor", ...MONTH], Object.entries(c.calendar).map(([k, values]) => [FACTORS[k], ...values.map(v => [100 * v, de(v, 1)])]));
  if (study) {
    const lag = panel("klima", "Wie stark hing die Ernte bisher am Wetter?", {kind: "Historie", note: study.weights.n + " Länderjahre " + study.weights.first + " bis " + study.weights.last
      + ". Monat 0 ist der Januar des Erntejahres. Negative Werte bedeuten: mehr Stress, weniger Ertrag. Die Startgewichte des Klimaindex erklären " + de(100 * study.weights.prior.skill, 1) + " % der Ertragsschwankung. Der Index beschreibt deshalb die Lage und ist keine Ernteprognose."});
    lineChart(lag.body, {series: Object.entries(study.lags).map(([k, v]) => ({name: FACTORS[k], points: v.profile})), digits: 2, numeric: (v, short) => short ? de(v, 0, true) : "Fenster ab Monat " + de(v, 0, true), refs: [{value: 0, name: "kein Zusammenhang"}], name: "Korrelation von Wetterstress und Ertrag nach Zeitabstand", height: 270});
    table(lag.body.appendChild(block("div")), ["Faktor", "Stärkstes Fenster", "Korrelation", "p-Wert", "Vorzeichen wie erwartet"], Object.entries(study.lags).map(([k, v]) => [FACTORS[k], "Monat " + de(v.offset, 0, true) + " bis " + de(v.offset + 2, 0, true), de(v.r, 2, true), de(v.p, 3), v.expected_sign ? "ja" : "nein"]));
  }
}

function seasonalPanels(s) {
  const places = Object.values(s.countries), curve = block("div"), {rain, temp: heat} = s.errors;
  const credit = () => block("small", "note", "ECMWF SEAS5 über ", sourceLink("https://open-meteo.com/", "Open-Meteo.com"), " · ", sourceLink("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0"), " · Mittel aus 51 Läufen, hier je Gebiet gemittelt · Lauf vom " + when(s.run));
  const land = panel("klima", "Wetterausblick für sechs Monate", {kind: "Prognose", note: "Temperatur: Tageshöchstwert als Abweichung vom Modellklima, dem Durchschnitt früherer Läufe desselben Modells. Regen: Prognose statt Modellklima. "
    + (rain && heat ? "Geprüft ist bisher nur der Startmonat jedes Laufs, nicht die hier gezeigten Monate. In " + de(rain.runs) + " Läufen lag der Regen im Mittel " + de(rain.outlook) + " mm daneben, die Annahme eines üblichen Monats "
      + de(rain.usual) + " mm. Bei der Temperatur waren es " + de(heat.outlook, 1) + " und " + de(heat.usual, 1) + " °C. " : "") + "Geht in keine Preisprognose und in keinen Index ein."});
  table(land.body, ["Monat", ...places.flatMap(p => [p.name + ", Temperatur", p.name + ", Regen in mm"])],
    s.months.map((month, i) => [when(month, "month"), ...places.flatMap(p => [signed(p.temp[i], 1, " °C"), de(p.rain[i]) + " statt " + de(p.normal[i])])].map(cell => cell.replaceAll(" ", "\u00a0"))));
  const sea = panel("klima", "ENSO-Prognose", {kind: "Prognose", note: "Meerestemperatur im Gebiet Niño-3.4 als Abweichung vom üblichen Monatswert. Messung: NOAA ERSST, verglichen mit 1991 bis 2020." + (s.change == null ? "" : " Gegenüber dem vorigen Lauf im Mittel " + signed(s.change, 1, " °C") + ".") + (s.ocean_error == null ? "" : " Zuletzt lag das Modell " + de(Math.abs(s.ocean_error), 1) + " °C " + (s.ocean_error > 0 ? "über" : "unter") + " der Messung.")});
  lineChart(curve, {series: [{name: "Messung", points: s.measured}, {name: "Prognose", points: s.ocean}], unit: "°C", digits: 1, grain: "month", name: "ENSO-Prognose", refs: [{value: .5, name: "El Niño ab"}, {value: -.5, name: "La Niña ab"}]});
  land.body.append(credit());
  sea.body.append(curve, credit());
  pair("klima", land, sea);
}

function harvestPanels(b) {
  const a = b.agriculture, rows = Object.entries(a.countries), world = a.world, total = world.at(-1)[1];
  const everywhere = panel("landwirtschaft", "Weltproduktion", {kind: "Historie", note: "FAOSTAT, Kalenderjahre. Der letzte Wert ist " + world.at(-1)[0] + "."}), one = panel("landwirtschaft", "Anbauländer im Einzelnen", {kind: "Historie"});
  columnChart(everywhere.body, {rows: world, unit: "1.000 t", series: "Weltproduktion"});
  const crop = block("div", "group"), yields = block("div", "group");
  one.body.append(crop, yields);
  picker(one.tools, rows.map(([code, row]) => [code, row.name]), code => {
    const row = a.countries[code];
    columnChart(crop, {rows: row.production, unit: "1.000 t", series: "Produktion " + row.name, height: 150});
    lineChart(yields, {series: [{name: "Ertrag " + row.name, points: row.yield}], unit: "kg je Hektar", height: 150});
  }, "Land");
  pair("landwirtschaft", everywhere, one);
  const compare = panel("landwirtschaft", "Vergleich der Anbauländer", {kind: "Beobachtung", note: "Produktion und Ertrag nach FAOSTAT. EU-Einfuhr der letzten sechs Monate gegenüber dem Mittel der fünf Vorjahre nach Eurostat."});
  table(compare.body, ["Land", "Produktion " + world.at(-1)[0] + ", 1.000 t", "Zum Vorjahr", "Anteil", "Ertrag kg/ha", "Ertrag zum Mittel der fünf Vorjahre", "EU-Einfuhr", "Wetterstress"], rows.map(([code, row]) => {
    const [before, last] = row.production.slice(-2).map(p => p[1]), past = row.yield.slice(-6, -1).map(p => p[1]), mean = past.reduce((s, v) => s + v, 0) / past.length, state = b.climate.countries[code], crop = row.yield.at(-1)?.[1];
    return [row.name, de(last), signed(100 * (last / before - 1)), de(100 * last / total) + " %", de(crop), signed(past.length ? 100 * (crop / mean - 1) : null), signed(state.imports_gap_pct), de(state.climate)];
  }));
}

function agricultureView(b, report) {
  if (b.agriculture.world.length && Object.keys(b.agriculture.countries).length) harvestPanels(b);
  else panel("landwirtschaft", "Produktion und Ertrag").body.append(block("p", "", "Noch keine Daten von FAOSTAT."));
  const balance = b.fundamentals.balance;
  if (balance?.rows.length) {
    const last = balance.rows.at(-1), revision = balance.revision, box = panel("landwirtschaft", "Ernteschätzung der ICCO", {kind: "Externe Prognose", note: "Nur in der privaten Ansicht. Die ICCO erlaubt keine Weitergabe."});
    table(box.body, ["Saison", "Produktion, 1.000 t", "Zum Vorjahr", "Stand"], balance.rows.slice(-4).reverse().map((r, i, all) => [r.season, de(r.production), signed(all[i + 1] ? 100 * (r.production / all[i + 1].production - 1) : null), when(r.published)]));
    if (revision) box.body.append(block("p", "", "Letzte Revision vom " + when(revision.published) + ": " + revision.season + " von " + de(revision.before) + " auf " + de(revision.after) + " Tausend Tonnen (" + signed(revision.pct, 2) + ")."));
  }
  const ports = b.fundamentals.arrivals;
  if (ports) {
    const box = panel("landwirtschaft", "Hafenanlieferungen in Côte d’Ivoire", {kind: "Beobachtung", note: "Tonnen je Woche, " + ports.source + ". Nur in der privaten Ansicht. Verglichen wird mit dem Sonntag 52 Wochen zuvor."}), drawn = block("div");
    box.body.append(block("p", "", "Seit 1. Oktober bis " + when(ports.until) + " kamen " + de(ports.total / 1000) + " Tausend Tonnen an, " + signed(ports.gap_pct) + " zum Vorjahr (" + de(ports.before / 1000) + " Tausend Tonnen)."), drawn);
    lineChart(drawn, {series: [{name: ports.season, points: ports.weeks.map(w => [w[0], w[1]])}, {name: ports.previous, points: ports.weeks.map(w => [w[0], w[2]])}], unit: "t", zero: true, name: "Hafenanlieferungen je Woche"});
  }
  const supply = report.contracts["4RUP"]?.supply_embed;
  if (supply) panel("landwirtschaft", "Versorgungslage aus dem 4RUP-Modul", {kind: "Beobachtung", note: supply.description}).body.append(block("div", "facts", ...supply.fields.map(f => block("div", "", block("h3", "", f.name), ...rich(f.value)))));
}

function fundamentalView(b) {
  const f = b.fundamentals;
  if (b.world) {
    const long = panel("fundamental", "Weltmarktpreis seit " + b.world.volatility.since, {kind: "Historie", note: b.world.source + ". Lizenz CC BY 4.0."}), drawn = block("div");
    long.body.append(drawn);
    choice(long.tools, [[10, "10 Jahre"], [25, "25 Jahre"], [0, "Seit " + b.world.volatility.since]], 0, years => lineChart(drawn, {series: [{name: "Monatsmittel", points: since(b.world.series, years)}], unit: "GBP/t", grain: "month", zero: true, name: "Weltmarktpreis Kakao"}), "Zeitraum");
  }
  if (f.balance?.rows.length) {
    const rows = f.balance.rows, use = panel("fundamental", "Produktion und Vermahlung", {kind: "Beobachtung"}), stock = panel("fundamental", "Bestand je Vermahlung", {kind: "Beobachtung"}), gap = panel("fundamental", "Überschuss und Defizit", {kind: "Beobachtung", note: "Veränderung des Endbestands zum Vorjahr."});
    const year = r => r.season.slice(0, 4);
    lineChart(use.body, {series: [{name: "Produktion", points: rows.map(r => [year(r), r.production])}, {name: "Vermahlung", points: rows.map(r => [year(r), r.grindings])}], unit: "1.000 t", name: "Produktion und Vermahlung nach Saisonbeginn"});
    columnChart(stock.body, {rows: rows.map(r => [r.season, r.ratio]), unit: "%", digits: 1, series: "Bestand je Vermahlung"});
    columnChart(gap.body, {rows: rows.slice(1).map((r, i) => [r.season, r.stocks - rows[i].stocks]), unit: "1.000 t", series: "Veränderung des Endbestands"});
    const all = panel("fundamental", "Weltbilanz der ICCO", {kind: "Beobachtung", note: "Letzter bekannter Stand je Saison, 1.000 Tonnen. Nur in der privaten Ansicht."});
    table(all.body, ["Saison", "Produktion", "Vermahlung", "Endbestand", "Bestand je Vermahlung", "Stand"], rows.slice(-8).reverse().map(r => [r.season, de(r.production), de(r.grindings), de(r.stocks), de(r.ratio, 1) + " %", when(r.published)]));
    pair("fundamental", use, stock);
    pair("fundamental", gap, all);
  } else {
    panel("fundamental", "Weltbilanz, Vermahlung und Lager").body.append(block("p", "", f.balance ? "Noch keine Quartalsmeldung der ICCO geladen." : "Die Bilanz der ICCO darf hier nicht veröffentlicht werden. Sie steht nur im privaten Bericht."));
  }
  const imports = panel("fundamental", "Kakaoeinfuhr der EU", {kind: "Beobachtung", note: "Bohnen aus Côte d’Ivoire, Ghana, Nigeria, Kamerun und Ecuador. Eurostat Comext, rund zwei Monate Verzug."}), funds = panel("fundamental", "Positionierung der Fonds in New York", {kind: "Beobachtung", note: "Netto-Position nichtkommerzieller Händler. CFTC."});
  columnChart(imports.body, {rows: f.eu_imports.months.map((m, i) => [m.slice(5) + "/" + m.slice(2, 4), f.eu_imports.total[i]]), unit: "1.000 t", digits: 1, series: "Einfuhr"});
  lineChart(funds.body, {series: [{name: "Netto-Position", points: f.positions.series}], unit: "%", digits: 1, refs: [{value: 0, name: "ausgeglichen"}], name: "Netto-Position in Prozent der offenen Kontrakte"});
  pair("fundamental", imports, funds);
}

function riskView(b) {
  const index = b.csri, total = index.total, tiles = block("div", "tiles");
  slot("risiko").append(tiles);
  tile(tiles, "Cocoa Supply Risk Index" + (index.partial ? " · ohne Lagerkomponente" : ""), de(total.value, 1), {hero: true, extra: level(total.level), sub: total.band ? "0 bis 100. Bei anderer Gewichtung " + total.band.map(v => de(v, 1)).join(" bis ") + "." : "Zu viele Komponenten haben noch keine Daten."});
  tile(tiles, "Zur Vorwoche", total.change_week == null ? "–" : signed(total.change_week, 1, ""), {sub: total.change_week == null ? "Vergleichbar ab dem zweiten Wochenbericht und nur bei gleichen Komponenten." : "Punkte"});
  tile(tiles, "Datenabdeckung", de(100 * total.coverage) + " %", {sub: "Anteil der Gewichte mit aktuellem Wert"});
  if (b.world) tile(tiles, "Breite der Prognose", de(b.world.volatility.rank) + ". Perzentil", {sub: "Schwankung der letzten " + b.world.volatility.window + " im Vergleich seit " + b.world.volatility.since + ". Je höher, desto unsicherer der Preis."});
  const open = panel("risiko", b.warnings.length ? "Offene Frühwarnungen" : "Keine offene Frühwarnung", {kind: "Beobachtung"});
  for (const w of b.warnings) {
    open.body.append(block("article", "warning-card", block("div", "", chip(w.level, w.level === "Warnung" ? "critical" : "serious", "▲"), block("b", "", " " + w.title), " · " + w.region + (w.outdated ? " · letzter bekannter Stand" : "")),
      block("p", "", "Messwert " + w.measured + (w.limit ? ", Schwelle " + w.limit : "") + ". Referenz: " + w.reference + "."),
      block("p", "", w.effect + " Unsicherheit: " + w.uncertainty + "."), block("p", "", "Empfehlung: " + w.advice + "."), block("small", "", w.source + ", " + when(w.time) + ", offen seit " + when(w.since))));
  }
  tableView(open.body, ["Regel", "Höchster Wert", "Region", "Schwelle", "Entwarnung unter", "Stufe", "Stand"], () => b.monitor.map(m => [m.name, m.rule === "price_level" ? (m.value ? "ja" : "nein") : de(m.value, 1) + (m.unit.startsWith(".") ? "" : " ") + m.unit, m.region,
    m.rule === "price_level" ? "Kreuzung" : de(m.enter, m.enter % 1 ? 1 : 0), m.rule === "price_level" ? "–" : de(m.exit, m.exit % 1 ? 1 : 0), m.level, when(m.time)]), "Alle Messwerte und Schwellen").open = !b.warnings.length;
  const parts = panel("risiko", "Komponenten", {kind: "Beobachtung"}), past = panel("risiko", "Verlauf seit 1998", {kind: "Historie", note: "Der Index beschreibt die Anspannung der Versorgung. Ein Zusammenhang mit späteren Preisänderungen ist nicht belegt."}), drawn = block("div");
  components(parts.body, index);
  past.body.append(drawn);
  picker(past.tools, [["total", "Gesamtindex"], ...Object.entries(index.components).map(([k, c]) => [k, c.name])], key => {
    const first = index.history[key].findIndex(v => v != null);
    lineChart(drawn, {series: [{name: key === "total" ? "Gesamtindex" : index.components[key].name, points: index.history.dates.slice(first).map((d, i) => [d, index.history[key][first + i]])}], low: 0, high: 100, digits: 1, grain: "month", name: "Risikoverlauf",
      refs: key === "total" ? [{value: 70, name: "Warnschwelle"}] : []});
  }, "Reihe");
  pair("risiko", parts, past);
  const lands = panel("risiko", "Länderrisiken", {kind: "Beobachtung", note: "Wetter und Vegetation als Rang in der eigenen Historie, 100 ist der stärkste Stress. EU-Einfuhr der letzten sechs Monate gegenüber dem Mittel der fünf Vorjahre."});
  heatTable(lands.body, ["Land", "Anteil Welt", "Wetterstress", "Vegetationsstress", "EU-Einfuhr"], Object.values(b.climate.countries).map(c => [c.name, [null, portion(c)], [c.climate], [c.vegetation], [null, signed(c.imports_gap_pct)]]));
  const s = b.scenarios;
  if (s?.supply) {
    const supply = panel("risiko", "Angebotsszenarien " + s.season, {kind: "Modell", note: "Simulation aus " + s.seasons + " Saisons ab " + s.start.season + ". Die Wahrscheinlichkeiten sind nicht kalibriert. Im Rückblick lagen " + s.check.hits + " von " + s.check.n + " Werten im 80-%-Band."}), crops = panel("risiko", "Produktionsszenarien " + s.season, {kind: "Modell", note: "Produktion in 1.000 Tonnen und Bestand je Vermahlung am Saisonende."});
    barList(supply.body, s.supply.map(r => ({name: r.code + " · " + r.name, value: r.probability, text: r.probability + " %", note: "Bestand je Vermahlung " + r.ratio + "." + (r.price ? " Typische Preiszone " + r.price.map(v => de(v)).join(" bis ") + " GBP/t." : "")})), {max: 60});
    for (const r of s.supply) supply.body.append(block("details", "", block("summary", "", r.code + " · Bedingungen und Gegenargumente"), list([["Wetter: " + r.weather], ["Nachfrage: " + r.demand], ["Terminkurve: " + r.structure], ["Auslöser: " + r.triggers.join(", ")], ["Dagegen spricht: " + r.against.join(", ")]])));
    table(crops.body, ["Annahme", "Produktion", "Bestand je Vermahlung"], s.crops.map(c => [c.name, de(c.production), de(c.ratio, 1) + " %"]));
    crops.body.append(block("h3", "", "Preisregime " + s.season));
    regimeBars(crops.body, s);
    pair("risiko", supply, crops);
  } else if (s?.available) {
    regimeBars(panel("risiko", "Preisregime " + s.season, {kind: "Prognose", note: "Durchschnittspreis der Saison gegenüber dem letzten Monatsmittel, statistisch aus der Saisonprognose."}).body, s);
  }
}

function modelView(b) {
  const p = b.performance;
  if (!p) return panel("modelle", "Modellgüte").body.append(block("p", "", "Es liegt kein Rücktest vor."));
  const name = r => (r.scope === "daily" ? "Tag · " : "Monat · ") + r.horizon, part = r => r.final.confirmation;
  const quality = panel("modelle", "Prognosegüte im Rücktest", {kind: "Historie", note: "Kennzahlen des Bestätigungszeitraums, Fehler in Prozent. Ein Vorteil zum Random Walk gilt erst als belegt, wenn er in Auswahl und Bestätigung mindestens 1 % beträgt. Rücktest vom " + when(p.created) + ", Monatsdaten ab " + p.data.monthly.from.slice(0, 4) + "."});
  table(quality.body, ["Ziel", "Modell im Einsatz", "Prognosen", "davon unabhängig", "Mittlerer Fehler", "RMSE", "CRPS", "Trifft 50 %", "Trifft 80 %", "Trifft 95 %", "Vorteil zum Random Walk, Auswahl", "Vorteil, Bestätigung"], p.results.map(r => [name(r), r.reference, de(part(r).n), de(part(r).independent), de(part(r).mae, 1) + " %", de(part(r).rmse, 1) + " %", de(part(r).crps, 2),
    ...["cover50", "cover80", "cover95"].map(k => de(100 * part(r)[k]) + " %"), signed(100 * r.skill.selection.improvement), signed(100 * r.skill.confirmation.improvement)]));
  const hits = panel("modelle", "Trifft das 80-%-Intervall?", {kind: "Historie", note: "Anteil der späteren Preise im Intervall. Der Strich markiert die 80 %, die ein kalibriertes Modell träfe."}), archive = panel("modelle", "Archivierte Prognosen", {kind: "Beobachtung", note: "Jede Wochenprognose wird vor dem Zieltermin gespeichert und danach nicht mehr verändert. Prognosen mit gleichem Ausgangspreis zählen einmal, beim Weltmarkt also eine je Monat. Die Prüfkette ist " + (b.archive.intact ? "intakt" : "unterbrochen") + "."});
  barList(hits.body, p.results.map(r => ({name: name(r), value: 100 * part(r).cover80, before: 80, text: de(100 * part(r).cover80) + " %", note: part(r).independent + " unabhängige Prüfungen"})));
  table(archive.body, ["Ziel", "Gespeichert", "Ausgewertet", "Letzte 10: Fehler", "Letzte 10: Treffer 80 %", "Letzte 52: Fehler", "Letzte 52: Treffer 80 %", "Vorteil zum Random Walk"], ["london", "world"].filter(k => b.archive[k]).flatMap(k => Object.entries(b.archive[k].horizons).map(([h, e]) =>
    [(k === "london" ? "London · " : "Weltmarkt · ") + h, de(e.archived), e.evaluated ? de(e.evaluated) : "ab " + when(e.first_target), ...["last10", "last52"].flatMap(l => [e[l] ? de(e[l].mae_pct, 1) + " %" : "–", e[l] ? de(100 * e[l].cover80) + " %" : "–"]), e.last52 ? signed(e.last52.skill_pct) : "–"])), "Die erste Wochenprognose wird am Sonntag um 18 Uhr gespeichert.");
  const use = panel("modelle", "Ensemble und Versionen", {kind: "Modell"}), admitted = p.results.flatMap(r => r.models).filter(m => m.admitted).length;
  table(use.body, ["Ziel", "Modell", "Gewicht"], p.results.map(r => [name(r), r.reference, "100 %"]));
  use.body.append(block("p", "", (admitted ? admitted + " geprüfte Modelle haben die Aufnahmeregel bestanden." : "Kein geprüftes Modell hat die Aufnahmeregel bestanden. Im Einsatz sind deshalb nur Referenzmodelle.") + " Prognoseversion " + b.version + ", CSRI " + b.csri.version + "."));
  pair("modelle", hits, use);
  slot("modelle").append(archive.box);
  const ranking = panel("modelle", "Modellrangliste", {kind: "Historie", note: "Vorteil gegenüber der Referenz, gemessen am CRPS. Aufgenommen wird ein Modell nur, wenn es in beiden Zeiträumen mindestens " + de(100 * p.rules.min_improvement) + " % besser ist, der Unterschied statistisch gesichert ist und das Intervall passt."}), rank = block("div");
  const groups = panel("modelle", "Nutzen der Merkmalsgruppen", {kind: "Historie", note: "Veränderung des CRPS in der Bestätigung, wenn das lineare Modell neben Preisen weitere Daten erhält. Positiv heißt besser."}), gain = block("div"), phases = panel("modelle", "Starke und schwache Marktphasen", {kind: "Historie", note: "Vorteil zum Random Walk und Trefferquote des 80-%-Intervalls."}), phase = block("div");
  ranking.body.append(rank);
  groups.body.append(gain);
  phases.body.append(phase);
  picker(ranking.tools, p.results.map((r, i) => [i, name(r)]), key => {
    const r = p.results[key], best = r.models.filter(m => m.full);
    table(rank, ["Rang", "Modell", "CRPS", "Mittlerer Fehler", "Trifft 80 %", "Vorteil Auswahl", "Vorteil Bestätigung", "p-Wert, korrigiert", "Urteil"], r.models.map(m => [m.full ? best.indexOf(m) + 1 : "–", m.name, de(m.crps, 2), de(m.mae, 1) + " %", de(100 * m.cover80) + " %",
      m.reference ? "–" : signed(100 * m.selection_pct), m.reference ? "–" : signed(100 * m.confirmation_pct), m.p == null ? "–" : de(m.p, 2), m.reference ? (m.name === r.reference ? "im Einsatz" : "Referenz") : m.admitted ? "aufgenommen" : "nicht aufgenommen"]));
    const core = r.models.find(m => m.name === "Ridge, Preismerkmale"), extra = r.models.filter(m => m.name.startsWith("Ridge, Preise und") && m.n_confirmation === core?.n_confirmation);
    gain.replaceChildren();
    if (core?.crps_confirmation && extra.length) gapList(gain, extra.map(m => ({name: m.name.replace("Ridge, Preise und ", "").replace(/^./, c => c.toUpperCase()), value: 100 * (1 - m.crps_confirmation / core.crps_confirmation)})));
    else gain.append(block("p", "", "Für diesen Horizont wurden keine Merkmalsgruppen getrennt geprüft."));
    table(phase, ["Phase", "Prognosen", "Vorteil", "Trifft 80 %"], Object.entries(r.phases).map(([k, v]) => [k, de(v.n), signed(v.crps_vs_reference_pct), de(100 * v.cover80) + " %"]), "Für diesen Horizont sind die Phasen zu kurz.");
  }, "Ziel");
  pair("modelle", groups, phases);
}

const TITLES = {lage: "Lage", gegenargumente: "Gegenargumente", beobachten: "Als Nächstes beobachten"};
function sections(host, research) {
  for (const [key, title] of Object.entries(TITLES)) {
    const rows = research.sections[key] ?? [];
    if (rows.length) host.append(block("h3", "", title), list(rows.map(r => [r.text, r.ids.length ? block("small", "", " · " + r.ids.join(", ")) : null].filter(Boolean))));
  }
}

function researchView(b) {
  const r = b.research;
  if (!r) { panel("research", "Einordnung").body.append(block("p", "", "Die erste Einordnung entsteht mit dem nächsten Wochenbericht.")); return; }
  const text = panel("research", "Einordnung", {kind: "D · " + r.mode, note: "Stand " + when(r.created) + ". Aussagen, deren Zahlen oder Veränderungen die Fakten nicht belegen, werden verworfen" + (r.rejected.length ? " (diesmal " + r.rejected.length + ")." : ".")});
  sections(text.body, r);
  const facts = panel("research", "Grundlage", {note: "Kennungen wie A1 verweisen auf diese Liste. A bestätigt, B externe Prognose, C eigene Modellergebnisse, E unbestätigt."});
  for (const [letter, title] of Object.entries(r.names)) {
    const rows = r.items.filter(i => i.category === letter);
    if (rows.length) table(facts.body.appendChild(block("div", "group", block("h3", "", letter + " · " + title))).appendChild(block("div")), ["Kennung", "Aussage", "Quelle", "Stand"], rows.map(i => [i.id, i.text, i.source.startsWith("https://") ? sourceLink(i.source, "Quelle ↗") : i.source, when(i.date)]));
  }
}

function dataView(b, report) {
  const quality = panel("daten", "Quellen der Prognose", {kind: "Datenqualität " + de(b.quality.score) + " von 100"}), rows = Object.entries(b.quality.sources);
  table(quality.body, ["Quelle", "Status", "Note", "Daten bis", "Alter", "Letzter Abruf", "Turnus", "Lizenz", "Klasse", "Abzüge"], rows.map(([, s]) => [sourceLink(s.endpoint, s.name + " ↗"), chip(s.status, s.score >= 80 ? "good" : s.score >= 40 ? "warning" : "critical", s.score >= 80 ? "✓" : "!"), de(s.score),
    when(s.data_until), s.age_days == null ? "–" : s.age_days + " Tage", s.last_success ? when(s.last_success) : "–", s.frequency, s.licence, s.rating, s.deductions.map(d => typeof d === "string" ? d : Object.values(d).join(" ")).join(", ") || "keine"]));
  const cover = panel("daten", "Historische Abdeckung", {kind: "Historie"}), cost = panel("daten", "Kosten im laufenden Monat", {note: "Budget " + de(report.costs.budget_eur) + " EUR im Monat."});
  table(cover.body, ["Quelle", "Reihen", "Beobachtungen", "Von", "Bis", "Revisionen"], Object.entries(b.quality.history).map(([k, h]) => [b.quality.sources[k]?.name ?? k, de(h.series), de(h.observations), when(h.from), when(h.until), de(h.revisions)]));
  if (b.quality.checks) cover.body.append(list(b.quality.checks.map(c => "Abgleich " + c.name + ": im Mittel " + de(c.mean_abs_pct, 2) + " %, höchstens " + de(c.max_abs_pct, 2) + " % Abweichung über " + c.months + " Monate" + (c.ok ? "" : ". Auffällig, Quellen prüfen."))));
  table(cost.body, ["Posten", "EUR", "Grundlage"], [...report.costs.items.map(i => [i.name, de(i.eur, 2), i.note]), ["Summe", de(report.costs.total_eur, 2), ""]]);
  pair("daten", cover, cost);
  panel("daten", "Nutzungsrechte").body.append(list(b.attribution.map(a => [sourceLink(a.url, a.name), " · " + a.licence])));
}

function intelligence(report) {
  const b = report.intelligence;
  if (!b?.available) {
    panel("ueberblick", "Prognosemodul nicht verfügbar").body.append(block("p", "", b?.reason ?? "Dieser Datensatz enthält keine Prognosen."));
    return false;
  }
  const views = [[overviewView, "ueberblick"], [forecastView, "prognose"], [futuresView, "futures"], [climateView, "klima"], [agricultureView, "landwirtschaft"], [fundamentalView, "fundamental"],
    [riskView, "risiko"], [modelView, "modelle"], [researchView, "research"], [dataView, "daten"]];
  for (const [draw, id] of views) {
    try {
      draw(b, report);
    } catch (error) {           // Ein Fehler in einer Ansicht darf die übrigen nicht verhindern.
      console.error(id, error);
      panel(id, "Ansicht unvollständig").body.append(block("p", "", "Beim Aufbau dieser Ansicht ist ein Fehler aufgetreten."));
    }
  }
  return true;
}

/* One view at a time, addressed by the hash. Old bookmarks keep working. */
function route() {
  const old = {markt: "etc", trading: "etc", decision: "etc"}, wanted = location.hash.slice(1);
  const views = [...document.querySelectorAll(".view")], id = old[wanted] ?? wanted, active = views.find(v => v.id === id && !v.dataset.empty) ?? views[0];
  views.forEach(view => { view.hidden = view !== active; });
  document.querySelectorAll("nav a").forEach(link => link.getAttribute("href") === "#" + active.id ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current"));
  document.title = active.querySelector("h1").textContent + " · Cocoa Intelligence";
}
window.addEventListener("hashchange", () => { route(); window.scrollTo(0, 0); });
