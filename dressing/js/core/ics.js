// Lecture d'un agenda au format iCalendar (.ics) : événements d'une journée donnée.
// Gère les événements simples, sur la journée entière, les fuseaux (TZID) et les répétitions courantes (RRULE).

function unfold(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
}

function parseLine(line) {
  const i = line.indexOf(':');
  if (i < 0) return null;
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const [name, ...paramParts] = head.split(';');
  const params = {};
  for (const p of paramParts) {
    const [k, v] = p.split('=');
    if (k) params[k.toUpperCase()] = (v || '').replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value };
}

function unescapeText(v) {
  return v.replace(/\\n/gi, ' ').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\\\/g, '\\').trim();
}

function tzOffsetMinutes(t, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(t));
  const g = (k) => Number(parts.find((p) => p.type === k).value);
  return (Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second')) - t) / 60000;
}

/** Instant UTC d'une heure « murale » dans un fuseau donné. */
export function zonedToUTC(y, mo, d, h, mi, s, tz) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  try {
    const off = tzOffsetMinutes(guess, tz);
    let utc = guess - off * 60000;
    const off2 = tzOffsetMinutes(utc, tz);
    if (off2 !== off) utc = guess - off2 * 60000;
    return utc;
  } catch (_) {
    return new Date(y, mo - 1, d, h, mi, s).getTime();
  }
}

/** { date: 'AAAAMMJJ', y, m, d, allDay, h, mi, utc } */
function parseDate(prop) {
  if (!prop) return null;
  const v = prop.value.trim();
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, Y, M, D, hh, mm, ss, z] = m;
  const y = +Y, mo = +M, d = +D;
  if (!hh || prop.params.VALUE === 'DATE') return { y, m: mo, d, allDay: true, utc: new Date(y, mo - 1, d).getTime() };
  const h = +hh, mi = +mm, s = +(ss || 0);
  let utc;
  if (z) utc = Date.UTC(y, mo - 1, d, h, mi, s);
  else if (prop.params.TZID) utc = zonedToUTC(y, mo, d, h, mi, s, prop.params.TZID);
  else utc = new Date(y, mo - 1, d, h, mi, s).getTime();
  // date « murale » locale de l'appareil
  const local = new Date(utc);
  return { y: local.getFullYear(), m: local.getMonth() + 1, d: local.getDate(), allDay: false, h: local.getHours(), mi: local.getMinutes(), utc };
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const dayNum = (y, m, d) => Math.floor(Date.UTC(y, m - 1, d) / 86400000);
const fromDayNum = (n) => {
  const dt = new Date(n * 86400000);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), wd: dt.getUTCDay() };
};

function parseRRule(v) {
  const r = {};
  for (const part of v.split(';')) {
    const [k, val] = part.split('=');
    if (k) r[k.toUpperCase()] = val;
  }
  return {
    freq: r.FREQ,
    interval: Math.max(1, Number(r.INTERVAL || 1)),
    count: r.COUNT ? Number(r.COUNT) : null,
    until: r.UNTIL ? r.UNTIL.slice(0, 8) : null,
    byday: r.BYDAY ? r.BYDAY.split(',') : null,
    bymonthday: r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null,
    bymonth: r.BYMONTH ? r.BYMONTH.split(',').map(Number) : null,
  };
}

function matchesRule(rule, start, day) {
  // day : {y,m,d,wd} ; start : date de début (y,m,d)
  const sNum = dayNum(start.y, start.m, start.d);
  const dNum = dayNum(day.y, day.m, day.d);
  if (dNum < sNum) return false;
  const sWd = fromDayNum(sNum).wd;
  switch (rule.freq) {
    case 'DAILY':
      return (dNum - sNum) % rule.interval === 0 && (!rule.byday || rule.byday.some((b) => b.slice(-2) === DAYS[day.wd]));
    case 'WEEKLY': {
      const days = rule.byday ? rule.byday.map((b) => b.slice(-2)) : [DAYS[sWd]];
      if (!days.includes(DAYS[day.wd])) return false;
      const monday = (n) => n - ((fromDayNum(n).wd + 6) % 7);
      return ((monday(dNum) - monday(sNum)) / 7) % rule.interval === 0;
    }
    case 'MONTHLY': {
      const months = (day.y - start.y) * 12 + (day.m - start.m);
      if (months % rule.interval !== 0) return false;
      if (rule.bymonthday) {
        const last = new Date(Date.UTC(day.y, day.m, 0)).getUTCDate();
        return rule.bymonthday.some((n) => (n > 0 ? n === day.d : last + n + 1 === day.d));
      }
      if (rule.byday) {
        return rule.byday.some((b) => {
          const mm = b.match(/^([+-]?\d+)?([A-Z]{2})$/);
          if (!mm || mm[2] !== DAYS[day.wd]) return false;
          if (!mm[1]) return true;
          const n = Number(mm[1]);
          const last = new Date(Date.UTC(day.y, day.m, 0)).getUTCDate();
          return n > 0 ? Math.ceil(day.d / 7) === n : Math.ceil((last - day.d + 1) / 7) === -n;
        });
      }
      return day.d === start.d;
    }
    case 'YEARLY': {
      const years = day.y - start.y;
      if (years % rule.interval !== 0) return false;
      if (rule.bymonth && !rule.bymonth.includes(day.m)) return false;
      return day.m === (rule.bymonth ? day.m : start.m) && day.d === start.d;
    }
    default:
      return false;
  }
}

