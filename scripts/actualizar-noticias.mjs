/*
 * actualizar-noticias.mjs — Junta noticias de Rosario Central y las guarda en
 * datos/noticias.json. Si hay noticias nuevas, manda una notificación al celular
 * (con la app ntfy). Lo corre GitHub Actions cada 5 minutos
 * (ver .github/workflows/noticias.yml). Solo necesita Node 20+.
 *
 * Para probarlo a mano:  node scripts/actualizar-noticias.mjs
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const ARCHIVO = new URL('../datos/noticias.json', import.meta.url);
const TEMA = 'rosario-central';
const DIAS_A_GUARDAR = 7;
const MAXIMO = 250;
const TIEMPO_ESPERA_MS = 12000;
const MAX_PAGINAS_POR_VUELTA = 150; // cuántas notas abrir para buscar su foto
const TEMA_NTFY = process.env.NTFY_TOPIC || '';
const ICONO = 'https://feligalacho-collab.github.io/CARC/icono-180.png';

const bing = (q) => `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setmkt=es-AR&setlang=es`;
const google = (q) => `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=es-419&gl=AR&ceid=AR:es-419`;

/*
 * Fuentes. Primero los diarios directos (traen foto y link real), después los buscadores.
 * Si una fuente falla, las demás siguen funcionando.
 */
const FUENTES = [
  { nombre: 'Olé', url: 'https://www.ole.com.ar/rss/ultimas-noticias/' },
  { nombre: 'Olé', url: 'https://www.ole.com.ar/rss/futbol-primera/' },
  { nombre: 'La Capital', url: 'https://www.lacapital.com.ar/rss/ovacion.xml' },
  { nombre: 'La Capital', url: 'https://www.lacapital.com.ar/rss/home.xml' },
  { nombre: 'El Ciudadano', url: 'https://www.elciudadanoweb.com/feed/' },
  { nombre: 'ESPN', url: 'https://www.espn.com.ar/espn/rss/futbol/news' },
  { nombre: 'Clarín', url: 'https://www.clarin.com/rss/deportes/' },
  { nombre: 'Infobae', url: 'https://www.infobae.com/arc/outboundfeeds/rss/category/deportes/' },
  { nombre: 'La Nación', url: 'https://www.lanacion.com.ar/arc/outboundfeeds/rss/category/deportes/?outputType=xml' },
  { nombre: 'Bing Noticias', url: bing('"Rosario Central"') },
  { nombre: 'Bing Noticias', url: bing('Rosario Central canalla') },
  { nombre: 'Bing Noticias', url: bing('"Rosario Central" Libertadores OR Sudamericana OR "Copa Argentina" OR "Liga Profesional"') },
  { nombre: 'Google Noticias', url: google('"Rosario Central" when:7d') },
  { nombre: 'Google Noticias', url: google('"Rosario Central" (site:ole.com.ar OR site:espn.com.ar OR site:tycsports.com) when:7d') },
  { nombre: 'Google Noticias', url: google('"Rosario Central" (site:lacapital.com.ar OR site:rosario3.com OR site:rosariocentral.com) when:7d') },
  { nombre: 'Google Noticias', url: google('"No hay guerreros sin heridas" OR "canallas" Central when:7d') },
  // Videos del canal oficial del club en YouTube.
  { nombre: 'Rosario Central', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCRIiYwaYzI_8cvzkjdScK_Q', video: true },
];

/* ------------------------ ¿Es una noticia de Central? ------------------------ */
const SEGURO_CENTRAL = /rosario central|\bcanalla(s)?\b|arroyito|gigante de arroyito|\bcarc\b/i;
const OTRO_CENTRAL = /central c[óo]rdoba|banco central|central norte|central ballester|centroam|am[ée]rica central|estaci[óo]n central|central nuclear|central (t[ée]rmica|hidroel)|asia central|europa central|central park|comit[ée] central|gobierno central|\bbcra\b/i;
const CONTEXTO_FUTBOL = /rosario|f[úu]tbol|liga|copa|partido|\bdt\b|t[ée]cnico|\bgol|refuerzo|hincha|plantel|arquero|delantero|defensor|volante/i;

function esDeCentral(texto) {
  if (SEGURO_CENTRAL.test(texto)) return true;
  return /\bcentral\b/i.test(texto) && !OTRO_CENTRAL.test(texto) && CONTEXTO_FUTBOL.test(texto);
}

// Etiqueta según el torneo o el tema.
const ETIQUETAS = [
  ['libertadores', /libertadores/i],
  ['sudamericana', /sudamericana/i],
  ['copa-argentina', /copa argentina/i],
  ['clasico', /cl[áa]sico|newell|[ñn]ubel|\blepra\b/i],
  ['liga', /liga profesional|torneo (apertura|clausura)|\bapertura\b|\bclausura\b|copa de la liga|fecha \d+|trofeo de campeones/i],
  ['mercado', /refuerzo|mercado de pases|fichaje|transferencia|pr[ée]stamo|renov[óoa]|incorpor/i],
  ['femenino', /femenin[oa]|las canallas/i],
  ['inferiores', /reserva|inferiores|juveniles|sub[- ]?\d\d/i],
];
const etiquetar = (texto) => (ETIQUETAS.find(([, re]) => re.test(texto)) || [null])[0];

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
  t = decodificar(t).replace(/<[^>]*>/g, ' ');
  return decodificar(t).replace(/\s+/g, ' ').trim();
}
function etiqueta(item, nombre) {
  const m = item.match(new RegExp(`<${nombre}\\b[^>]*>([\\s\\S]*?)<\\/${nombre}>`, 'i'));
  return m ? m[1] : '';
}
function imagenDelItem(item) {
  const patrones = [
    /<media:content[^>]+url="([^"]+)"/i,
    /<media:thumbnail[^>]+url="([^"]+)"/i,
    /<enclosure[^>]+url="([^"]+)"[^>]+type="image/i,
    /<enclosure[^>]+type="image[^"]*"[^>]+url="([^"]+)"/i,
    /<News:Image>([^<]+)<\/News:Image>/i,
    /<img[^>]+src=["']([^"']+)["']/i,
    /&lt;img[^&]+src=(?:&quot;|")([^&"]+)/i,
  ];
  for (const p of patrones) {
    const m = item.match(p);
    if (!m) continue;
    let url = decodificar(m[1]).trim();
    if (/bing\.com\/th/.test(url)) url = `${url.replace(/^http:/, 'https:')}&w=800&h=800&c=7`;
    if (/^https:\/\//.test(url)) return url;
  }
  return null;
}
const normalizar = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
const idDe = (texto) => createHash('sha1').update(texto).digest('hex').slice(0, 12);

