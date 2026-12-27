"use strict";

/* SVG charts without a library. Every chart has one axis, a tooltip for pointer and keyboard and a table view.
   Values and names reach the page as text nodes only. */

const COLORS = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"];
const INK = {text: "#edf5ee", mid: "#aec3ba", grid: "#344741", surface: "#192623"};
const DAY = 86400000;

/* Creating a formatter is slow, using it is not. One per number of decimals is enough. */
const formats = [];

function de(value, digits = 0, sign = false) {
  if (value == null || !Number.isFinite(value)) return "–";
  const text = (formats[digits] ??= new Intl.NumberFormat("de-DE", {minimumFractionDigits: digits, maximumFractionDigits: digits})).format(Math.abs(value));
  const zero = !/[1-9]/.test(text);
  return (value < 0 && !zero ? "−" : sign && !zero ? "+" : "") + text;
}

const chance = value => value == null ? "–" : value < 1 ? "<1 %" : value > 99 ? ">99 %" : de(value) + " %";
const instant = day => typeof day === "number" ? day : Date.parse(day.length === 4 ? day + "-07-01" : day.length === 7 ? day + "-15" : day);
const MONTH = ["Jan.", "Feb.", "März", "April", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."];

function when(day, grain = "day") {
  if (day == null) return "–";
  const [year, month, date] = day.slice(0, 10).split("-");
  return !month ? year : grain === "month" || !date ? MONTH[month - 1] + " " + year : date + "." + month + "." + year;
}

function svg(tag, attributes = {}, text) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function block(tag, name, ...children) {
  const node = document.createElement(tag);
  if (name) node.className = name;
  node.append(...children.filter(child => child != null));
  return node;
}

function steps(min, max, count, sizes = [1, 2, 2.5, 5, 10]) {
  const raw = (max - min || 1) / count, power = 10 ** Math.floor(Math.log10(raw));
  const step = sizes.find(s => s * power >= raw * .999) * power, list = [];
  for (let value = Math.ceil(min / step - 1e-9) * step; value <= max + step * 1e-6; value += step) list.push(+value.toFixed(10));
  return {list, digits: Math.max(0, -Math.floor(Math.log10(step) + 1e-9) + (step / power === 2.5 ? 1 : 0))};
}

/* Calendar ticks: full years for long ranges, months below. */
function calendarTicks(from, to, width) {
  const months = (to - from) / DAY / 30.44, room = Math.max(3, Math.floor(width / 58));
  const step = [1, 2, 3, 6, 12, 24, 60, 120, 240].find(s => months / s <= room) ?? 240;
  const first = new Date(from), list = [];
  let index = Math.ceil((first.getUTCFullYear() * 12 + first.getUTCMonth()) / step) * step;
  for (;; index += step) {
    const year = Math.floor(index / 12), month = index % 12, at = Date.UTC(year, month, 1);
    if (at > to) return list;
    if (at >= from) list.push([at, step >= 12 ? String(year) : String(month + 1).padStart(2, "0") + "/" + String(year).slice(2)]);
  }
}

/* Interaction shared by all plots. build(width, height) returns {root, stops, top, bottom}. */
function frame(host, height, name, build) {
  const tip = block("div", "tip"), box = block("div", "plot", tip);
  let plot = null, cursor = null, width = 0, current = null;
  tip.hidden = true;
  box.style.height = height + "px";
  box.tabIndex = 0;
  box.setAttribute("role", "group");
  box.setAttribute("aria-label", name + ". Diagramm, Werte mit den Pfeiltasten ablesen.");
  tip.setAttribute("aria-live", "polite");
  host.append(box);

  function hide() {
    tip.hidden = true;
    cursor?.replaceChildren();
    current = null;
  }
  function show(index) {
    if (!plot?.stops.length) return;
    current = Math.max(0, Math.min(plot.stops.length - 1, index));
    const stop = plot.stops[current];
    cursor.replaceChildren(svg("line", {x1: stop.x, x2: stop.x, y1: plot.top, y2: plot.bottom, stroke: INK.mid, "stroke-width": 1}),
      ...stop.marks.map(([y, color]) => svg("circle", {cx: stop.x, cy: y, r: 4.5, fill: color, stroke: INK.surface, "stroke-width": 2})));
    tip.replaceChildren(block("b", "", stop.title), ...stop.rows.map(([color, label, value]) => {
      const swatch = block("i");
      if (color) swatch.style.background = color;
      return block("p", "", swatch, block("strong", "", value), block("span", "", label));
    }));
    tip.hidden = false;
    const left = stop.x + 14 + tip.offsetWidth > width ? stop.x - 14 - tip.offsetWidth : stop.x + 14;
    tip.style.left = Math.max(0, Math.min(left, width - tip.offsetWidth)) + "px";
  }
  new ResizeObserver(([entry]) => {
    const next = Math.round(entry.contentRect.width);
    if (!next || next === width) return;
    width = next;
    plot = build(width, height);
    cursor = svg("g");
    plot.root.append(cursor);
    box.replaceChildren(plot.root, tip);
    hide();
  }).observe(box);
  box.addEventListener("pointermove", event => {
    const x = event.clientX - box.getBoundingClientRect().left;
    let best = 0;
    plot?.stops.forEach((stop, i) => { if (Math.abs(stop.x - x) < Math.abs(plot.stops[best].x - x)) best = i; });
    show(best);
  });
  box.addEventListener("pointerleave", hide);
  box.addEventListener("blur", hide);
  box.addEventListener("focus", () => { if (box.matches(":focus-visible")) show(plot?.stops.length - 1); });
  box.addEventListener("keydown", event => {
    const last = plot?.stops.length - 1, at = current ?? last;
    const next = {ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last}[event.key];
    if (event.key === "Escape") return hide();
    if (next === undefined) return;
    event.preventDefault();
    show(next);
  });
  return box;
}

/* Axes and grid. Returns the drawing surface with its scales. */
function canvas(width, height, {low, high, unit, digits, right = 14, from, to, ticks}) {
  const marks = steps(low, high, height > 300 ? 7 : height > 220 ? 5 : 4), shown = Math.max(marks.digits, digits > 1 ? 1 : 0);
  const left = Math.max(...marks.list.map(v => de(v, shown).length)) * 7 + 12, top = unit ? 24 : 10, bottom = height - 24;
  const root = svg("svg", {width, height, viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true"});
  const y = value => bottom - (value - low) / (high - low || 1) * (bottom - top);
  const x = value => left + (value - from) / (to - from || 1) * (width - right - left);
  if (unit) root.append(svg("text", {x: 0, y: 11, class: "axis"}, unit));
  for (const value of marks.list) {
    root.append(svg("line", {x1: left, x2: width - right, y1: y(value), y2: y(value), stroke: INK.grid, "stroke-width": 1}),
      svg("text", {x: left - 8, y: y(value) + 4, class: "axis", "text-anchor": "end"}, de(value, shown)));
  }
  for (const [at, text] of ticks?.(from, to, width - right - left) ?? []) {
    root.append(svg("text", {x: Math.min(Math.max(x(at), left + 10), width - 16), y: height - 6, class: "axis", "text-anchor": "middle"}, text));
  }
  return {root, x, y, left, top, bottom, right: width - right};
}

/* Dashed line with its name where the data leave most room. points are pixel positions already drawn. */
function reference(view, {value, name}, digits, points = []) {
  const y = view.y(value), text = name + " " + de(value, digits), wide = text.length * 6.3;
  if (y < view.top - 1 || y > view.bottom + 1) return;
  let best = [-1, view.left + 4, -5];
  for (let x = view.left + 4; x + wide < view.right; x += 16) for (const shift of [-5, 14]) {
    const near = points.filter(p => p && p[0] > x - 5 && p[0] < x + wide + 5).map(p => Math.abs(p[1] - (y + shift - 4)));
    const room = Math.min(60, ...near);
    if (room > best[0] + 2) best = [room, x, shift];
  }
  view.root.append(svg("line", {x1: view.left, x2: view.right, y1: y, y2: y, stroke: INK.mid, "stroke-width": 1.5, "stroke-dasharray": "5 4"}),
    svg("text", {x: best[1], y: y + best[2], class: "axis halo"}, text));
}

function legend(host, entries) {
  if (entries.length < 2) return;
  host.append(block("div", "legend", ...entries.map(({name, color, area}) => {
    const swatch = block("i", area ? "area" : "");
    swatch.style.background = color;
    return block("span", "", swatch, name);
  })));
}

function tableView(host, heads, rows, title = "Werte als Tabelle") {
  const body = block("div"), box = block("details", "data", block("summary", "", title), body);
  box.addEventListener("toggle", () => { if (box.open && !body.children.length) table(body, heads, rows()); });
  host.append(box);
  return box;
}

const pathOf = points => {
  let open = false;
  return points.map(point => {
    if (!point) { open = false; return ""; }
    const command = (open ? "L" : "M") + point[0].toFixed(1) + " " + point[1].toFixed(1);
    open = true;
    return command;
  }).join("");
};

/* Lines over time or over a numeric axis.
   series: [{name, points: [[day, value]], color}], refs: [{value, name}], numeric: number => text for a non-calendar axis. */
function lineChart(host, {series, unit = "", digits = 0, refs = [], height = 250, grain = "day", zero = false, low, high, numeric, name = "Verlauf", list = true}) {
  host.replaceChildren();
  const colored = series.map((s, i) => ({...s, color: s.color ?? COLORS[i], known: new Map(s.points)})).filter(s => s.points.some(p => p[1] != null));
  if (!colored.length) { host.append(block("p", "", "Keine Zeitreihe verfügbar.")); return; }
  const days = [...new Set(colored.flatMap(s => s.points.map(p => p[0])))].sort((a, b) => instant(a) - instant(b));
  const values = colored.flatMap(s => s.points.map(p => p[1])).filter(v => v != null);
  legend(host, colored);
  const text = numeric ?? (day => when(day, grain)), close = refs.filter(r => r.always).map(r => r.value);
  let min = low ?? Math.min(...values, ...close), max = high ?? Math.max(...values, ...close);
  if (zero) { min = Math.min(0, min); max = Math.max(0, max); }
  const pad = (max - min || Math.abs(max) || 1) * .05;
  if (low == null && !(zero && min === 0)) min -= pad;
  if (high == null && !(zero && max === 0)) max += pad;
  frame(host, height, name, (width, tall) => {
    const direct = colored.length > 1 && colored.length <= 4 && width > 560;
    const right = direct ? Math.max(...colored.map(s => s.name.length)) * 6.4 + 18 : 14;
    const from = instant(days[0]), to = instant(days.at(-1));
    const view = canvas(width, tall, {low: min, high: max, unit, digits, right, from, to,
      ticks: numeric ? (a, b) => steps(a, b, Math.min(12, width / 70), [1, 2, 3, 5, 10]).list.map(v => [v, numeric(v, true)]) : calendarTicks});
    const ends = [], drawn = [];
    for (const s of colored) {
      const points = s.points.map(([day, value]) => value == null ? null : [view.x(instant(day)), view.y(value)]);
      view.root.append(svg("path", {d: pathOf(points), fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round"}));
      const last = points.filter(Boolean).at(-1);
      drawn.push(...points);
      view.root.append(svg("circle", {cx: last[0], cy: last[1], r: 4, fill: s.color, stroke: INK.surface, "stroke-width": 2}));
      ends.push({y: last[1], name: s.name});
    }
    refs.forEach(ref => reference(view, ref, digits, drawn));
    if (direct) {
      ends.sort((a, b) => a.y - b.y).forEach((end, i) => { if (i) end.y = Math.max(end.y, ends[i - 1].y + 14); });
      const over = ends.at(-1).y - view.bottom;
      ends.forEach(end => view.root.append(svg("text", {x: view.right + 9, y: end.y - Math.max(0, over) + 4, class: "axis name"}, end.name)));
    }
    return {root: view.root, top: view.top, bottom: view.bottom, stops: days.map(day => ({x: view.x(instant(day)), title: text(day),
      marks: colored.filter(s => s.known.get(day) != null).map(s => [view.y(s.known.get(day)), s.color]),
      rows: colored.filter(s => s.known.has(day)).map(s => [s.color, s.name, de(s.known.get(day), digits) + (unit && s.known.get(day) != null ? " " + unit : "")])}))};
  });
  if (list) tableView(host, [numeric ? "Wert" : "Datum", ...colored.map(s => s.name + (unit ? ", " + unit : ""))],
    () => days.slice().reverse().slice(0, 400).map(day => [text(day), ...colored.map(s => de(s.known.get(day), digits))]));
}

/* One series of columns. Negative values hang below the zero line. */
function columnChart(host, {rows, unit = "", digits = 0, height = 240, name = "Verlauf", series = "Wert", color = COLORS[0], refs = [], list = true}) {
  host.replaceChildren();
  if (!rows.length) { host.append(block("p", "", "Keine Werte verfügbar.")); return; }
  const values = rows.map(r => r[1]).filter(v => v != null);
  const min = Math.min(0, ...values), max = Math.max(0, ...values, ...refs.map(r => r.value)), pad = (max - min) * .06;
  frame(host, height, name, (width, tall) => {
    const view = canvas(width, tall, {low: min < 0 ? min - pad : 0, high: max + pad, unit, digits, from: 0, to: 1});
    const slot = (view.right - view.left) / rows.length, wide = Math.max(1, Math.min(24, slot - 2)), base = view.y(0);
    const every = Math.ceil(rows.length / Math.max(2, Math.floor((view.right - view.left) / 62)));
    const stops = rows.map(([label, value], i) => {
      const middle = view.left + slot * (i + .5), end = view.y(value ?? 0), size = Math.abs(end - base), round = Math.min(4, wide / 2, size), dir = end <= base ? 1 : -1;
      if (value != null && size > 0) view.root.append(svg("path", {fill: color, d: `M${middle - wide / 2} ${base}V${end + dir * round}Q${middle - wide / 2} ${end} ${middle - wide / 2 + round} ${end}`
        + `H${middle + wide / 2 - round}Q${middle + wide / 2} ${end} ${middle + wide / 2} ${end + dir * round}V${base}Z`}));
      if ((rows.length - 1 - i) % every === 0) view.root.append(svg("text", {x: Math.min(middle, width - 18), y: tall - 6, class: "axis", "text-anchor": "middle"}, label));
      return {x: middle, title: label, marks: [], rows: [[color, series, de(value, digits) + (unit ? " " + unit : "")]]};
    });
    if (min < 0) view.root.append(svg("line", {x1: view.left, x2: view.right, y1: base, y2: base, stroke: INK.mid, "stroke-width": 1}));
    refs.forEach(ref => reference(view, ref, digits));
    return {root: view.root, top: view.top, bottom: view.bottom, stops};
  });
  if (list) tableView(host, ["Zeitraum", series + (unit ? ", " + unit : "")], () => rows.slice().reverse().map(([label, value]) => [label, de(value, digits)]));
}

/* Price history followed by forecast intervals. steps: [{name, day, q}], season: {name, from, to, q}. */
const BANDS = [["2.5", "97.5", .16, "95 %"], ["10", "90", .3, "80 %"], ["25", "75", .5, "50 %"]];

function fanChart(host, {history, base, steps: targets, season, unit, height = 330, grain = "day", name}) {
  host.replaceChildren();
  const color = COLORS[0], origin = instant(base[0]), tint = BANDS.map(([, , alpha]) => `rgba(51,140,237,${alpha + .12})`);
  legend(host, [{name: "Bisheriger Preis", color}, ...BANDS.map((b, i) => ({name: b[3] + "-Intervall", color: tint[i], area: true})).reverse()]);
  const max = Math.max(...history.map(p => p[1]), ...targets.map(t => t.q["97.5"]), season?.q["97.5"] ?? 0) * 1.05;
  frame(host, height, name, (width, tall) => {
    const view = canvas(width, tall, {low: 0, high: max, unit, digits: 0, from: instant(history[0][0]), to: instant(season?.to ?? targets.at(-1).day), ticks: calendarTicks});
    const knots = [[0, null], ...targets.map(t => [Math.sqrt(instant(t.day) - origin), t.q])];
    const at = (root, key) => {
      const i = Math.max(1, knots.findIndex(k => k[0] >= root - 1e-6)), [a, before] = knots[i - 1], [b, after] = knots[i];
      return (before?.[key] ?? base[1]) + (after[key] - (before?.[key] ?? base[1])) * (root - a) / (b - a || 1);
    };
    const grid = Array.from({length: 61}, (_, i) => knots.at(-1)[0] * i / 60);
    for (const [low, high, alpha] of BANDS) {
      const edge = key => grid.map(r => [view.x(origin + r * r), view.y(at(r, key))]);
      view.root.append(svg("path", {d: pathOf([...edge(high), ...edge(low).reverse()]) + "Z", fill: color, "fill-opacity": alpha}));
      if (season) {
        const left = view.x(instant(season.from)), right = view.x(instant(season.to));
        view.root.append(svg("rect", {x: left, width: right - left, y: view.y(season.q[high]), height: view.y(season.q[low]) - view.y(season.q[high]), fill: color, "fill-opacity": alpha}));
      }
    }
    const dash = {stroke: INK.text, "stroke-width": 1.5, "stroke-dasharray": "5 4"};
    view.root.append(svg("path", {d: pathOf(grid.map(r => [view.x(origin + r * r), view.y(at(r, "50"))])), fill: "none", ...dash}));
    view.root.append(svg("path", {d: pathOf(history.map(([day, value]) => [view.x(instant(day)), view.y(value)])), fill: "none", stroke: color, "stroke-width": 2, "stroke-linejoin": "round"}),
      svg("circle", {cx: view.x(origin), cy: view.y(base[1]), r: 4.5, fill: color, stroke: INK.surface, "stroke-width": 2}));
    if (season) {
      const left = view.x(instant(season.from)), right = view.x(instant(season.to)), y = view.y(season.q["50"]);
      view.root.append(svg("line", {x1: left, x2: right, y1: y, y2: y, ...dash}));
      if (right - left > 90) view.root.append(svg("text", {x: (left + right) / 2, y: Math.max(view.top + 9, view.y(season.q["97.5"]) - 6), class: "axis name", "text-anchor": "middle"}, width > 620 ? "Mittel der " + season.name : season.name.replace("Saison ", "")));
    }
    const forecast = (label, q, x) => ({x, title: label, marks: [[view.y(q["50"]), INK.text]], rows: [[null, "Median, Prognose", de(q["50"]) + " " + unit],
      ...BANDS.slice().reverse().map(([low, high, , text], i) => [tint[2 - i], text + "-Intervall", de(q[low]) + " bis " + de(q[high])])]});
    return {root: view.root, top: view.top, bottom: view.bottom, stops: [
      ...history.map(([day, value]) => ({x: view.x(instant(day)), title: when(day, grain), marks: [[view.y(value), color]], rows: [[color, "beobachtet", de(value) + " " + unit]]})),
      ...targets.map(t => forecast(t.name + " · " + when(t.day, grain), t.q, view.x(instant(t.day)))),
      ...(season ? [forecast(season.name, season.q, view.x((instant(season.from) + instant(season.to)) / 2))] : [])]};
  });
}

/* Horizontal bars with labels. rows: [{name, value, text, before, note, detail}] */
function barList(host, rows, {max = 100, color = COLORS[0], digits = 1, unit = ""} = {}) {
  const list = block("div", "bars");
  for (const row of rows) {
    const fill = block("i"), track = block("span", "track", fill);
    fill.style.width = Math.max(0, Math.min(100, 100 * (row.value ?? 0) / max)) + "%";
    fill.style.background = row.color ?? color;
    if (row.before != null) {
      const mark = block("u");
      mark.style.left = Math.max(0, Math.min(100, 100 * row.before / max)) + "%";
      track.append(mark);
    }
    const line = block("div", "bar", block("span", "name", row.name), track, block("b", "", row.text ?? de(row.value, digits) + unit));
    if (row.detail) {
      line.tabIndex = 0;
      line.append(block("span", "tip", row.detail));
    }
    if (row.note) line.append(block("small", "", row.note));
    list.append(line);
  }
  host.append(list);
  return list;
}

/* Bars around a zero line, for gains and losses against a reference. */
function gapList(host, rows, {max, digits = 1, unit = " %"} = {}) {
  const limit = max ?? Math.max(...rows.map(r => Math.abs(r.value ?? 0)), .1), list = block("div", "bars gaps");
  for (const row of rows) {
    const fill = block("i"), share = Math.min(50, 50 * Math.abs(row.value ?? 0) / limit);
    fill.style.width = share + "%";
    fill.style.left = (row.value < 0 ? 50 - share : 50) + "%";
    fill.className = row.value < 0 ? "minus" : "plus";
    list.append(block("div", "bar", block("span", "name", row.name), block("span", "track", fill), block("b", "", de(row.value, digits, true) + unit), row.note ? block("small", "", row.note) : null));
  }
  host.append(list);
}

/* Table with cells tinted by magnitude, one hue. rows: [[name, [value, text], …]] */
function heatTable(host, heads, rows, {low = 0, high = 100} = {}) {
  table(host, heads, rows.map(([name, ...cells]) => [name, ...cells.map(([value, text]) => {
    const node = block("span", "cell", text ?? de(value));
    if (value != null) node.style.background = `rgba(51,140,237,${(.06 + .54 * Math.max(0, Math.min(1, (value - low) / (high - low)))).toFixed(2)})`;
    return node;
  })]));
  host.querySelector("table")?.classList.add("heat");
}

/* Segmented control. options: [[key, label]] */
function choice(host, options, active, change, label) {
  const group = block("div", "switch");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", label);
  for (const [key, text] of options) {
    const button = block("button", "", text);
    button.type = "button";
    button.setAttribute("aria-pressed", key === active);
    button.addEventListener("click", () => {
      group.querySelectorAll("button").forEach(other => other.setAttribute("aria-pressed", other === button));
      change(key);
    });
    group.append(button);
  }
  host.append(group);
  change(active);
}

function picker(host, options, change, label) {
  const select = block("select", "", ...options.map(([key, text]) => {
    const option = block("option", "", text);
    option.value = key;
    return option;
  }));
  select.addEventListener("change", () => change(select.value));
  host.append(block("label", "", label + " ", select));
  change(select.value);
  return select;
}

const since = (points, years) => {
  if (!years) return points;
  const limit = instant(points.at(-1)[0]) - years * 365.25 * DAY;
  return points.filter(p => instant(p[0]) >= limit);
};
