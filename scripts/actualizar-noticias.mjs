/*
 * actualizar-noticias.mjs — Junta noticias de varios diarios (RSS) y las guarda
 * en datos/noticias.json. Lo corre GitHub Actions cada 20 minutos
 * (ver .github/workflows/noticias.yml). No necesita instalar nada: solo Node 20+.
 *
 * Para probarlo a mano:  node scripts/actualizar-noticias.mjs
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const ARCHIVO = new URL('../datos/noticias.json', import.meta.url);
const HORAS_A_GUARDAR = 48;
const MAX_POR_GENERO = 60;
const TIEMPO_ESPERA_MS = 15000;

// Google Noticias en español de Argentina.
const google = (ruta) => `https://news.google.com/rss/${ruta}${ruta.includes('?') ? '&' : '?'}hl=es-419&gl=AR&ceid=AR:es-419`;
const tema = (t) => google(`headlines/section/topic/${t}`);
const buscar = (q) => google(`search?q=${encodeURIComponent(`${q} when:2d`)}`);

/*
 * Fuentes de noticias. Cada una tiene un género.
 * Las de arriba tienen prioridad: si la misma noticia aparece dos veces, queda la primera.
 */
const FUENTES = [
  { genero: 'futbol', url: 'https://www.ole.com.ar/rss/ultimas-noticias/', nombre: 'Olé', siNoEsFutbol: 'deportes' },
  { genero: 'futbol', url: buscar('fútbol') },
  { genero: 'deportes', url: buscar('tenis OR básquet OR "fórmula 1" OR rugby OR vóley OR hockey') },
  { genero: 'economia', url: 'https://www.ambito.com/rss/pages/economia.xml', nombre: 'Ámbito' },
  { genero: 'economia', url: tema('BUSINESS') },
  { genero: 'politica', url: buscar('política Argentina') },
  { genero: 'politica', url: tema('NATION') },
  { genero: 'mundo', url: 'https://feeds.bbci.co.uk/mundo/rss.xml', nombre: 'BBC Mundo' },
  { genero: 'mundo', url: tema('WORLD') },
  { genero: 'tecnologia', url: 'https://www.xataka.com/feedburner.xml', nombre: 'Xataka' },
  { genero: 'tecnologia', url: tema('TECHNOLOGY') },
  { genero: 'ciencia', url: tema('SCIENCE') },
  { genero: 'salud', url: tema('HEALTH') },
  { genero: 'musica', url: buscar('música OR recital OR disco OR cantante') },
  { genero: 'cine', url: buscar('película OR serie OR Netflix OR estreno cine') },
  { genero: 'videojuegos', url: buscar('videojuegos OR PlayStation OR Nintendo OR Xbox OR gamer') },
  { genero: 'espectaculos', url: tema('ENTERTAINMENT') },
  { genero: 'deportes', url: tema('SPORTS') },
];

// Si una noticia de "deportes" en realidad es de fútbol, la pasamos a fútbol.
const ES_FUTBOL = /f[úu]tbol|boca|river|messi|selecci[óo]n|scaloni|libertadores|sudamericana|champions|premier|liga profesional|racing|independiente|san lorenzo|hurac[áa]n|estudiantes|v[ée]lez|gol(es)?\b|mundial 2026/i;

/* ------------------------------ Leer RSS ------------------------------ */
const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodificar(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (todo, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : todo;
    }
    return ENTIDADES[e.toLowerCase()] ?? todo;
  });
}

function textoPlano(s) {
  let t = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  t = decodificar(t);
  t = t.replace(/<[^>]*>/g, ' ');
  t = decodificar(t);
  return t.replace(/\s+/g, ' ').trim();
}

function etiqueta(item, nombre) {
  const m = item.match(new RegExp(`<${nombre}\\b[^>]*>([\\s\\S]*?)<\\/${nombre}>`, 'i'));
  return m ? m[1] : '';
}

function buscarImagen(item) {
  const patrones = [
    /<media:content[^>]+url="([^"]+)"[^>]*>/i,
    /<media:thumbnail[^>]+url="([^"]+)"/i,
    /<enclosure[^>]+url="([^"]+)"[^>]+type="image/i,
    /<enclosure[^>]+type="image[^"]*"[^>]+url="([^"]+)"/i,
    /<img[^>]+src=["']([^"']+)["']/i,
    /&lt;img[^&]+src=(?:&quot;|")([^&"]+)/i,
  ];
  for (const p of patrones) {
    const m = item.match(p);
    if (m && /^https:\/\//.test(decodificar(m[1]))) return decodificar(m[1]);
  }
  return null;
}

const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90);