function leerItems(xml, fuente) {
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  return items.map((item) => {
    let link = textoPlano(etiqueta(item, 'link')) || textoPlano(etiqueta(item, 'guid'));
    // Bing manda el link real escondido en el parámetro "url".
    try {
      const u = new URL(link);
      if (u.hostname.endsWith('bing.com') && u.searchParams.get('url')) link = u.searchParams.get('url');
    } catch { /* link raro */ }

    const medio = textoPlano(etiqueta(item, 'source')) || textoPlano(etiqueta(item, 'News:Source')) || fuente.nombre;
    let titulo = textoPlano(etiqueta(item, 'title'));
    if (titulo.endsWith(` - ${medio}`)) titulo = titulo.slice(0, -(medio.length + 3));
    const esGoogle = link.includes('news.google.com');
    let resumen = esGoogle ? '' : textoPlano(etiqueta(item, 'description'));
    if (resumen.length > 300) resumen = `${resumen.slice(0, 297).replace(/\s+\S*$/, '')}…`;
    const fecha = new Date(textoPlano(etiqueta(item, 'pubDate')) || textoPlano(etiqueta(item, 'dc:date')));
    const texto = `${titulo} ${resumen}`;

    return {
      id: idDe(normalizar(titulo)),
      titulo,
      resumen,
      link,
      fuente: medio,
      fecha: Number.isNaN(fecha.getTime()) ? new Date().toISOString() : fecha.toISOString(),
      etiqueta: etiquetar(texto),
      imagen: imagenDelItem(item),
      _central: esDeCentral(texto),
    };
  }).filter((n) => n.titulo && n._central && /^https?:\/\//.test(n.link)
    && !/[\u0400-\u04ff\u3040-\u30ff\u4e00-\u9fff\uac00-\ud7af]/.test(n.titulo));
}

async function pedir(url, ms = TIEMPO_ESPERA_MS) {
  return fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36',
      Accept: 'text/html,application/rss+xml,application/xml,text/xml,*/*',
      'Accept-Language': 'es-AR,es;q=0.9',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(ms),
  });
}

