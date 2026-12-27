function cropView(signal, key) {
  const data = signal?.stages;
  if (!data || !Object.keys(data).length) return;
  $("crop").hidden = false;
  const stages = $("stages");
  stages.replaceChildren();
  const fmt = v => number(+v.toFixed(1));
  const date = d => d.slice(8,10)+"."+d.slice(5,7)+".";
  const fields = [
    ["flower","Blüte","Tageshöchstwert"," °C","wärmer","kühler","Große Hitze kann dazu führen, dass weniger Blüten Früchte bilden."],
    ["pod","Schoten wachsen","Bodenfeuchte an den Wurzeln"," %","feuchter","trockener","Bei Wassermangel können sich die Schoten schlechter entwickeln."],
    ["harvest","Ernte und Trocknung","Regentage ab 1 mm","","mehr Regentage","weniger Regentage","Häufiger Regen erschwert das Trocknen der Bohnen."]
  ];
  fields.forEach(([id,title,label,unit,more,less,why], i) => {
    const v=data[id], card=element("section");
    card.append(element("small", (i+1)+" · "+title));
    if (v) {
      const size=id==="flower" ? number(+Math.abs(v.delta).toFixed(2)) : fmt(Math.abs(v.delta));
      const amount=id==="pod" ? " Prozentpunkte" : unit;
      const words=Math.abs(v.delta)<.05 ? "Wie im Mittel" : id==="harvest" ?
        size+" Regentage "+(v.delta>0?"mehr":"weniger") : size+amount+" "+(v.delta>0 ? more : less);
      card.append(element("strong", words), element("small", date(v.start)+" – "+date(v.end)),
        element("p",why), element("small",label+" · "+number(v.value)+unit+" statt "+number(v.normal)+unit+" im Mittel"));
    } else card.append(element("p","Zu wenige Wetterdaten"));
    stages.append(card);
  });
  const model=signal.horizons[key]?.crop, t=model?.test, all=model?.total;
  $("crop-detail").replaceChildren();
  if (!t || !all) {
    $("crop-result").textContent="Für diesen Zeitraum fehlen vergleichbare Prognosen.";
    return;
  }
  const diff = (a,b) => a===b ? "gleich viele Treffer" : Math.abs(a-b)+" Treffer "+(a>b?"mehr":"weniger");
  const clear=t.delta95[0]>0 && all.delta95[0]>0;
  $("crop-result").textContent=key+" · "+(clear ? "Hinweise auf bessere Treffer." : "Kein verlässlicher Vorteil für die Kursprognose.")+
    " Seit Januar 2026 gab es mit den drei Wetterwerten "+diff(t.hits,t.old)+
    ", im gesamten Test seit "+all.first.slice(0,4)+" "+diff(all.hits,all.old)+".";
  for (const [label,s] of [["Ab 2026",t],["Gesamter Test",all]]) {
    $("crop-detail").append(element("p",label+" · Mit den drei Wetterwerten lagen "+s.hits+" von "+s.n+
      " Prognosen richtig, ohne sie "+s.old+" von "+s.n+". 95-%-Intervall für den Unterschied: "+
      s.delta95.map(number).join(" bis ")+" Prozentpunkte."));
  }
  $("crop-detail").append(element("p","Die Zeiträume überschneiden sich. Enthält das Intervall null, kann der Unterschied Zufall sein. Die Wettervariante läuft zum Vergleich und verändert den angezeigten Kurs nicht."));
}

function trackRecord(signal, key) {
  const methods = signal?.benchmark, base = methods?.Nachfrage;
  $("track").hidden = !base;
  if (!base) return;
  const pct = (h,n) => n ? number(+(100*h/n).toFixed(1))+" %" : "—";
  const score = ([h,n]) => h+"/"+n;
  const fixed = methods["Immer fallend"].hits >= methods["Immer steigend"].hits ? "Immer fallend" : "Immer steigend";
  const diff = base.hits - methods[fixed].hits;
  $("track-line").textContent=key+" · Seit März 2024 traf das Richtungsmodell in "+base.hits+" von "+
    base.n+" Fällen die Richtung ("+pct(base.hits,base.n)+"). Das sind "+
    (diff ? Math.abs(diff)+" Treffer "+(diff>0?"mehr als":"weniger als") : "genauso viele Treffer wie")+
    " bei „"+fixed+"“.";
  const entries = Object.entries(methods);
  const years = Object.keys(base.years);
  const label = name => name==="Nachfrage" ? "Bisheriges Modell" : name;
  $("track-note").textContent="Alle Methoden wurden an denselben Starttagen vom "+base.first.split("-").reverse().join(".")+
    " bis "+base.last.split("-").reverse().join(".")+" verglichen. Die Testvarianten ändern die Hauptprognose nicht.";
  table("methods", ["Methode","Treffer","Quote","Aktuelle Richtung"], entries.map(([name,v])=>
    [label(name),score([v.hits,v.n]),pct(v.hits,v.n),name.startsWith("Immer ") ? "—" : v.direction]));
  table("splits", ["Methode",...years,"Bei Anstieg","Bei Rückgang","Ohne Überlappung"],
    entries.map(([name,v])=>[label(name),...years.map(y=>score(v.years[y])),
      score(v.by_direction.up),score(v.by_direction.down),score(v.independent)]));
  const f=signal.selective;
  $("filtered").textContent=f ? "Nur deutlichere Signale · "+score(f.selected)+" Treffer ("+
    pct(...f.selected)+"). Der Filter lässt "+f.skipped[1]+" Fälle aus. In den ausgewählten Fällen fiel der Kurs "+
    f.down[1]+" Mal. Das ist eine kleinere Stichprobe. Aktuell gibt der Filter "+
    (f.direction ? "„"+f.direction+"“ aus." : "keine Richtung an.") : "";
}

