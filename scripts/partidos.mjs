/*
 * partidos.mjs — Trae de ESPN los partidos de Rosario Central (próximos, en vivo y últimos),
 * los goles y la tabla de posiciones, y los guarda en datos/partidos.json.
 * Corre en GitHub Actions junto con el robot de noticias. No necesita claves.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { buscarTV } from './tv.mjs';

const ARCHIVO = new URL('../datos/partidos.json', import.meta.url);
const CALENDARIO = new URL('../datos/central.ics', import.meta.url);
const NOTICIAS = new URL('../datos/noticias.json', import.meta.url);
const APP = 'https://feligalacho-collab.github.io/CARC/';
const ESPN = 'https://site.api.espn.com/apis/site/v2/sports/soccer';
const CENTRAL = '17';
const LIGAS = {
  'arg.1': 'Liga Profesional',
  'arg.copa': 'Copa Argentina',
  'conmebol.libertadores': 'Copa Libertadores',
  'conmebol.sudamericana': 'Copa Sudamericana',
};
const FASES = [
  [/semifinal/i, 'Semifinal'], [/quarterfinal/i, 'Cuartos de final'], [/round of 16/i, 'Octavos de final'],
  [/round of 32/i, '16avos de final'], [/round of 64/i, '32avos de final'], [/final/i, 'Final'],
  [/group/i, 'Fase de grupos'], [/apertura/i, 'Apertura'], [/clausura/i, 'Clausura'],
];
const NOMBRES = { 'Rosario Central': 'Central' };

async function traer(url) {
  for (let intento = 1; intento <= 3; intento += 1) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 CentralAlDia' }, signal: AbortSignal.timeout(15000) });
      if (r.ok) return await r.json();
    } catch { /* reintenta */ }
    await new Promise((ok) => setTimeout(ok, 1500 * intento));
  }
  return null;
}

function fase(tipo) {
  const nombre = tipo?.name || tipo?.abbreviation || '';
  const partes = nombre.split(' - ');
  const ultima = partes[partes.length - 1];
  const f = FASES.find(([re]) => re.test(ultima));
  const torneo = FASES.find(([re]) => re.test(partes[0]) && /apertura|clausura/i.test(partes[0]));
  return [torneo?.[1], f?.[1]].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(' · ');
}

function estadoDe(st) {
  const t = st?.type || {};
  if (t.state === 'in') return 'en_vivo';
  if (t.state === 'post' && t.completed) return 'final';
  if (/postpon|cancel|suspend/i.test(t.name || '')) return 'postergado';
  return 'programado';
}

function equipo(c) {
  const t = c.team || {};
  const goles = typeof c.score === 'object' ? c.score?.displayValue : c.score;
  return {
    id: String(t.id),
    nombre: NOMBRES[t.displayName] || t.shortDisplayName?.trim() || t.displayName,
    completo: t.displayName,
    logo: t.logos?.[0]?.href || t.logo || `https://a.espncdn.com/i/teamlogos/soccer/500/${t.id}.png`,
    goles: goles === undefined || goles === null || goles === '' ? null : Number(goles),
    penales: c.shootoutScore ?? null,
  };
}

function normalizar(e, liga) {
  const c = e.competitions?.[0];
  if (!c) return null;
  const local = c.competitors.find((x) => x.homeAway === 'home') || c.competitors[0];
  const visitante = c.competitors.find((x) => x.homeAway === 'away') || c.competitors[1];
  const st = c.status || e.status || {};
  return {
    id: String(e.id),
    liga,
    torneo: LIGAS[liga],
    fase: fase(e.seasonType || e.season),
    fecha: e.date,
    estado: estadoDe(st),
    reloj: st.type?.state === 'in' ? (st.displayClock || st.type?.shortDetail || '') : '',
    detalle: st.type?.shortDetail || '',
    estadio: c.venue?.fullName || '',
    local: equipo(local),
    visitante: equipo(visitante),
  };
}