/** Videos de YouTube (formato Atom). Todos son del club, así que no se filtran. */
function leerVideos(xml, fuente) {
  const entradas = xml.match(/<entry\b[\s\S]*?<\/entry>/gi) || [];
  return entradas.map((e) => {
    const titulo = textoPlano(etiqueta(e, 'title'));
    const video = textoPlano(etiqueta(e, 'yt:videoId'));
    const resumen = textoPlano(etiqueta(e, 'media:description')).split('\n')[0].slice(0, 280);
    return {
      id: idDe(`video ${video}`),
      titulo,
      resumen,
      link: `https://www.youtube.com/watch?v=${video}`,
      fuente: fuente.nombre,
      fecha: new Date(textoPlano(etiqueta(e, 'published')) || Date.now()).toISOString(),
      etiqueta: etiquetar(`${titulo} ${resumen}`),
      imagen: `https://i.ytimg.com/vi/${video}/hqdefault.jpg`,
      tipo: 'video',
      revisada: 2,
      _central: true,
    };
  }).filter((v) => v.titulo && v.link.length > 32);
}

async function descargar(fuente) {
  const r = await pedir(fuente.url);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const xml = await r.text();
  return fuente.video ? leerVideos(xml, fuente) : leerItems(xml, fuente);
}

/* ------------- Abrir la nota para conseguir su foto (og:image) ------------- */
function meta(html, nombre) {
  const a = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${nombre}["'][^>]+content=["']([^"']+)["']`, 'i'));
  const b = html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${nombre}["']`, 'i'));
  return decodificar((a || b || [])[1] || '');
}

/*
 * Google Noticias no da el link real de la nota. Este es el mismo paso que hace
 * la página de Google cuando tocás una noticia: le pide el link real a su servidor.
 */
async function linkRealDeGoogle(link) {
  const id = link.match(/\/articles\/([^?/]+)/)?.[1];
  if (!id) return null;
  const r = await pedir(`https://news.google.com/articles/${id}`, 8000);
  if (!r.ok) return null;
  const html = await r.text();
  const firma = html.match(/data-n-a-sg="([^"]+)"/)?.[1];
  const hora = html.match(/data-n-a-ts="([^"]+)"/)?.[1];
  if (!firma || !hora) return null;
  const pedido = `["garturlreq",[["X","X",["X","X"],null,null,1,1,"US:en",null,1,null,null,null,null,null,0,1],"X","X",1,[1,1,1],1,1,null,0,0,null,0],"${id}",${hora},"${firma}"]`;
  const r2 = await fetch('https://news.google.com/_/DotsSplashUi/data/batchexecute', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', 'User-Agent': 'Mozilla/5.0' },
    body: `f.req=${encodeURIComponent(JSON.stringify([[['Fbv4je', pedido, null, 'generic']]]))}`,
    signal: AbortSignal.timeout(8000),
  });
  if (!r2.ok) return null;
  const partes = (await r2.text()).split('\n\n');
  const datos = JSON.parse(partes[1]);
  const fila = datos.find((x) => x[0] === 'wrb.fr');
  const url = fila && JSON.parse(fila[2])[1];
  return typeof url === 'string' && /^https?:\/\//.test(url) ? url : null;
}

async function completarConLaNota(n) {
  try {
    if (n.link.includes('news.google.com')) {
      const real = await linkRealDeGoogle(n.link).catch(() => null);
      if (real) n.link = real;
    }
    const r = await pedir(n.link, 8000);
    if (!r.ok) return;
    if (!r.url.includes('news.google.com')) n.link = r.url;
    const html = (await r.text()).slice(0, 400000);
    const img = meta(html, 'og:image') || meta(html, 'twitter:image');
    if (img) {
      const absoluta = new URL(img, r.url).href;
      if (absoluta.startsWith('https://')) n.imagen = absoluta;
    }
    if (!n.resumen) {
      const d = meta(html, 'og:description');
      if (d && !/google/i.test(d)) n.resumen = d.slice(0, 300);
    }
  } catch { /* la nota no respondió: queda como está */ }
}

async function enParalelo(lista, cantidad, fn) {
  const cola = [...lista];
  await Promise.all(Array.from({ length: cantidad }, async () => {
    while (cola.length) await fn(cola.shift());
  }));
}

/* ------------------------------ Notificar ------------------------------ */
async function notificar(nuevas) {
  if (!TEMA_NTFY || !nuevas.length) return;
  const enviar = (cuerpo) => fetch('https://ntfy.sh/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic: TEMA_NTFY, icon: ICONO, tags: ['blue_heart', 'yellow_heart'], ...cuerpo }),
    signal: AbortSignal.timeout(10000),
  }).then((r) => console.log(`Notificación: HTTP ${r.status}`)).catch((e) => console.log(`Notificación falló: ${e.message}`));

  const primeras = nuevas.slice(0, 3);
  for (const n of primeras) {
    await enviar({
      title: `Central al Día · ${n.fuente}`,
      message: n.titulo,
      click: n.link,
      ...(n.imagen ? { attach: n.imagen } : {}),
    });
  }
  if (nuevas.length > primeras.length) {
    await enviar({
      title: 'Central al Día',
      message: `Hay ${nuevas.length - primeras.length} noticias nuevas más de Central`,
      click: 'https://feligalacho-collab.github.io/CARC/',
    });
  }
}