function overview(report, row) {
  const pretty = v => number(+v.toFixed(1));
  const signed = n => (n > 0 ? "+" : "") + pretty(n);
  const day = iso => iso.slice(8,10) + "." + iso.slice(5,7) + ".";
  const horizons = row?.signal?.horizons || {};
  if (row?.fresh && row.last_settlement && ["30 Tage","90 Tage"].every(key =>
      ["median","low80","high80","loss10"].every(field => Number.isFinite(row.horizons?.[key]?.[field])))) {
    $("decision").hidden = false;
    let horizon = 90;
    function updateView(n) {
      horizon = n;
      for (const v of [30,90]) $("d"+v).setAttribute("aria-pressed", String(v === n));
      const key = n + " Tage", h = row.horizons[key], s = horizons[key], price = row.last_settlement;
      const change = 100*(h.median/price-1);
      const conflicting = s && ((change>0 && s.direction==="fallend") || (change<0 && s.direction==="steigend"));
      cropView(row.signal, key);
      trackRecord(s, key);
      $("verdict").textContent = conflicting ? "Keine klare Kursrichtung" :
        !s ? "Richtung nicht geprüft" : s.test.hits/s.test.n <= .5 ? "Geringe Treffsicherheit" : "Modelle zeigen in dieselbe Richtung";
      $("reason").textContent = "Letzter Kurs " + number(price) + " €. Die Mitte der Simulationen liegt am " + day(h.target) +
        " bei " + number(h.median) + " € (" + signed(change) + " %)." + (s ? " Das zweite Modell erwartet " + (s.direction === "steigend" ? "steigende" : "fallende") +
        " Kurse und lag seit Januar 2026 in " + s.test.hits + " von " + s.test.n + " Fällen richtig." : "");
      const amount = $("amount").valueAsNumber;
      const valid = amount > 0 && amount <= 1e8;
      $("outcomes").replaceChildren();
      for (const [label, value, cls] of [["Ungünstig",h.low80,"loss"],["Mitte",h.median,""],["Günstig",h.high80,"gain"]]) {
        const part = element("div");
        const delta = element("strong", valid ? signed(amount*(value/price-1)) + " €" : "—");
        delta.className = cls;
        part.append(element("small", label), delta, element("span", "Kurs " + number(value) + " €"));
        $("outcomes").append(part);
      }
      $("range").style.setProperty("--zero", Math.max(0,Math.min(100,100*(price-h.low80)/(h.high80-h.low80||1)))+"%");
      $("range").style.setProperty("--median",100*(h.median-h.low80)/(h.high80-h.low80||1)+"%");
      $("odds").textContent = !valid ? "Bitte einen positiven Betrag bis 100 Mio. € eingeben." :
        h.loss10 == null ? "Referenzmodell ohne Pfadsimulation" :
        "In " + number(h.loss10) + " % der Simulationen beträgt der Verlust am Zieltag mindestens 10 % (" +
        pretty(amount*.1) + " €).";
    }
    $("d30").onclick=()=>updateView(30);
    $("d90").onclick=()=>updateView(90);
    $("amount").oninput=()=>updateView(horizon);
    updateView(90);
  }
  const short = report.outlook?.["14 Tage"]?.sites || {};
  const long = report.outlook?.["6 Wochen"]?.sites || {};
  const names = [...new Set([...Object.keys(short), ...Object.keys(long)])];
  const pick = $("site");
  pick.replaceChildren(...names.map(name=> {
    const option = element("option", name + (short[name]?.flags.length ? " ⚠" : ""));
    option.value = name;
    return option;
  }));
  pick.disabled = !names.length;
  const lines = names.map(name=>{
    const v = short[name] || {};
    return [name,v.past,v.rain,v.et,v.deficit,v.dry,v.hot,v.low,v.heat,v.rh,v.vpd,v.soil,v.root,v.gust,v.light];
  });
  table("places",["Standort","14 Tage zuvor mm","Regen mm","ET₀ mm","Regen − ET₀ mm","Trocken <1 mm","Hitze ≥34 °C","Min °C","Max °C","Feuchte %","VPD max kPa","Boden 9–27 cm m³/m³","Boden 27–81 cm m³/m³","Böen km/h","Strahlung MJ/m² pro Tag"],lines);
  function forecastSite(){
    const a=short[pick.value], w=long[pick.value];
    $("days").replaceChildren();
    $("weeks").replaceChildren();
    $("alert").textContent = !a ? "Keine aktuelle Tagesvorhersage." :
      (a.flags.length ? "Ab " + day(a.flags[0][0]) + " · " + a.flags[0][1] : "Keine Warnschwelle erreicht") +
      " · In 14 Tagen " + pretty(a.rain) + " mm Regen und " + a.hot + " Hitzetage. Wasserbilanz " + signed(a.deficit) + " mm.";
    if(a){
      const peak = Math.max(10,...a.daily.map(d=>d[1]));
      for(const [stamp, rain, heat] of a.daily){
        const cell=element("div");
        cell.className=heat>=34 ? "hot":"";
        const bar=element("i");
        bar.style.height=Math.max(1,40*rain/peak)+"px";
        const box=element("div");
        box.append(bar);
        cell.append(element("b", Math.round(heat)+"°"),box,element("span",pretty(rain)),element("small",day(stamp)));
        $("days").append(cell);
      }
      $("weeks").append(element("small","Tageshöchstwert in °C · Regen in mm. Orange ab 34 °C."));
    }
    if(w){
      $("weeks").append(element("h3","Wochenabweichung vom Klimamittel"));
      const cards=element("div");
      cards.className="weekgrid";
      for(const [stamp,temp,rain] of w){
        const tile=element("div");
        tile.append(element("small","Ab "+day(stamp)),element("b",signed(temp)+" °C"),element("span",signed(rain)+" mm"));
        cards.append(tile);
      }
      $("weeks").append(cards);
    } else $("weeks").append(element("p","Keine Wochenprognose verfügbar."));
  }
  pick.onchange=forecastSite;
  forecastSite();
  const cot = report.ocean.CFTC?.observations || [];
  if(cot.length){
    const c=cot[0];
    $("cot").append(element("p",(report.status.CFTC?.includes("Zwischenspeicher") ? "Gespeicherter Stand · " : "") + "Fonds am " + when(c.as_of) + " · " + number(Math.abs(c.value)) +
      (c.value < 0 ? " Kontrakte netto short" : " Kontrakte netto long") +
      ". Positionen laut CFTC, keine Futures-Kurse."));
    for (const [key, s] of Object.entries(horizons)) if (s.cot) {
      $("cot").append(element("p", key + " · Mit Positionierung " + s.cot.direction + " · " +
        s.cot.hits + "/" + s.cot.n + " Treffer gegenüber " + s.test.hits + "/" + s.test.n +
        " ohne Positionen. Nur Vergleich, angenommener Meldeabstand 10 Tage."));
    }
    chart("cotChart",cot.slice(0,26).reverse().map(v=>[v.as_of,v.value]),"Kontrakte");
  } else $("cot").textContent="Keine aktuellen Positionsdaten.";
}

