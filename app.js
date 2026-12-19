"use strict";

const $ = id => document.getElementById(id);
const number = value => new Intl.NumberFormat("de-AT", {maximumFractionDigits: 2}).format(value);
const shown = value => value == null ? "—" : typeof value === "number" ? number(value) : String(value);

function element(tag, value) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = shown(value);
  return node;
}

function sourceLink(url, label = url) {
  const node = element("a", label);
  try {
    const target = new URL(url);
    if (target.protocol === "https:" && !target.username && !target.password) node.href = target.href;
  } catch { /* Leave an invalid link as plain text. */ }
  node.rel = "noopener noreferrer";
  return node;
}

function table(id, heads, rows, empty = "Keine freigegebenen Daten vorhanden.") {
  const host = typeof id === "string" ? $(id) : id;
  host.replaceChildren();
  if (!rows.length) {
    host.append(element("p", empty));
    return;
  }
  const wrap = element("div");
  wrap.className = "scroll";
  const content = element("table");
  const heading = content.createTHead().insertRow();
  heads.forEach(value => heading.append(element("th", value)));
  const body = content.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const value of row) {
      const cell = tr.insertCell();
      if (value instanceof Node) cell.append(value);
      else cell.textContent = shown(value);
    }
  }
  wrap.append(content);
  host.append(wrap);
}

const observers = new Map();

function chart(id, points, unit, bounds) {
  const host = typeof id === "string" ? $(id) : id;
  observers.get(host)?.disconnect();
  observers.delete(host);
  host.replaceChildren();
  if (!points.length) {
    host.append(element("p", "Keine Zeitreihe verfügbar."));
    return;
  }
  const canvas = element("canvas");
  const caption = element("p");
  const last = points.length - 1;
  let index = last;
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Diagramm. Mit Pfeiltasten durch Datenpunkte navigieren.");
  caption.className = "chart-caption";
  caption.setAttribute("aria-live", "polite");
  host.append(canvas, caption);
  const values = points.map(row => row[1]);
  const min = bounds?.[0] ?? Math.min(...values);
  const max = bounds?.[1] ?? Math.max(...values);
  const times = points.map(row => Date.parse(row[0]));
  const start = times[0];
  const duration = times[last] - start;

  function draw() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    const left = 52, right = width - 18, top = 14, bottom = height - 31;
    const x = i => duration > 0 ? left + (times[i] - start) / duration * (right - left) :
      last > 0 ? left + i / last * (right - left) : right;
    const y = value => max === min ? (top + bottom) / 2 :
      bottom - (value - min) / (max - min) * (bottom - top);
    ctx.font = "11px system-ui";
    ctx.fillStyle = "#aec3ba";
    for (const tick of new Set([min, (min + max) / 2, max])) {
      ctx.strokeStyle = "#314246";
      ctx.beginPath(); ctx.moveTo(left, y(tick)); ctx.lineTo(right, y(tick)); ctx.stroke();
      ctx.fillText(number(tick), 5, y(tick) + 3);
    }
    ctx.fillText(points[0][0].slice(0, 10), left, height - 10);
    if (last > 0 && width > 220) ctx.fillText(points[last][0].slice(0, 10), right - 64, height - 10);
    ctx.strokeStyle = "#9ae5b6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    points.forEach((point, i) => i ? ctx.lineTo(x(i), y(point[1])) : ctx.moveTo(x(i), y(point[1])));
    ctx.stroke();
    ctx.fillStyle = "#f3cb82";
    ctx.beginPath(); ctx.arc(x(index), y(points[index][1]), 4, 0, 2 * Math.PI); ctx.fill();
    caption.textContent = points[index][0].slice(0, 10) + " · " + number(points[index][1]) + " " + unit;
  }

  canvas.addEventListener("pointermove", event => {
    const fraction = Math.max(0, Math.min(1, (event.offsetX - 52) / (canvas.clientWidth - 70)));
    const time = start + fraction * duration;
    index = duration > 0 ? times.reduce((best, value, i) =>
      Math.abs(time - value) < Math.abs(time - times[best]) ? i : best, 0) : Math.round(fraction * last);
    draw();
  });
  canvas.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    index = Math.max(0, Math.min(last, index + (event.key === "ArrowRight" ? 1 : -1)));
    draw();
  });
  const observer = new ResizeObserver(draw);
  observers.set(host, observer);
  observer.observe(canvas);
  draw();
}

function forecasts(result) {
  return Object.entries(result || {}).map(([label, row]) =>
    [label, row.target, row.median, row.low80 == null ? row.status : number(row.low80) + " bis " + number(row.high80)]);
}