function leerItems(xml, fuente) {
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  return items.map((item) => {
    const link = textoPlano(etiqueta(item, 'link')) || textoPlano(etiqueta(item, 'guid'));
    const medio = textoPlano(etiqueta(item, 'source')) || fuente.nombre || 'Google Noticias';
    let titulo = textoPlano(etiqueta(item, 'title'));
    // Google Noticias agrega " - Nombre del diario" al final del título.
    if (titulo.endsWith(` - ${medio}`)) titulo = titulo.slice(0, -(medio.length + 3));
    const esGoogle = fuente.url.includes('news.google.com');
    let resumen = esGoogle ? '' : textoPlano(etiqueta(item, 'description'));
    if (resumen.length > 220) resumen = `${resumen.slice(0, 217).replace(/\s+\S*$/, '')}…`;
    const fecha = new Date(textoPlano(etiqueta(item, 'pubDate')) || textoPlano(etiqueta(item, 'dc:date')));

    let genero = fuente.genero;
    const textoCompleto = `${titulo} ${resumen}`;
    if (genero === 'deportes' && ES_FUTBOL.test(textoCompleto)) genero = 'futbol';
    else if (fuente.siNoEsFutbol && !ES_FUTBOL.test(textoCompleto)) genero = fuente.siNoEsFutbol;

    return {
      id: createHash('sha1').update(link || titulo).digest('hex').slice(0, 12),
      titulo,
      resumen,
      link,
      fuente: medio,
      fecha: Number.isNaN(fecha.getTime()) ? new Date().toISOString() : fecha.toISOString(),
      genero,
      imagen: buscarImagen(item),
    };
  }).filter((n) => n.titulo && /^https?:\/\//.test(n.link));
}

async function descargar(fuente) {
  const respuesta = await fetch(fuente.url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (CARC Noticias; lector RSS)', Accept: 'application/rss+xml, application/xml, text/xml, */*' },
    signal: AbortSignal.timeout(TIEMPO_ESPERA_MS),
  });
  if (!respuesta.ok) throw new Error(`HTTP ${respuesta.status}`);
  return leerItems(await respuesta.text(), fuente);
}

/* ------------------------------ Programa ------------------------------ */
async function principal() {
  let anteriores = [];
  try {
    anteriores = JSON.parse(await readFile(ARCHIVO, 'utf8')).noticias || [];
  } catch { /* primera vez */ }

  const resultados = await Promise.allSettled(FUENTES.map(descargar));
  const estado = [];
  const nuevas = [];
  resultados.forEach((r, i) => {
    const f = FUENTES[i];
    const nombre = f.nombre || `Google Noticias (${f.genero})`;
    if (r.status === 'fulfilled') {
      nuevas.push(...r.value);
      estado.push({ fuente: nombre, genero: f.genero, ok: true, cantidad: r.value.length });
      console.log(`✔ ${nombre}: ${r.value.length}`);
    } else {
      estado.push({ fuente: nombre, genero: f.genero, ok: false, error: String(r.reason?.message || r.reason) });
      console.log(`✘ ${nombre}: ${r.reason?.message || r.reason}`);
    }
  });

  const limite = Date.now() - HORAS_A_GUARDAR * 3600 * 1000;
  const ahora = Date.now() + 10 * 60 * 1000; // ignora fechas "del futuro"
  const vistos = new Set();
  const titulos = new Set();
  const porGenero = {};
  const final = [];

  // Primero las nuevas (en orden de prioridad de fuentes), después las que ya teníamos.
  for (const n of [...nuevas, ...anteriores]) {
    const t = new Date(n.fecha).getTime();
    if (t < limite || t > ahora) continue;
    const clave = normalizar(n.titulo);
    if (vistos.has(n.id) || titulos.has(clave)) continue;
    vistos.add(n.id);
    titulos.add(clave);
    final.push(n);
  }

  final.sort((a, b) => b.fecha.localeCompare(a.fecha));
  const recortado = final.filter((n) => {
    porGenero[n.genero] = (porGenero[n.genero] || 0) + 1;
    return porGenero[n.genero] <= MAX_POR_GENERO;
  });

  if (!recortado.length) {
    console.log('No se consiguió ninguna noticia; no se modifica el archivo.');
    process.exitCode = 1;
    return;
  }

  await mkdir(new URL('.', ARCHIVO), { recursive: true });
  await writeFile(ARCHIVO, `${JSON.stringify({
    actualizado: new Date().toISOString(),
    fuentes: estado,
    noticias: recortado,
  }, null, 1)}\n`);
  console.log(`Guardadas ${recortado.length} noticias.`);
}

principal();