function insights(row) {
  if (row.signal) {
    const root = $("signals");
    const grid = element("div");
    grid.className = "columns";
    root.append(element("h3", "Richtung · experimenteller Vergleich mit v4"), grid);
    for (const [label, result] of Object.entries(row.signal.horizons)) {
      const tile = element("section");
      tile.className = "signal";
      const t = result.test;
      tile.append(element("small", label + " · ab Januar 2026"),
        element("h2", result.direction === "steigend" ? "↗ Steigend" : "↘ Fallend"));
      for (const [model, hits] of [["v4", t.old], ["Neu", t.hits]]) {
        const line = element("div");
        const bar = element("progress");
        bar.max = t.n;
        bar.value = hits;
        bar.setAttribute("aria-label", label + " " + model);
        line.append(element("span", model), bar, element("span", hits + "/" + t.n + " · " +
          number(+(100 * hits / t.n).toFixed(1)) + " %"));
        tile.append(line);
      }
      tile.append(element("small", "95-%-Intervall der Differenz · " + t.delta95.map(number).join(" bis ") + " Prozentpunkte"));
      const wx = result.weather;
      if (wx?.test) {
        const w = wx.test;
        const pp = (100 * (w.hits-w.old) / w.n).toFixed(1);
        tile.append(element("h3", "Zusatztest mit Wetterprognosen"),
          element("p", w.hits + "/" + w.n + " richtig gegenüber " + w.old + "/" + w.n +
            " ohne JMA · " + (pp > 0 ? "+" : "") + number(+pp) + " Prozentpunkte"),
          element("small", "95-%-Intervall · " + w.delta95.map(number).join(" bis ") +
            " Prozentpunkte. Aktuelle Testvariante: " + (wx.direction || "nicht verfügbar") + "."));
      } else tile.append(element("small", "Zu wenige vollständige Wetterprognosen für den Vergleich."));
      grid.append(tile);
    }
    root.append(element("p", "Eigenständiges Richtungssignal mit regionaler Verarbeitung. Kein gesicherter Vorteil. Die EUR-Mediane und Intervalle stammen weiter aus v4."));
    const credit = element("small", "Wettervergleich · " + (row.signal.jma_days || 0) +
      " Tage mit archivierten Vorhersagen für Ghana und Côte d’Ivoire. Regen und Tageshöchstwerte für die fünf Folgetage, je sieben Tage im Voraus prognostiziert. JMA GSM via ");
    credit.append(sourceLink("https://open-meteo.com/en/docs/previous-runs-api", "Open-Meteo ↗"),
      " · ", sourceLink("https://creativecommons.org/licenses/by/4.0/", "CC BY 4.0"));
    root.append(credit);
    const details = element("details");
    details.append(element("summary", "Regionale Daten und Berichtsstände"));
    for (const [name, info] of Object.entries(row.signal.sources)) {
      const line = element("p");
      line.append(sourceLink(info.url, name + " ↗"), " · " + when(info.date) + " · " + number(info.value) +
        (name === "ENSO" ? " % El Niño im dritten Saisonfenster" : name === "Anlieferungen" ? " % zur Vorjahreswoche" : " % zum Vorjahr"));
      details.append(line);
    }
    details.append(element("small", "ECA, CAA und NCA melden Verarbeitung. Fehlende oder veraltete Werte werden im Modell neutral ersetzt. Hafenmeldungen und ENSO dienen der Einordnung."));
    for (const [date, name, text, url] of row.signal.notes ?? []) {
      const line = element("p");
      line.append(sourceLink(url, name + " · " + when(date)), " · " + text);
      details.append(line);
    }
    root.append(details);
  }
  const values = Object.entries(row.horizons).filter(([, h]) => h.median != null);
  const max = Math.max(...values.map(([, h]) => h.high80));
  const min = Math.min(...values.map(([, h]) => h.low80));
  const position = v => (v - min) / (max - min || 1) * 100 + "%";
  for (const [label, h] of values) {
    const card = element("div");
    card.className = "band";
    const top = element("div");
    const pct = 100 * (h.median / row.last_settlement - 1);
    const change = element("b", (pct > 0 ? "+" : "") + number(+pct.toFixed(1)) + " %");
    change.className = pct < 0 ? "loss" : "gain";
    top.append(element("span", label), element("strong", number(h.median) + " €"), change);
    const track = element("div");
    track.className = "track";
    const line = element("i"), dot = element("b");
    line.style.left = position(h.low80);
    line.style.right = "calc(100% - " + position(h.high80) + ")";
    dot.style.left = position(h.median);
    track.append(line, dot);
    card.append(top, track, element("small", number(h.low80) + " – " + number(h.high80) + " €"));
    $("bands").append(card);
  }
  if (!values.length) $("bands").textContent = row.status;
  const w = row.balance;
  if (w) {
    const group = element("div");
    group.className = "cards volumes";
    ["Welternte", "Verarbeitung · Nachfrage", "Endbestände"].forEach((label, i) => {
      const tile = element("section");
      const delta = w.changes[i];
      tile.append(element("small", label), element("strong", number(w.volumes[i]/1000) + " Mio. t"),
        element("span", (delta > 0 ? "+" : "") + number(delta) + " % zum Vorjahr"));
      group.append(tile);
    });
    $("world").append(element("h3", "ICCO · Weltbilanz " + w.season), group,
      sourceLink(w.source, "Schätzung vom " + when(w.published) + " ↗"));
  }
  const scores = Object.entries(row.backtest || {}).filter(([, r]) => r.Kalibriert);
  if (scores.length) {
    const group = element("div");
    group.className = "score-grid";
    for (const [label, r] of scores) {
      const now = r.Kalibriert["MAE EUR"], old = r["Weltbilanz v3"]["MAE EUR"];
      const tile = element("div");
      const delta = element("b", (now > old ? "+" : "") + number(now-old) + " €");
      delta.className = now > old ? "loss" : "gain";
      tile.append(element("small", label + " · n = " + r.n), element("p", number(old) + " → " + number(now)), delta);
      tile.append(element("p", "95 % · " + r.Kalibriert.delta95.map(number).join(" bis ") + " €"));
      group.append(tile);
    }
    $("comparison").append(element("p", "Feste Gewichte → empirische Gewichte. Ein kleinerer Fehler ist besser. Enthält das 95-%-Intervall der Differenz die Null, ist der Vorteil unsicher."), group);
  }
  if (row.calibration) {
    const c = row.calibration;
    $("model-note").append(element("p", "Ridge-Regression · " + c.n + " Trainingsfenster bis " + when(c.through) +
      ". Tagesimpuls in Basispunkten je Standardabweichung vor Hebel, EUR/USD separat. " +
      c.labels.map((v,i) => v + " " + number(c.weights[i]*10000)).join(" · ")));
  }
}