function dashboard(report, history) {
  $("freshness").textContent = "Lauf " + new Intl.DateTimeFormat("de-AT", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Vienna",
  }).format(new Date(report.timestamp)) + " (Wien)";
  $("risk").textContent = shown(report.risk);
  $("coverage").textContent = number(100 * report.coverage) + " % Datenabdeckung";
  $("count").textContent = Object.values(report.contracts).filter(item => item.active).length;
  $("price").textContent = shown(report.curve[0]?.[1]);
  if (report.curve.length) $("nearest").textContent = report.curve[0][2] + " · GBP/t · " + report.curve[0][3];

  const contracts = Object.entries(report.contracts).sort((a, b) => a[1].expiry.localeCompare(b[1].expiry));
  const select = $("contract");
  if (contracts.length) {
    select.disabled = false;
    select.replaceChildren(...contracts.map(([name, row]) => {
      const option = element("option", name + (row.active ? "" : " · abgelaufen"));
      option.value = name;
      return option;
    }));
    select.value = contracts.find(([, row]) => row.active)?.[0] ?? contracts[0][0];
  }
  table("market-table", ["Kontrakt", "Fälligkeit", "GBP/t", "Settlement vom", "7 Tage %", "Status"],
    contracts.map(([name, row]) => [name, row.expiry, row.last_settlement, row.as_of, row.week_pct, row.status]));
  chart("curve", report.curve, "GBP/t");
  function marketDetails() {
    const row = report.contracts[select.value];
    chart("prices", row?.settlements.slice(-252) ?? [], "GBP/t");
    table("forecasts", ["Horizont", "Zieltermin", "Median GBP/t", "80-%-Modellintervall GBP/t"],
      forecasts(row?.horizons), "Für diese Auswahl liegen keine Prognosen vor.");
    const results = Object.entries(row?.backtest ?? {}).flatMap(([label, result]) => {
      return result.n ? ["Modell 60", "Referenz 252"].map(model => [label, model, result.n,
        result[model]["MAE GBP/t"], number(result[model].Trefferquote * 100) + " %", result[model].Intervallscore]) :
        [[label, "—", 0, "—", "—", "—"]];
    });
    table("backtest", ["Horizont", "Modell", "N", "MAE GBP/t", "Abdeckung", "Intervallscore"], results);
    table("seasonality", ["Kalendermonat", "N", "Mittlere Log-Rendite %", "Volatilität %"],
      (row?.seasonality ?? []).map(item => [item.month, item.n, item.mean_pct, item.vol_pct]));
    const archived = history.slice(-20).reverse().flatMap(snapshot => {
      const old = snapshot.forecasts?.[select.value];
      return forecasts(old?.horizons).filter(item => item[2] != null).map(item => [snapshot.timestamp.slice(0, 16), ...item]);
    });
    table("archive", ["Erstellt (UTC)", "Horizont", "Zieltermin", "Median GBP/t", "Modellintervall"], archived);
  }
  select.addEventListener("change", marketDetails);
  marketDetails();

  chart("risk-chart", history.filter(row => row.risk != null).slice(-1000).map(row => [row.timestamp, row.risk]), "Punkte", [0, 100]);
  table("factors", ["Faktor", "Stand", "Score", "Einordnung"], Object.entries(report.factors).map(
    ([name, row]) => [name, row.as_of, row.score, row.reason]));
  table("changes", ["Indexlauf", "Faktor", "Vorher", "Nachher", "Grund"], history.slice(-8).reverse().flatMap(row =>
    Object.entries(row.changes ?? {}).map(([factor, change]) =>
      [row.timestamp.slice(0, 10), factor, change.vorher, change.nachher, change.grund])));
  for (const [label, values] of Object.entries(report.scenarios)) {
    const list = element("ul");
    for (const value of values) list.append(element("li", value));
    $("scenarios").append(element("h3", label), list);
  }
  $("weights").append(element("p", Object.entries(report.climate_weights).map(
    ([name, weight]) => name + " " + number(weight * 100) + " %").join(" · ")));
  table("weather", ["Region", "Datenstand", "Tage", "Regen mm", "Trockentage", "Hitzetage", "Wurzelfeuchte", "Score", "CHIRPS Monatsanomalie"],
    Object.entries(report.weather).map(([name, row]) =>
      [name, row.as_of, row.days, row.rain_mm, row.dry_days, row.hot_days, row.root_wetness, row.score,
        row.chirps ? number(row.chirps.anomaly_pct) + " % · " + row.chirps.as_of.slice(0, 7) +
          (row.chirps.stale ? " · veraltet" : "") : "—"]));
  table("ocean", ["Indikator", "Stand", "Wert", "Einheit", "Aktualität"], Object.entries(report.ocean).map(
    ([name, row]) => row.observations ? [row.series, row.observations[0].as_of, row.observations[0].value,
      row.observations[0].unit, "Aktuell"] : [name, row.as_of, row.value, row.unit, row.stale ? "Veraltet" : "Aktuell"]));
  const metrics = {stocks: "Lagerbestände", harvest: "Ernteerwartungen", balance: "Angebotsbilanz",
    grindings: "Verarbeitung", arrivals: "Hafenanlieferungen", premium: "Physische Prämien",
    pod_count: "Pod Counts", disease: "Krankheiten", climate_outlook: "Klimaausblick"};
  for (const [key, label] of Object.entries(metrics)) {
    const host = element("div");
    $("metrics").append(element("h3", label), host);
    const rows = report.metrics[key] ?? [];
    const latest = new Map(rows.map(row => [row.series, row]));
    table(host, ["Reihe", "Stand", "Wert", "Einheit", "Quelle"], [...latest.values()].map(
      row => [row.series, row.as_of, row.value, row.unit, sourceLink(row.source, "Quelle")]));
    for (const [series, row] of latest) {
      const values = rows.filter(item => item.series === series);
      if (values.length < 2) continue;
      const plot = element("div");
      $("metrics").append(element("h4", series), plot);
      chart(plot, values.map(item => [item.as_of, item.value]), row.unit);
    }
  }
  table("news", ["Datum", "Titel", "Einordnung"], report.news.map(row =>
    [row.date, sourceLink(row.source, row.title), row.note]));
  if (report.ai) $("ai").append(element("h3", "KI-Analyse"), element("p", report.ai));
  table("status", ["Komponente", "Status"], Object.entries(report.status).map(
    ([name, value]) => [name, typeof value === "object" ? JSON.stringify(value) : value]));
  for (const url of report.sources) {
    const li = element("li");
    li.append(sourceLink(url));
    $("sources").append(li);
  }
}

async function load(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url + " " + response.status);
  return response.json();
}

Promise.all([load("report.json"), load("history.json")]).then(([report, history]) =>
  dashboard(report, history)).catch(() => {
  $("freshness").textContent = "Dashboarddaten konnten nicht geladen werden.";
});
