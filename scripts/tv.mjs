/*
 * tv.mjs — Averigua por qué canal pasan el partido leyendo las notas de "hora y TV"
 * que publican los medios. Devuelve { canales: ['ESPN Premium'], fuentes: ['Olé', ...] } o null.
 */
const CANALES = [
  ['ESPN Premium', /ESPN\s*Premium/i],
  ['TNT Sports Premium', /TNT\s*Sports\s*Premium/i],
  ['TNT Sports', /TNT\s*Sports/i],
  ['TyC Sports Play', /TyC\s*Sports\s*Play/i],
  ['TyC Sports', /TyC\s*Sports/i],
  ['ESPN 2', /ESPN\s*2\b/],
  ['ESPN 3', /ESPN\s*3\b/],
  ['ESPN 4', /ESPN\s*4\b/],
  ['Disney+', /Disney\s*\+|Disney\s*Plus/i],
  ['Fox Sports', /Fox\s*Sports/i],
  ['DSports', /\bD\s?Sports\b|DirecTV\s*Sports/i],
  ['Paramount+', /Paramount\s*\+/i],
  ['TV Pública', /TV\s*P[úu]blica/i],
  ['Telefe', /\bTelefe\b/],
  ['ESPN', /\bESPN\b/],
];
const PISTA = /\b(TV|televis|transmi|canal|se ve|ver en vivo|d[oó]nde ver|c[oó]mo ver|pantalla|streaming)/i;
const TITULO_TV = /\b(TV|televis|d[oó]nde (ver|verlo)|c[oó]mo ver|transmi|canal)/i;

const sinAcentos = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function textoDe(html) {
  return html
    .replace(/<(script|style|noscript|svg|header|footer|nav)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/(p|li|h\d|div|br|tr)>/gi, '. ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#43;|&plus;/g, '+')
    .replace(/&[a-z]+;|&#\d+;/gi, ' ')
    .replace(/\s+/g, ' ');
}

function canalesEn(frase) {
  let resto = frase;
  const hallados = [];
  for (const [nombre, re] of CANALES) {
    if (re.test(resto)) {
      hallados.push(nombre);
      resto = resto.replace(new RegExp(re.source, `${re.flags.replace('g', '')}g`), ' ');
    }
  }
  return hallados;
}

/** Canales que nombra una nota, mirando solo las frases que hablan de la transmisión. */
export function canalesDeNota(html, rival) {
  const frases = textoDe(html).split(/(?<=[.!?])\s+/).filter((f) => f.length < 400 && PISTA.test(f));
  const r = sinAcentos(rival || '');
  let mejor = [];
  let puntos = -1;
  for (const f of frases) {
    const c = canalesEn(f);
    if (!c.length) continue;
    const t = sinAcentos(f);
    const p = (t.includes('central') ? 2 : 0) + (r && t.includes(r) ? 2 : 0) + (/\btv\b|televis|transmi/.test(t) ? 1 : 0);
    if (p > puntos) { puntos = p; mejor = c; }
  }
  return mejor;
}

async function bajar(url) {
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', 'Accept-Language': 'es-AR,es;q=0.9' },
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
    });
    return r.ok ? (await r.text()).slice(0, 2_000_000) : '';
  } catch { return ''; }
}

/** Busca el canal del partido p ({fecha, local, visitante}) en las noticias de los últimos días. */
export async function buscarTV(p, noticias, { maxNotas = 5 } = {}) {
  const rival = (p.local.id === '17' ? p.visitante : p.local).nombre.split(/[\s(]/)[0];
  const r = sinAcentos(rival);
  const desde = Date.parse(p.fecha) - 9 * 864e5;
  const notas = noticias
    .filter((n) => Date.parse(n.fecha) > desde && TITULO_TV.test(n.titulo) && sinAcentos(n.titulo).includes(r)
      && /central/i.test(n.titulo) && !/msn\.com|news\.google/.test(n.link))
    .slice(0, maxNotas);
  const votos = new Map();
  const fuentes = new Map();
  for (const n of notas) {
    const c = canalesDeNota(await bajar(n.link), rival);
    c.forEach((x) => {
      votos.set(x, (votos.get(x) || 0) + 1);
      if (!fuentes.has(x)) fuentes.set(x, []);
      fuentes.get(x).push(n.fuente);
    });
  }
  if (!votos.size) return null;
  const max = Math.max(...votos.values());
  const canales = [...votos.entries()].filter(([, v]) => v >= Math.max(1, max / 2)).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  return { canales, fuentes: [...new Set(canales.flatMap((c) => fuentes.get(c)))].slice(0, 3), notas: notas.length };
}