"use strict";

const $ = id => document.getElementById(id);
const decimal = new Intl.NumberFormat("de-DE", {maximumFractionDigits: 3});
const number = value => decimal.format(value).replace("-", "−");
const shown = value => value == null ? "—" : typeof value === "number" ? number(value) :
  /^\d{4}-\d\d-\d\d$/.test(value) ? when(value) : String(value);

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
      if (cell.textContent.length > 40) cell.className = "text";
    }
  }
  // Zahlenspalten rechtsbündig, damit Stellen untereinander stehen.
  heads.forEach((_, column) => {
    const cells = [...body.rows].map(row => row.cells[column]).filter(Boolean);
    if (!column || !cells.some(cell => /\d/.test(cell.textContent)) || !cells.every(cell => /^((€ )?[<>+−-]?\d|[–—])/.test(cell.textContent))) return;
    [heading.cells[column], ...cells].forEach(cell => cell.classList.add("num"));
  });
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
    ctx.fillText(when(points[0][0]), left, height - 10);
    if (last > 0 && width > 220) ctx.fillText(when(points[last][0]), right - 64, height - 10);
    ctx.strokeStyle = "#9ae5b6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    points.forEach((point, i) => i ? ctx.lineTo(x(i), y(point[1])) : ctx.moveTo(x(i), y(point[1])));
    ctx.stroke();
    ctx.fillStyle = "#f3cb82";
    ctx.beginPath(); ctx.arc(x(index), y(points[index][1]), 4, 0, 2 * Math.PI); ctx.fill();
    caption.textContent = when(points[index][0]) + " · " + number(points[index][1]) + " " + unit;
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