/* ------------------------------ Programa ------------------------------ */
async function principal() {
  let anterior = null;
  try { anterior = JSON.parse(await readFile(ARCHIVO, 'utf8')); } catch { /* primera vez */ }
  const anteriores = anterior?.tema === TEMA ? anterior.noticias : [];
  const yaConocidas = new Set(anteriores.map((n) => n.id));

  const resultados = await Promise.allSettled(FUENTES.map(descargar));
  const estado = [];
  const nuevasCrudas = [];
  resultados.forEach((r, i) => {
    const f = FUENTES[i];
    if (r.status === 'fulfilled') {
      nuevasCrudas.push(...r.value);
      estado.push({ fuente: f.nombre, url: f.url, ok: true, cantidad: r.value.length });
      console.log(`✔ ${f.nombre}: ${r.value.length}  ${f.url}`);
    } else {
      estado.push({ fuente: f.nombre, url: f.url, ok: false, error: String(r.reason?.message || r.reason) });
      console.log(`✘ ${f.nombre}: ${r.reason?.message || r.reason}  ${f.url}`);
    }
  });

  const limite = Date.now() - DIAS_A_GUARDAR * 864e5;
  const futuro = Date.now() + 10 * 60 * 1000;
  const porId = new Map();
  for (const n of [...anteriores, ...nuevasCrudas]) {
    const t = Date.parse(n.fecha);
    if (t < limite || t > futuro) continue;
    const { _central, ...limpia } = n;
    const existente = porId.get(n.id);
    if (!existente) porId.set(n.id, limpia);
    else {
      // Si la misma noticia vino de otra fuente con foto o link real, la completamos.
      if (!existente.imagen && limpia.imagen) existente.imagen = limpia.imagen;
      if (existente.link.includes('news.google.com') && !limpia.link.includes('news.google.com')) {
        existente.link = limpia.link;
        existente.fuente = limpia.fuente;
      }
      if (!existente.resumen && limpia.resumen) existente.resumen = limpia.resumen;
    }
  }

  const final = [...porId.values()].sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, MAXIMO);

  // Buscar la foto de las notas nuevas (y de las que no tienen foto grande).
  const sinFoto = final
    .filter((n) => !yaConocidas.has(n.id) || !n.imagen || n.imagen.includes('bing.com/th') || n.link.includes('news.google.com'))
    .filter((n) => n.revisada !== 2)
    .slice(0, MAX_PAGINAS_POR_VUELTA);
  await enParalelo(sinFoto, 8, async (n) => { await completarConLaNota(n); n.revisada = 2; });

  if (!final.length) {
    console.log('No se consiguió ninguna noticia de Central; no se modifica el archivo.');
    return;
  }

  // ¿Cambió algo? Si no, no tocamos el archivo (así no se llenan los commits).
  const huella = (lista) => lista.map((n) => `${n.id}|${n.imagen || ''}|${n.link}|${n.revisada || 0}`).join('\n');
  if (anterior?.tema === TEMA && huella(final) === huella(anteriores)) {
    console.log('Sin noticias nuevas.');
    return;
  }

  // Notificar solo noticias nuevas y recientes (y no la primera vez, para no mandar 100 avisos).
  const nuevas = anterior?.tema === TEMA
    ? final.filter((n) => !yaConocidas.has(n.id) && Date.now() - Date.parse(n.fecha) < 3 * 3600e3)
    : [];
  console.log(`Noticias nuevas para avisar: ${nuevas.length}`);
  await notificar(nuevas);
  // El robot de notificaciones (scripts/robot.mjs) lee este archivo para avisar al celu.
  if (process.env.NUEVAS_ARCHIVO) {
    await writeFile(process.env.NUEVAS_ARCHIVO, JSON.stringify(nuevas.slice(0, 5).map(({ titulo, fuente, link, imagen, tipo }) => ({ titulo, fuente, link, imagen, tipo }))));
  }

  await mkdir(new URL('.', ARCHIVO), { recursive: true });
  await writeFile(ARCHIVO, `${JSON.stringify({
    tema: TEMA,
    actualizado: new Date().toISOString(),
    fuentes: estado,
    noticias: final,
  }, null, 1)}\n`);
  console.log(`Guardadas ${final.length} noticias de Central.`);
}

principal();