/** Datos finos del partido actual: resultado, minuto y goles. */
async function detalle(p) {
  const d = await traer(`${ESPN}/${p.liga}/summary?event=${p.id}`);
  const comp = d?.header?.competitions?.[0];
  if (!comp) return p;
  const n = normalizar({ id: p.id, date: comp.date || p.fecha, competitions: [comp], seasonType: null }, p.liga);
  const goles = (d.keyEvents || [])
    .filter((k) => /goal/i.test(k.type?.text || k.type?.type || '') && !/disallowed/i.test(k.type?.text || ''))
    .map((k) => ({
      minuto: k.clock?.displayValue || '',
      jugador: k.participants?.[0]?.athlete?.displayName || k.shortText || '',
      equipo: String(k.team?.id || ''),
      penal: /penalty/i.test(k.type?.text || ''),
      enContra: /own goal/i.test(k.type?.text || ''),
    }));
  return { ...p, ...n, fase: p.fase, torneo: p.torneo, estadio: p.estadio || n.estadio, goles };
}

async function tabla() {
  const d = await traer('https://site.api.espn.com/apis/v2/sports/soccer/arg.1/standings');
  const grupos = d?.children || (d?.standings ? [d] : []);
  const grupo = grupos.find((g) => g.standings?.entries?.some((x) => String(x.team.id) === CENTRAL)) || grupos[0];
  if (!grupo) return null;
  const stat = (x, n) => Number(x.stats.find((s) => s.name === n)?.value ?? 0);
  const filas = grupo.standings.entries.map((x) => ({
    id: String(x.team.id),
    nombre: NOMBRES[x.team.displayName] || x.team.shortDisplayName?.trim() || x.team.displayName,
    logo: x.team.logos?.[0]?.href || '',
    pj: stat(x, 'gamesPlayed'), g: stat(x, 'wins'), e: stat(x, 'ties'), p: stat(x, 'losses'),
    dg: stat(x, 'pointDifferential'), pts: stat(x, 'points'), pos: stat(x, 'rank'),
  })).sort((a, b) => (a.pos || 99) - (b.pos || 99) || b.pts - a.pts || b.dg - a.dg);
  filas.forEach((f, i) => { if (!f.pos) f.pos = i + 1; });
  const nombre = (grupo.name || '').replace(/^Group /, 'Zona ');
  return { nombre: grupos.length > 1 ? `Liga Profesional · ${nombre}` : 'Liga Profesional', filas };
}