function tradeView(row) {
  const {trading:t, rally} = row.signal || {};
  const euro = v => v.toLocaleString("de-AT",{style:"currency",currency:"EUR"});
  const pct = v => (v>0?"+":"")+number(v)+" %";
  const day = d => d ? d.split("-").reverse().join(".") : "—";
  const live=row.strategy;
  $("standard90").hidden=false;
  $("standard-action").textContent=live ? ({
    Kauf:"Kaufsignal", Verkauf:"Verkaufssignal · gesamte Restposition", Stopp:"Stopp ausgelöst · Restposition verkaufen",
    Teilverkauf:"Teilverkauf · 90 % der Position"
  }[live.action] || (live.blocked?"Nach Stopp abwarten":live.invested?
    (live.trimmed?"Restposition halten":"Position halten"):"Auf Kaufsignal warten")) : "Signal derzeit nicht verfügbar";
  $("standard-state").textContent=live ? "Kurs vom "+day(live.as_of)+" · "+number(live.price)+" €. "+
    (live.blocked?"Vor einem neuen Einstieg muss die Richtung erst negativ und dann wieder positiv werden. ":"")+
    (live.stop!=null?"Stopp bei "+number(live.stop)+" €. ":"")+
    (live.target!=null?"Teilverkauf ab "+number(live.target)+" €. ":"")+
    "Letzte Richtungsprüfung am "+day(live.model_day)+"." : "Aktuelle Kurs- oder Modelldaten fehlen.";
  if (rally?.length===4) {
    $("rally").hidden=false;
    const [now,then]=rally;
    $("rally-summary").textContent="Über 60 Handelstage steht 4RUP bei "+pct(now.changes[1])+
      " gegenüber "+pct(then.changes[1])+" im Dezember 2023. "+
      (now.gap===0 ? "Der Kurs liegt auf dem Jahreshoch." : "Zum höchsten Kurs der letzten 252 Handelstage beträgt der Abstand "+pct(now.gap)+".");
    table("rally-table",["Stichtag","Kurs","20 Tage","60 Tage","120 Tage","252 Tage"],
      rally.map(r=>[day(r.day),number(r.price)+" €",...r.changes.map(pct)]));
    if(row.balance?.volumes?.[1]>0 && row.balance.volumes[2]>0){
      const b=row.balance, ratio=100*b.volumes[2]/b.volumes[1];
      $("rally-stocks").append("Lagerpuffer · Für ",sourceLink(b.source,b.season),
        " entsprachen die weltweiten Endbestände rund "+number(+ratio.toFixed(1))+
        " % der Jahresverarbeitung. Der ",
        sourceLink("https://www.icco.org/wp-content/uploads/Supply-Demand_QBCS-L-No.-4.pdf","ICCO-Bericht vom November 2024"),
        " schätzte für 2023/24 rund 27 %. Größere Vorräte können Ernteausfälle abfedern. Die Zahlen beschreiben vergangene Erntejahre.");
    }
  }
  if (!t) return;
  $("trading").hidden=false;
  const mode=$("trade-mode");
  $("mode-label").hidden=!t.risk;
  if (!t.standard) mode.value=t.risk?"risk":"basic";
  mode.onchange=()=>drawTrades(t,mode.value==="risk" && !!t.risk,day,euro,pct,mode.value==="opt" && t.optimization,mode.value==="standard" && t.standard);
  mode.onchange();
}