function occursOn(ev, day) {
  const s = ev.start;
  const key = (o) => `${o.y}${String(o.m).padStart(2, '0')}${String(o.d).padStart(2, '0')}`;
  const dKey = key(day);
  if (ev.exdates.has(dKey)) return false;
  if (!ev.rrule) {
    if (s.allDay && ev.end?.allDay) {
      const a = dayNum(s.y, s.m, s.d), b = dayNum(ev.end.y, ev.end.m, ev.end.d);
      const n = dayNum(day.y, day.m, day.d);
      return n >= a && n < Math.max(b, a + 1);
    }
    return key(s) === dKey;
  }
  const rule = ev.rrule;
  if (rule.until && dKey > rule.until) return false;
  if (!matchesRule(rule, s, day)) return false;
  if (rule.count) {
    // compte les occurrences jusqu'au jour visé (borné à 3 ans)
    let n = 0;
    const from = dayNum(s.y, s.m, s.d), to = dayNum(day.y, day.m, day.d);
    if (to - from > 1100) return false;
    for (let k = from; k <= to; k++) {
      const dd = fromDayNum(k);
      if (matchesRule(rule, s, dd) && !ev.exdates.has(key(dd))) n++;
      if (n > rule.count) return false;
    }
  }
  return true;
}

/** Événements d'un jour (par défaut aujourd'hui), triés par heure. */
export function eventsOn(icsText, date = new Date()) {
  const lines = unfold(icsText || '').split('\n');
  const events = [];
  let cur = null;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line === 'BEGIN:VEVENT') { cur = { props: {}, exdates: new Set() }; continue; }
    if (line === 'END:VEVENT') { if (cur) events.push(cur); cur = null; continue; }
    if (!cur) continue;
    const p = parseLine(line);
    if (!p) continue;
    if (p.name === 'EXDATE') {
      for (const v of p.value.split(',')) {
        const d = parseDate({ value: v, params: p.params });
        if (d) cur.exdates.add(`${d.y}${String(d.m).padStart(2, '0')}${String(d.d).padStart(2, '0')}`);
      }
    } else cur.props[p.name] = p;
  }
  const day = { y: date.getFullYear(), m: date.getMonth() + 1, d: date.getDate(), wd: date.getDay() };
  const overrides = new Set(events.filter((e) => e.props['RECURRENCE-ID']).map((e) => {
    const d = parseDate(e.props['RECURRENCE-ID']);
    return d ? `${e.props.UID?.value}|${d.y}-${d.m}-${d.d}` : '';
  }));
  const out = [];
  for (const e of events) {
    if (e.props.STATUS?.value === 'CANCELLED') continue;
    const start = parseDate(e.props.DTSTART);
    if (!start) continue;
    const ev = {
      start,
      end: parseDate(e.props.DTEND),
      rrule: e.props.RRULE && !e.props['RECURRENCE-ID'] ? parseRRule(e.props.RRULE.value) : null,
      exdates: e.exdates,
    };
    if (ev.rrule && overrides.has(`${e.props.UID?.value}|${day.y}-${day.m}-${day.d}`)) continue;
    if (!occursOn(ev, day)) continue;
    const title = unescapeText(e.props.SUMMARY?.value || 'Événement');
    const time = start.allDay ? '' : `${String(start.h).padStart(2, '0')}:${String(start.mi).padStart(2, '0')}`;
    out.push({ title, time, allDay: start.allDay, location: unescapeText(e.props.LOCATION?.value || '') });
  }
  return out.sort((a, b) => (a.time || '00:00').localeCompare(b.time || '00:00'));
}