/** Calendario para suscribirse desde el celu (se actualiza solo si cambia un horario). */
async function escribirCalendario(d) {
  const lista = [...(d.ultimos || []).slice(0, 3).reverse(), ...(d.actual && d.actual.estado !== 'final' ? [d.actual] : []), ...(d.proximos || [])]
    .filter((p, i, a) => p && a.findIndex((x) => x.id === p.id) === i);
  const fecha = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const txt = (t) => String(t || '').replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const eventos = lista.map((p) => {
    const ini = Date.parse(p.fecha);
    const res = p.estado === 'final' ? ` (${p.local.goles}-${p.visitante.goles})` : '';
    const tv = p.tv?.canales?.length ? `📺 ${p.tv.canales.join(' / ')}\n` : '';
    return [
      'BEGIN:VEVENT',
      `UID:${p.id}@central-al-dia`,
      `DTSTAMP:${fecha(ini)}`,
      `DTSTART:${fecha(ini)}`,
      `DTEND:${fecha(ini + 2 * 3600e3)}`,
      `SUMMARY:${txt(`⚽ ${p.local.nombre} vs ${p.visitante.nombre}${res}`)}`,
      `LOCATION:${txt(p.estadio)}`,
      `DESCRIPTION:${txt(`${p.torneo}${p.fase ? ` · ${p.fase}` : ''}\n${tv}Prode, TV y resultado en vivo: ${APP}#partidos`)}`,
      `URL:${APP}#partidos`,
      ...(p.estado === 'final' ? [] : ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt(`En 1 hora juega Central${tv ? ` · ${p.tv.canales[0]}` : ''}`)}`, 'TRIGGER:-PT1H', 'END:VALARM']),
      'END:VEVENT',
    ].join('\r\n');
  });
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Central al Dia//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:Partidos de Central 💙💛', 'X-WR-TIMEZONE:America/Argentina/Buenos_Aires', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
    'X-PUBLISHED-TTL:PT6H', ...eventos, 'END:VCALENDAR', ''].join('\r\n');
  let viejo = '';
  try { viejo = await readFile(CALENDARIO, 'utf8'); } catch { /* primera vez */ }
  if (viejo !== ics) await writeFile(CALENDARIO, ics);
}

async function main() {
  const porId = new Map();
  for (const liga of Object.keys(LIGAS)) {
    for (const extra of ['', '?fixture=true']) {
      const d = await traer(`${ESPN}/${liga}/teams/${CENTRAL}/schedule${extra}`);
      (d?.events || []).forEach((e) => {
        const p = normalizar(e, liga);
        if (p && (!porId.has(p.id) || p.estado !== 'programado')) porId.set(p.id, p);
      });
    }
  }
  const todos = [...porId.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
  if (!todos.length) {
    console.log('ESPN no respondió; no se toca datos/partidos.json');
    return;
  }
  const ahora = Date.now();
  let proximos = todos.filter((p) => p.estado === 'programado' || p.estado === 'en_vivo' || p.estado === 'postergado')
    .filter((p) => Date.parse(p.fecha) > ahora - 4 * 3600e3);
  let ultimos = todos.filter((p) => p.estado === 'final').reverse().slice(0, 10);

  // El partido "actual": el que se está jugando, el próximo, o el que terminó hace menos de 12 horas.
  let actual = proximos.find((p) => p.estado === 'en_vivo')
    || (ultimos[0] && ahora - Date.parse(ultimos[0].fecha) < 12 * 3600e3 ? ultimos[0] : null)
    || proximos[0] || ultimos[0] || null;
  if (actual) {
    actual = await detalle(actual);
    if (actual.estado === 'final') {
      proximos = proximos.filter((p) => p.id !== actual.id);
      if (!ultimos.some((p) => p.id === actual.id)) ultimos = [actual, ...ultimos].slice(0, 10);
      ultimos = ultimos.map((p) => (p.id === actual.id ? actual : p));
    } else {
      proximos = proximos.map((p) => (p.id === actual.id ? actual : p));
    }
  }

  let anterior = null;
  try { anterior = JSON.parse(await readFile(ARCHIVO, 'utf8')); } catch { /* primera vez */ }

  // ¿Dónde lo veo? Se busca en las notas de "hora y TV" del próximo partido (cada 2 horas).
  const tvViejo = new Map([anterior?.actual, ...(anterior?.proximos || [])].filter((p) => p?.tv).map((p) => [p.id, p.tv]));
  proximos = proximos.map((p) => (tvViejo.has(p.id) ? { ...p, tv: tvViejo.get(p.id) } : p));
  if (actual && tvViejo.has(actual.id)) actual = { ...actual, tv: tvViejo.get(actual.id) };
  const siguiente = [actual, ...proximos].find((p) => p && p.estado !== 'final' && Date.parse(p.fecha) - ahora < 10 * 864e5);
  if (siguiente && (!siguiente.tv || ahora - Date.parse(siguiente.tv.revisado || 0) > 2 * 3600e3)) {
    let noticias = [];
    try { noticias = JSON.parse(await readFile(NOTICIAS, 'utf8')).noticias || []; } catch { /* sin noticias */ }
    const tv = await buscarTV(siguiente, noticias).catch(() => null);
    const dato = tv ? { canales: tv.canales, fuentes: tv.fuentes, revisado: new Date().toISOString() }
      : (siguiente.tv ? { ...siguiente.tv, revisado: new Date().toISOString() } : null);
    if (dato) {
      console.log(`TV: ${dato.canales.join(' / ')} (${dato.fuentes.join(', ')})`);
      if (actual?.id === siguiente.id) actual = { ...actual, tv: dato };
      proximos = proximos.map((p) => (p.id === siguiente.id ? { ...p, tv: dato } : p));
    }
  }

  const nuevo = { tema: 'rosario-central', actual, proximos: proximos.slice(0, 8), ultimos, tabla: await tabla() };
  await escribirCalendario(nuevo);
  const sinFecha = (x) => JSON.stringify({ ...x, actualizado: undefined }, (k, v) => (k === 'revisado' ? undefined : v));
  if (anterior && sinFecha(anterior) === sinFecha(nuevo)) {
    console.log('Partidos sin cambios.');
    return;
  }
  nuevo.actualizado = new Date().toISOString();
  await writeFile(ARCHIVO, `${JSON.stringify(nuevo, null, 1)}\n`);
  console.log(`Partidos actualizados. Actual: ${actual ? `${actual.local.nombre} ${actual.local.goles ?? ''} - ${actual.visitante.goles ?? ''} ${actual.visitante.nombre} (${actual.estado})` : 'ninguno'}`);
}

main().catch((e) => { console.error(e); process.exitCode = 0; });