function drawTrades(t,risk,day,euro,pct,opt,standard){
  const variants=standard ? {"Standard · 90 Tage":standard,"90 Tage ohne Schutz":t.variants["90 Tage"],"Buy and Hold":t.variants["Buy and Hold"]}
    : opt ? {"90 Tage ohne Schutz":t.variants["90 Tage"],"Bisher · 25 / 50 / 50":t.risk["Stopp + Teilverkauf"],...opt.variants}
    : risk ? {"90 Tage ohne Schutz":t.variants["90 Tage"],...t.risk} : t.variants;
  $("optimize").hidden=!opt;
  if(opt){
    const heads=["Stopp","Ab Gewinn","Verkaufen","Rendite","Rückgang"];
    const fields=v=>[number(v.stop)+" %",pct(v.gain),number(v.share)+" %",pct(v.net),pct(v.drawdown)];
    $("limits").textContent=(opt.selected["Bis 30 % Rückgang"] ? "" : "Im Haupttest hielt keine Variante den Rückgang bei höchstens 30 %. ")+
      "Die folgenden Regeln wurden rückblickend ausgewählt. Schon ein einzelner Verkauf kann die Rangfolge verändern.";
    table("opt-table",["Auswahl",...heads,"Teilverkäufe"],Object.entries(opt.selected).map(([name,v])=>[name,...fields(v),v.sales]));
    table("opt-test",["Test ab 2026","Rendite","Rückgang","Käufe"],Object.entries(opt.validation).map(([name,v])=>[name,pct(v.net),pct(v.drawdown),v.entries]),"Noch keine Daten.");
    $("opt-note").textContent=number(opt.initial)+" Kombinationen mit 10 bis 50 % Stopp, 10 bis 150 % Kursgewinn und 10 bis 90 % Teilverkauf. Die nachträgliche Erweiterung auf bis zu 300 % Kursgewinn ergibt insgesamt "+number(opt.count)+" Kombinationen.";
    table("opt-edge",heads,opt.frontier.map(fields));
  }
  const rows=Object.entries(variants), best=rows.reduce((a,b)=>a[1].end>b[1].end?a:b);
  const safest=rows.reduce((a,b)=>a[1].drawdown>b[1].drawdown?a:b);
  $("risk-rules").hidden=!risk;
  $("trade-summary").textContent=day(t.start)+" bis "+day(t.end)+" · "+number(t.fee)+
    " % Kosten pro Kauf und Verkauf. Den höchsten Endwert erreichte „"+best[0]+"“ mit "+euro(best[1].end)+
    ". Den kleinsten Rückgang hatte „"+safest[0]+"“ mit "+pct(safest[1].drawdown)+".";
  const colors=["#8dcffa","#94ebba","#f5c070","#ef96bf","#d3b1ff","#ed997c","#72dae3","#dfed8a"];
  const ns="http://www.w3.org/2000/svg";
  function svg(tag, attrs) {
    const node=document.createElementNS(ns,tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    return node;
  }
  const max=Math.ceil(Math.max(...rows.flatMap(([,r])=>r.curve.map(p=>p[1])))/20000)*20000;
  const plot=svg("svg",{viewBox:"0 0 760 244",role:"img","aria-label":"Depotverläufe in Euro. Die Tabelle darunter zeigt die Ergebnisse."});
  const start=Date.parse(t.start), span=Date.parse(t.end)-start;
  const x=d=>66+680*(Date.parse(d)-start)/span, y=v=>215-200*v/max;
  function label(x,y,text,anchor) {
    const el=svg("text",{x,y,"text-anchor":anchor,fill:"#c3d5cd","font-size":13});
    el.textContent=text; plot.append(el);
  }
  for(const v of [0,max/2,max,t.capital]){
    plot.append(svg("line",{x1:66,x2:746,y1:y(v),y2:y(v),stroke:v===t.capital?"#adb9b3":"#3f5055","stroke-dasharray":"4 4"}));
    label(60,y(v)+4,number(v),"end");
  }
  label(66,237,day(t.start),"start");label(746,237,day(t.end),"end");
  for(let year=+t.start.slice(0,4)+1;year<=+t.end.slice(0,4);year++){
    const pos=x(year+"-01-01");
    if(pos>160 && pos<650) label(pos,237,year,"middle");
  }
  const legend=element("div");
  rows.forEach(([name,r],i)=>{
    const path=svg("polyline",{points:r.curve.map(([d,v])=>x(d)+","+y(v)).join(" "),
      stroke:colors[i],fill:"none","stroke-width":2,"stroke-linejoin":"round"});
    plot.append(path);
    const toggle=element("button",name);
    toggle.style.color=colors[i];
    const visible=(!risk && !opt) || i===0 || (risk && i===1) || name===best[0] || name===safest[0] || name==="Bis 35 % Rückgang";
    toggle.setAttribute("aria-pressed",String(visible));
    path.style.display=visible?"":"none";
    toggle.onclick=()=>{
      const on=toggle.getAttribute("aria-pressed")==="true";
      toggle.setAttribute("aria-pressed",String(!on));
      path.style.display=on?"none":"";
    };
    legend.append(toggle);
  });
  $("equity").replaceChildren(legend,plot);
  table("trade-table",["Strategie","Endwert","Rendite","Größter Rückgang","Kosten","Käufe"],
    rows.map(([name,r])=>[name,euro(r.end),pct(r.net),pct(r.drawdown),euro(r.fees),r.trades.filter(x=>x[2]==="Kauf").length]));
  const starts=Object.keys(rows[0][1].starts);
  table("sensitivity",["Strategie","Ohne Kosten","0,2 %","0,5 %",...starts.map(day)],
    rows.map(([name,r])=>[name,...[r.sensitivity[0],r.net,r.sensitivity[1],...starts.map(d=>r.starts[d])].map(pct)]));
  const pick=$("strategy");
  pick.replaceChildren(...rows.map(([name])=>element("option",name)));
  pick.value=standard ? rows[0][0] : best[0];
  pick.onchange=()=>{
    const r=variants[pick.value];
    $("trade-risk").textContent="Investiert an "+number(r.exposure)+" % der Handelstage."+
      (r.trough ? " Größter Rückgang vom "+day(r.peak)+" bis "+day(r.trough)+" um "+euro(-r.drop)+"." : "")+
      (r.worst!=null ? " Schwächster einzelner Verkauf gegenüber dem mittleren Einstand inklusive Kosten "+pct(r.worst)+"." : "");
    table("orders",["Signal","Ausführung","Aktion","Stück","Kurs €","Kosten","Ergebnis"],
      r.trades.map(([s,d,a,n,p,c,g])=>[day(s),day(d),a,n,p,euro(c),g==null?"—":euro(g)]),"Keine Käufe.");
  };
  pick.onchange();
}

function rallyMonitor(row) {
  const m = row.rally_monitor;
  $("rally-monitor").hidden = false;
  if (!m) {
    $("rm-summary").textContent = "Keine aktuelle Simulation. Erforderlich sind ein aktueller Kurs und mindestens 253 Tageskurse.";
    return;
  }
  const pct = p => p < .01 ? "<0,01" : p >= 99.95 && p < 100 ? ">99,9" :
    number(+p.toFixed(p < 1 ? 2 : 1));
  const date = d => d.split("-").reverse().join(".");
  $("rm-price").textContent = number(m.price) + " € · Xetra am " + date(m.as_of);
  $("rm-summary").textContent = "Wie oft erreicht der Tageskurs die Marke mindestens einmal? " +
    (m.price < 150 ? "Bis zur Zielzone ab 150 € fehlen " + number(+(100*(150/m.price-1)).toFixed(1)) + " %." :
      m.price <= 250 ? "Der Kurs liegt in der Zielzone." : "Der Kurs liegt über der Zielzone.");
  const heads = ["Ziel", ...m.horizons.map(h => h + " Tage")];
  const names = {ice:"Lagerabbau", deficit:"Lieferdefizit", short:"Netto-Short", accel:"Kursbeschleunigung"};
  const active = (m.active ?? []).map(k => names[k]);
  $("rm-factors").textContent = m.weighted ?
    "Experimentelles Faktorszenario · " + m.known + "/4 verfügbar · " +
    (active.length ? active.join(" + ") + " aktiv" : "kein Zuschlag") :
    "Basis ohne Faktorengewichtung";
  const rows = m.targets.map((target, i) => [target + " €", ...m.hits[i].map((n,j) => {
    const p = m.weighted?.[i]?.[j] ?? 100*n/m.paths;
    const node = element("span", target <= m.price ? "Erreicht" : pct(p) + " %");
    node.className = "rm-value";
    node.style.setProperty("--fill", p + "%");
    node.title = "Ohne Gewichtung: " + pct(100*n/m.paths) + " % · " + number(n) + " von " + number(m.paths) + " Pfaden";
    return node;
  })]);
  table("rm-matrix", heads, rows);
  $("rm-matrix").querySelectorAll("tbody tr").forEach((tr,i) => {
    if (m.targets[i] >= 150) tr.classList.add("rm-zone");
  });
  $("rm-note").textContent = "Modell vom " + date(m.origin) + " · " + number(m.paths) +
    " Pfade aus " + number(m.observations) + " Tagesrenditen. Unter 0,01 % umfasst auch null Treffer. " +
    "Seltene Kurssprünge sind besonders unsicher. Keine Intraday-Kurse.";
  $("rm-method").hidden = false;
  table("rm-base", heads, m.targets.map((t,i) => [t + " €", ...m.hits[i].map(n => pct(100*n/m.paths) + " %")]));
  table("rm-spread", heads, m.targets.map((t,i) => [t + " €", ...m.low[i].map((lo,j) => {
    const a = pct(lo), b = pct(m.high[i][j]);
    return (a === b ? a : a + " bis " + b) + " %";
  })]));
}

function dashboard(report, history) {
  $("freshness").textContent = "Lauf " + new Intl.DateTimeFormat("de-AT", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Vienna",
  }).format(new Date(report.timestamp)) + " (Wien)";
  const full = intelligence(report), total = report.intelligence?.csri?.total;
  $("risk").textContent = full ? de(total.value, 1) : report.risk == null ? "Daten fehlen" : shown(report.risk);
  $("coverage").textContent = full ? (total.value == null ? "CSRI, noch keine Daten" : "CSRI, Stufe " + total.level) : number(100 * report.coverage) + " % Datenabdeckung";
  $("fallback").hidden = full;
  const row = report.contracts["4RUP"];
  if (!row) {
    $("etc").dataset.empty = "1";
    document.querySelector('nav a[href="#etc"]').remove();
  }
  overview(report, row);
  $("count").textContent = shown(report.instrument.count);
  $("price").textContent = row ? shown(row.last_settlement) : "Intern";
  $("nearest").textContent = "Xetra · " + (report.instrument.as_of ? when(report.instrument.as_of) : "Noch kein Handel erfasst");
  $("market-status").textContent = report.status["4RUP · Xetra · EUR"] +
    (row ? " · " + (row.historical_closes || 0) + " historische Schlusskurse, übrige Tage letzter Handel" : " · Kurse und Prognosen sind nur privat verfügbar.");
  if (row) {
    rallyMonitor(row);
    tradeView(row);
    $("internal").hidden = false;

    $("direction").textContent = row.direction ?? row.status;
    for (const url of row.direction_sources ?? []) {
      $("direction").append(" · ", sourceLink(url, new URL(url).hostname));
    }
    $("model-note").textContent = row.direction ?
      "Median aus 5.000 Pfaden mit 60 Tagesrenditen. Die Impulse klingen im Zeitverlauf ab. Hohe Schwankungen können den Median trotz positivem Wetterimpuls senken. Der Rücktest nutzt heutige Datenstände mit zeitlichem Abstand. Revisionen und überlappende Zeiträume begrenzen die Aussagekraft." :
      "Bei ausreichender Kurshistorie verwendet das Referenzmodell den letzten Kurs als Median.";
    insights(row);
    const view = $("period");
    const redraw = () => chart("prices", row.settlements.slice(-Number(view.value)), "EUR");
    view.onchange = redraw;
    redraw();
    table("forecasts", ["Horizont", "Zieltermin", "Median EUR", "80-%-Modellintervall EUR"],
      forecasts(row?.horizons), "Für diese Auswahl liegen keine Prognosen vor.");
    const results = Object.entries(row?.backtest ?? {}).flatMap(([label, result]) => {
      return result.n ? Object.keys(result).filter(k => k !== "n").map(model => [label, model, result.n,
        result[model]["MAE EUR"], result[model].Trefferquote == null ? "—" : number(result[model].Trefferquote * 100) + " %", result[model].direction == null ? "—" : number(100*result[model].direction)+" %"]) :
        [[label, "—", 0, "—", "—", "—"]];
    });
    table("backtest", ["Horizont", "Modell", "N", "MAE EUR", "Intervallabdeckung", "Richtung richtig"], results);
    table("seasonality", ["Kalendermonat", "N", "Mittlere Log-Rendite %", "Volatilität %"],
      (row?.seasonality ?? []).map(item => [item.month, item.n, item.mean_pct, item.vol_pct]));
  }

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
  if (!full) $("weights").append(element("p", Object.entries(report.climate_weights).map(
    ([name, weight]) => name + " " + number(weight * 100) + " %").join(" · ")));
  table("weather", ["Region", "Datenstand", "Tage", "Regen mm", "Trockentage", "Hitzetage", "Wurzelfeuchte", ...(full ? [] : ["Score"]), "CHIRPS Monatsanomalie"],
    Object.entries(report.weather).map(([name, row]) =>
      [name, row.as_of, row.days, row.rain_mm, row.dry_days, row.hot_days, row.root_wetness, ...(full ? [] : [row.score]),
        row.chirps ? number(row.chirps.anomaly_pct) + " % · " + when(row.chirps.as_of, "month") +
          (row.chirps.stale ? " · veraltet" : "") : "—"]));
  table("ocean", ["Indikator", "Stand", "Wert", "Einheit", "Aktualität"], Object.entries(report.ocean).map(
    ([name, row]) => row.observations ? [row.series, row.observations[0].as_of, row.observations[0].value,
      row.observations[0].unit, "Aktuell"] : [name, row.as_of, row.value, row.unit, row.stale ? "Veraltet" : "Aktuell"]));
  const metrics = {stocks: "Lagerbestände", harvest: "Ernteerwartungen", balance: "Angebotsbilanz",
    grindings: "Verarbeitung", arrivals: "Hafenanlieferungen", premium: "Physische Prämien",
    pod_count: "Pod Counts", disease: "Krankheiten", climate_outlook: "Klimaausblick"};
  for (const [key, label] of Object.entries(metrics)) {
    if (!report.metrics[key]?.length) continue;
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
  $("metric-panel").hidden = !$("metrics").children.length;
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
  route();
}

async function load(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(url + " " + response.status);
  return response.json();
}

// Erst starten, wenn alle Skripte geladen sind.
document.addEventListener("DOMContentLoaded", () => Promise.all([load("report.json"), load("history.json")]).then(([report, history]) =>
  dashboard(report, history)).catch(error => {
  console.error(error);
  $("freshness").textContent = "Dashboarddaten konnten nicht geladen werden.";
}));
