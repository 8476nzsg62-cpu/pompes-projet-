// Widget de l'écran d'accueil (et de l'écran verrouillé) : la prochaine tenue à porter.
// Une web app ne peut pas créer de widget sur iPhone : on passe par Scriptable, une app gratuite
// qui affiche des widgets écrits en JavaScript. Le script lit /next.json sur ton service.

/** Script Scriptable prêt à coller. Il contient ton lien personnel : à garder pour toi. */
export function widgetScript(nextUrl) {
  return `// Dressing — widget « Prochaine tenue » pour Scriptable (gratuit).
// Petit, moyen ou grand sur l'écran d'accueil ; rectangulaire ou en ligne sur l'écran verrouillé.
// Garde ce script pour toi : il contient ta clé personnelle.
const NEXT = ${JSON.stringify(nextUrl)};

const BASE = NEXT.split("/next.json")[0];
const KEY = (NEXT.split("k=")[1] || "").split("&")[0];
const SYMBOLS = { clear: "sun.max.fill", partly: "cloud.sun.fill", cloudy: "cloud.fill", fog: "cloud.fog.fill", drizzle: "cloud.drizzle.fill", rain: "cloud.rain.fill", storm: "cloud.bolt.rain.fill", snow: "snowflake" };
const INK = Color.dynamic(new Color("#1d1d1f"), new Color("#f5f5f7"));
const INK2 = Color.dynamic(new Color("#86868b"), new Color("#98989d"));
const ACCENT = Color.dynamic(new Color("#0071e3"), new Color("#2997ff"));
const BG = Color.dynamic(new Color("#ffffff"), new Color("#1c1c1e"));
const fmt = (n) => String(n).replace(".", ",");
const noteColor = (n) => (n >= 8 ? Color.dynamic(new Color("#248a3d"), new Color("#30d158")) : n >= 6 ? ACCENT : n >= 4 ? Color.dynamic(new Color("#b25000"), new Color("#ff9f0a")) : Color.dynamic(new Color("#d70015"), new Color("#ff453a")));
const noteBg = (n) => (n >= 8 ? "#34c759" : n >= 6 ? "#0a84ff" : n >= 4 ? "#ff9500" : "#ff3b30");

async function getJSON() {
  try {
    const r = new Request(NEXT);
    r.timeoutInterval = 15;
    return await r.loadJSON();
  } catch (e) {
    return null;
  }
}
async function getImage(path) {
  if (!path) return null;
  try {
    const r = new Request(BASE + path + "&k=" + encodeURIComponent(KEY));
    r.timeoutInterval = 15;
    return await r.loadImage();
  } catch (e) {
    return null;
  }
}
function text(stack, s, font, color, lines) {
  const t = stack.addText(s);
  t.font = font;
  t.textColor = color;
  if (lines) t.lineLimit = lines;
  t.minimumScaleFactor = 0.75;
  return t;
}
function symbol(stack, name, size, color) {
  const sym = SFSymbol.named(name) || SFSymbol.named("cloud.fill");
  sym.applyFont(Font.systemFont(size));
  const i = stack.addImage(sym.image);
  i.imageSize = new Size(size + 3, size + 3);
  i.tintColor = color;
  return i;
}
function weatherRow(stack, d, size) {
  if (d.temp == null && d.max == null) return;
  const r = stack.addStack();
  r.centerAlignContent();
  r.spacing = 4;
  symbol(r, SYMBOLS[d.sky] || "cloud.sun.fill", size, INK2);
  text(r, (d.max != null ? d.max : d.temp) + "°", Font.semiboldSystemFont(size), INK);
  if (d.min != null) text(r, d.min + "°", Font.mediumSystemFont(size), INK2);
}
function notePill(stack, d, size) {
  if (d.note == null) return;
  const r = stack.addStack();
  r.centerAlignContent();
  r.spacing = 6;
  const p = r.addStack();
  p.backgroundColor = new Color(noteBg(d.note), 0.16);
  p.cornerRadius = size;
  p.setPadding(2, 7, 2, 7);
  text(p, fmt(d.note), Font.boldSystemFont(size), noteColor(d.note));
  if (d.verdict && size >= 12) text(r, d.verdict, Font.semiboldSystemFont(size - 1), INK2, 1);
}

const d = await getJSON();
const fam = config.widgetFamily || "medium";
const w = new ListWidget();
const when = !d ? "DRESSING" : d.when === "today" ? "AUJOURD'HUI" : "DEMAIN";
const ready = d && d.ready && d.title;
if (d && d.appUrl) w.url = d.appUrl;
w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

if (fam === "accessoryInline") {
  text(w, ready ? (d.when === "today" ? "Aujourd'hui" : "Demain") + " · " + d.title + (d.note != null ? " · " + fmt(d.note) : "") : "Ouvre Dressing", Font.systemFont(12), Color.white());
} else if (fam === "accessoryCircular") {
  w.addAccessoryWidgetBackground = true;
  const c = w.addStack();
  c.layoutVertically();
  c.centerAlignContent();
  text(c, ready && d.note != null ? fmt(d.note) : "–", Font.boldSystemFont(18), Color.white());
  text(c, d && d.when === "today" ? "auj." : "dem.", Font.mediumSystemFont(10), Color.white());
} else if (fam === "accessoryRectangular") {
  text(w, when + (ready && d.note != null ? "  " + fmt(d.note) + "/10" : ""), Font.semiboldSystemFont(11), Color.white());
  text(w, ready ? d.title : "Ouvre Dressing pour préparer ta tenue", Font.boldSystemFont(14), Color.white(), 2);
  if (ready) text(w, (d.pieces || []).slice(0, 3).join(" · "), Font.systemFont(11), Color.white(), 1);
} else {
  w.backgroundColor = BG;
  const img = ready ? await getImage(d.image) : null;
  if (!ready) {
    w.setPadding(16, 16, 16, 16);
    text(w, when, Font.semiboldSystemFont(11), ACCENT);
    w.addSpacer(6);
    text(w, "Ouvre Dressing pour préparer ta prochaine tenue", Font.semiboldSystemFont(15), INK, 3);
  } else if (fam === "small") {
    w.setPadding(12, 12, 12, 12);
    const top = w.addStack();
    top.centerAlignContent();
    text(top, when, Font.semiboldSystemFont(10), ACCENT);
    top.addSpacer();
    notePill(top, d, 11);
    w.addSpacer(4);
    if (img) {
      const r = w.addStack();
      r.addSpacer();
      const i = r.addImage(img);
      i.imageSize = new Size(76, 76);
      i.cornerRadius = 14;
      r.addSpacer();
    }
    w.addSpacer();
    text(w, d.title, Font.boldSystemFont(12), INK, 2);
  } else if (fam === "large") {
    w.setPadding(16, 16, 16, 16);
    const top = w.addStack();
    top.centerAlignContent();
    text(top, when, Font.semiboldSystemFont(12), ACCENT);
    top.addSpacer();
    weatherRow(top, d, 14);
    w.addSpacer(4);
    text(w, d.title, Font.boldSystemFont(20), INK, 1);
    w.addSpacer(8);
    if (img) {
      const r = w.addStack();
      r.addSpacer();
      const i = r.addImage(img);
      i.imageSize = new Size(196, 196);
      i.cornerRadius = 22;
      r.addSpacer();
    }
    w.addSpacer(8);
    notePill(w, d, 14);
    w.addSpacer(6);
    for (const tip of (d.tips || []).slice(0, 2)) {
      const r = w.addStack();
      r.spacing = 6;
      symbol(r, "checkmark.circle.fill", 11, ACCENT);
      text(r, tip, Font.systemFont(12), INK2, 2);
      w.addSpacer(3);
    }
    w.addSpacer();
  } else {
    w.setPadding(12, 12, 12, 16);
    const row = w.addStack();
    row.centerAlignContent();
    if (img) {
      const i = row.addImage(img);
      i.imageSize = new Size(132, 132);
      i.cornerRadius = 18;
      row.addSpacer(14);
    }
    const col = row.addStack();
    col.layoutVertically();
    text(col, when, Font.semiboldSystemFont(11), ACCENT);
    col.addSpacer(2);
    text(col, d.title, Font.boldSystemFont(16), INK, 2);
    col.addSpacer(6);
    weatherRow(col, d, 13);
    col.addSpacer(6);
    notePill(col, d, 12);
    col.addSpacer(6);
    text(col, (d.pieces || []).slice(0, 3).join(" · "), Font.systemFont(11), INK2, 2);
  }
}

Script.setWidget(w);
if (!config.runsInWidget) {
  if (fam === "small") await w.presentSmall();
  else if (fam === "large") await w.presentLarge();
  else await w.presentMedium();
}
Script.complete();
`;
}
