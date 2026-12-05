/*
 * robot.mjs — El "servidor" de la app. Corre en GitHub Actions cada 5 minutos, después de
 * buscar noticias y partidos, y usa una cuenta especial de Firebase (la del robot) para:
 *   1. Mandar notificaciones al celu: noticias nuevas, mensajes sin leer y goles de Central.
 *   2. Cargar los partidos en la base de datos (para que el prode cierre a tiempo).
 *   3. Calcular los puntos del prode y el ranking.
 *   4. Abrir la encuesta "¿Quién fue la figura?" y contar los votos.
 *   5. Dar las insignias (Hincha fundador, Top del prode) y el número de hincha.
 *
 * Necesita el secreto ROBOT_CLAVE (GitHub → Settings → Secrets and variables → Actions).
 * Si no está, no hace nada.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import webpush from 'web-push';

const EMULADOR = process.env.FIREBASE_EMULADOR === '1';
const PROYECTO = process.env.FIREBASE_PROYECTO || 'central-al-dia';
const API_KEY = process.env.FIREBASE_API_KEY || 'AIzaSyD4TBpuzmUOtbuebhpUSw55I3x3aqwzxLc';
const MAIL = process.env.ROBOT_MAIL || 'robot@central-al-dia.app';
const CLAVE = process.env.ROBOT_CLAVE || '';
const APP = 'https://feligalacho-collab.github.io/CARC/';
const ICONO = `${APP}icono-192.png`;
const CENTRAL = '17';

const AUTH = EMULADOR ? 'http://127.0.0.1:9099/identitytoolkit.googleapis.com' : 'https://identitytoolkit.googleapis.com';
const BASE = `${EMULADOR ? 'http://127.0.0.1:8080' : 'https://firestore.googleapis.com'}/v1/projects/${PROYECTO}/databases/(default)/documents`;
let token = '';

/* -------------------------- Firestore por REST -------------------------- */
function aFs(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, aFs(x)])) } };
}
function deFs(v) {
  if (!v) return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(deFs);
  if ('mapValue' in v) return campos(v.mapValue.fields || {});
  return null;
}
const campos = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, x]) => [k, deFs(x)]));
const docDe = (d) => ({ id: d.name.split('/').pop(), ...campos(d.fields) });

async function pedir(metodo, url, cuerpo) {
  const r = await fetch(url, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  if (r.status === 404 && metodo === 'GET') return null;
  const t = await r.text();
  if (!r.ok) throw new Error(`${metodo} ${url.replace(BASE, '')} → ${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : {};
}
const leer = async (ruta) => { const d = await pedir('GET', `${BASE}/${ruta}`); return d ? docDe(d) : null; };
const guardar = (ruta, datos) => pedir('PATCH', `${BASE}/${ruta}`, { fields: aFs(datos).mapValue.fields });
async function actualizar(ruta, datos) {
  const mascara = Object.keys(datos).map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  return pedir('PATCH', `${BASE}/${ruta}?${mascara}&currentDocument.exists=true`, { fields: aFs(datos).mapValue.fields });
}
const borrar = (ruta) => pedir('DELETE', `${BASE}/${ruta}`);
async function listar(ruta) {
  const todos = [];
  let pagina = '';
  do {
    const d = await pedir('GET', `${BASE}/${ruta}?pageSize=300${pagina ? `&pageToken=${pagina}` : ''}`);
    (d?.documents || []).forEach((x) => todos.push(docDe(x)));
    pagina = d?.nextPageToken || '';
  } while (pagina);
  return todos;
}
async function consultar(coleccion, filtros) {
  const where = filtros.length === 1 ? { fieldFilter: filtros[0] }
    : { compositeFilter: { op: 'AND', filters: filtros.map((f) => ({ fieldFilter: f })) } };
  const r = await pedir('POST', `${BASE}:runQuery`, { structuredQuery: { from: [{ collectionId: coleccion }], where } });
  return (r || []).filter((x) => x.document).map((x) => docDe(x.document));
}

/* ------------------------------ Notificaciones ------------------------------ */
let suscripciones = null;
async function todasLasSuscripciones() {
  if (!suscripciones) suscripciones = await listar('suscripciones');
  return suscripciones;
}
async function enviar(subs, aviso) {
  let ok = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({ icon: ICONO, url: APP, ...aviso }),
        { TTL: 6 * 3600, urgency: aviso.urgente ? 'high' : 'normal', topic: aviso.tag ? createHash('sha1').update(aviso.tag).digest('hex').slice(0, 32) : undefined },
      );
      ok += 1;
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) {
        await borrar(`suscripciones/${s.id}`).catch(() => {});
        suscripciones = suscripciones.filter((x) => x.id !== s.id);
      } else console.log(`Push falló (${e.statusCode || e.message})`);
    }
  }
  return ok;
}
const quiere = (s, tema) => s.temas?.[tema] !== false;

/* -------------------------------- Partidos -------------------------------- */
const marcador = (p) => `${p.local.nombre} ${p.local.goles ?? 0} - ${p.visitante.goles ?? 0} ${p.visitante.nombre}`;
const huella = (x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 16);

async function cargarPartidos(datos, estado) {
  const lista = [datos.actual, ...(datos.proximos || []), ...(datos.ultimos || [])].filter(Boolean);
  const vistos = new Set();
  estado.partidos ??= {};
  for (const p of lista) {
    if (vistos.has(p.id)) continue;
    vistos.add(p.id);
    const doc = {
      fecha: new Date(p.fecha), estado: p.estado, torneo: p.torneo || '', fase: p.fase || '',
      local: { id: p.local.id, nombre: p.local.nombre, logo: p.local.logo, goles: p.local.goles },
      visitante: { id: p.visitante.id, nombre: p.visitante.nombre, logo: p.visitante.logo, goles: p.visitante.goles },
    };
    const h = huella(doc);
    if (estado.partidos[p.id]?.h === h) continue;
    await guardar(`partidos/${p.id}`, doc);
    estado.partidos[p.id] = { ...(estado.partidos[p.id] || {}), h };
  }
}

/** Avisos del partido: recordatorio del prode, arranque, goles y final. */
async function avisosDelPartido(p, estado) {
  if (!p) return;
  const e = estado.partidos[p.id] ||= {};
  const avisos = [];
  const centralLocal = p.local.id === CENTRAL;
  const rival = centralLocal ? p.visitante.nombre : p.local.nombre;
  const faltan = Date.parse(p.fecha) - Date.now();
  const url = `${APP}#partidos`;

  if (p.estado === 'programado' && faltan > 0 && faltan < 3 * 3600e3 && !e.recordatorio) {
    e.recordatorio = true;
    const ex = await leer(`extras/${p.id}`).catch(() => null);
    const tv = ex?.tv || p.tv?.canales?.join(' / ');
    avisos.push({ title: `⏰ Hoy juega Central vs ${rival}`, body: `${tv ? `📺 ${tv}. ` : ''}¿Cómo sale? Cargá tu pronóstico en el prode antes de que arranque.`, url, tag: `prode-${p.id}` });
  }
  if (p.estado === 'en_vivo' && !e.arranco) {
    e.arranco = true;
    avisos.push({ title: '🔵🟡 ¡Arrancó el partido!', body: `${p.local.nombre} vs ${p.visitante.nombre}${p.torneo ? ` · ${p.torneo}` : ''}`, url, tag: `partido-${p.id}`, urgente: true });
  }
  const gl = p.local.goles ?? 0;
  const gv = p.visitante.goles ?? 0;
  if ((p.estado === 'en_vivo' || p.estado === 'final') && e.gl !== undefined && (gl > e.gl || gv > e.gv)) {
    const golCentral = (centralLocal && gl > e.gl) || (!centralLocal && gv > e.gv);
    avisos.push({
      title: golCentral ? '⚽ ¡¡GOOOL DE CENTRAL!! 💙💛' : `⚽ Gol de ${rival}`,
      body: marcador(p), url, tag: `partido-${p.id}`, urgente: true,
    });
  }
  if (p.estado === 'en_vivo' || p.estado === 'final') { e.gl = gl; e.gv = gv; }
  if (p.estado === 'final' && !e.termino) {
    e.termino = true;
    const cg = centralLocal ? gl : gv;
    const rg = centralLocal ? gv : gl;
    const titulo = cg > rg ? '🏆 ¡Ganó Central!' : cg === rg ? '🤝 Terminó empatado' : 'Terminó el partido';
    avisos.push({ title: titulo, body: `${marcador(p)}. ¿Quién fue la figura? Votá en la app.`, url, tag: `partido-${p.id}` });
  }
  if (!avisos.length) return;
  const subs = (await todasLasSuscripciones()).filter((s) => quiere(s, 'partidos'));
  for (const a of avisos) console.log(`Aviso de partido "${a.title}": ${await enviar(subs, a)} enviados`);
}

/* ---------------------------------- Prode ---------------------------------- */
function puntos(pr, p) {
  const gl = p.local.goles ?? 0;
  const gv = p.visitante.goles ?? 0;
  if (pr.local === gl && pr.visitante === gv) return 3;
  return Math.sign(pr.local - pr.visitante) === Math.sign(gl - gv) ? 1 : 0;
}
async function puntuarProde(datos, estado) {
  estado.puntuados ??= [];
  for (const p of datos.ultimos || []) {
    if (p.estado !== 'final' || estado.puntuados.includes(p.id)) continue;
    if (Date.now() - Date.parse(p.fecha) > 20 * 864e5) { estado.puntuados.push(p.id); continue; }
    const pronosticos = await listar(`prode/${p.id}/pronosticos`);
    for (const pr of pronosticos) {
      const pts = puntos(pr, p);
      const r = (await leer(`ranking/${pr.id}`)) || { puntos: 0, jugados: 0, exactos: 0, aciertos: 0 };
      const perfil = await leer(`usuarios/${pr.id}`);
      if (!perfil) continue;
      await guardar(`ranking/${pr.id}`, {
        puntos: (r.puntos || 0) + pts,
        jugados: (r.jugados || 0) + 1,
        exactos: (r.exactos || 0) + (pts === 3 ? 1 : 0),
        aciertos: (r.aciertos || 0) + (pts > 0 ? 1 : 0),
        nombre: perfil.nombre, usuario: perfil.usuario,
        ultimo: { partido: marcador(p), puntos: pts },
      });
    }
    estado.puntuados.push(p.id);
    estado.puntuados = estado.puntuados.slice(-50);
    console.log(`Prode puntuado: ${marcador(p)} (${pronosticos.length} pronósticos)`);
  }
}

/* ---------------------------- Encuesta de la figura ---------------------------- */
async function encuestas(datos, estado) {
  estado.encuestas ??= [];
  const p = (datos.ultimos || [])[0];
  if (p && p.estado === 'final' && Date.now() - Date.parse(p.fecha) < 3 * 864e5 && !estado.encuestas.includes(p.id)) {
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${p.liga}/summary?event=${p.id}`, { signal: AbortSignal.timeout(15000) })
      .then((x) => x.json()).catch(() => null);
    const plantel = (r?.rosters || []).find((x) => String(x.team?.id) === CENTRAL);
    const jugaron = (plantel?.roster || []).filter((j) => j.starter || j.subbedIn).map((j) => j.athlete?.displayName).filter(Boolean);
    if (jugaron.length >= 5) {
      await guardar(`encuestas/${p.id}`, {
        pregunta: '¿Quién fue la figura de Central?',
        partido: marcador(p),
        opciones: jugaron.slice(0, 20),
        cierra: new Date(Date.parse(p.fecha) + 4 * 864e5),
        creada: new Date(),
        resultados: {},
        votos: 0,
      });
      estado.encuestas.push(p.id);
      estado.encuestas = estado.encuestas.slice(-20);
      console.log(`Encuesta abierta: ${marcador(p)}`);
    }
  }
  // Contar los votos de las encuestas abiertas (cada 10 minutos alcanza).
  if (Date.now() - (estado.conteo || 0) < 10 * 60e3) return;
  estado.conteo = Date.now();
  for (const id of estado.encuestas.slice(-3)) {
    const enc = await leer(`encuestas/${id}`);
    if (!enc || Date.now() - enc.cierra.getTime() > 864e5) continue;
    const votos = await listar(`encuestas/${id}/votos`);
    const resultados = {};
    votos.forEach((v) => { resultados[v.opcion] = (resultados[v.opcion] || 0) + 1; });
    if (votos.length !== enc.votos) await actualizar(`encuestas/${id}`, { resultados, votos: votos.length });
  }
}

/* ------------------------- Número de hincha e insignias ------------------------- */
async function insignias(estado) {
  if (Date.now() - (estado.insignias || 0) < 30 * 60e3) return; // cada media hora
  estado.insignias = Date.now();
  const usuarios = (await listar('usuarios')).sort((a, b) => (a.creado?.getTime() || 0) - (b.creado?.getTime() || 0));
  const top = (await listar('ranking')).filter((r) => r.puntos > 0).sort((a, b) => b.puntos - a.puntos).slice(0, 3).map((r) => r.id);
  let siguiente = Math.max(0, ...usuarios.map((u) => u.numero || 0)) + 1;
  for (const u of usuarios) {
    const numero = u.numero || siguiente++;
    const lista = [];
    if (numero <= 100) lista.push('fundador');
    if (top.includes(u.id)) lista.push('prode');
    if (numero !== u.numero || JSON.stringify(lista) !== JSON.stringify(u.insignias || [])) {
      await actualizar(`usuarios/${u.id}`, { numero, insignias: lista });
    }
  }
}

/* ----------------------------- Mensajes sin leer ----------------------------- */
async function avisosDeMensajes(estado) {
  const desde = estado.chatsDesde ? new Date(estado.chatsDesde) : new Date(Date.now() - 10 * 60e3);
  const chats = await consultar('chats', [{ field: { fieldPath: 'actualizado' }, op: 'GREATER_THAN', value: aFs(desde) }]);
  let hasta = desde.getTime();
  const nombres = {};
  for (const c of chats) {
    hasta = Math.max(hasta, c.actualizado.getTime());
    const de = c.ultimo?.de;
    const para = (c.miembros || []).find((m) => m !== de);
    if (!para || (c.leido?.[para]?.getTime?.() || 0) >= c.actualizado.getTime()) continue;
    nombres[de] ??= (await leer(`usuarios/${de}`))?.nombre || 'Alguien';
    const subs = (await todasLasSuscripciones()).filter((s) => s.uid === para && quiere(s, 'mensajes'));
    if (!subs.length) continue;
    await enviar(subs, {
      title: `💬 ${nombres[de]}`,
      body: c.ultimo?.texto || 'Te mandó un mensaje',
      url: `${APP}?chat=${de}`,
      tag: `chat-${c.id}`,
    });
  }
  estado.chatsDesde = new Date(hasta).toISOString();
}

/* ------------------------------ Noticias nuevas ------------------------------ */
async function avisosDeNoticias() {
  let nuevas = [];
  try { nuevas = JSON.parse(await readFile(process.env.NUEVAS_ARCHIVO || '/tmp/nuevas.json', 'utf8')); } catch { return; }
  if (!nuevas.length) return;
  const todas = await todasLasSuscripciones();
  // Las de entradas van aparte, para los que se anotaron en "Entradas".
  const deEntradas = nuevas.filter((n) => ENTRADAS.test(n.titulo) && VENTA.test(n.titulo));
  if (deEntradas.length) {
    const subsE = todas.filter((s) => quiere(s, 'entradas'));
    for (const n of deEntradas.slice(0, 2)) {
      await enviar(subsE, { title: '🎟️ Entradas para ver a Central', body: n.titulo, url: n.link, tag: `entradas-${huella(n.link)}`, urgente: true });
    }
    console.log(`Avisos de entradas: ${deEntradas.length}`);
    nuevas = nuevas.filter((n) => !deEntradas.includes(n));
    if (!nuevas.length) return;
  }
  const subs = todas.filter((s) => quiere(s, 'noticias'));
  if (!subs.length) return;
  for (const n of nuevas.slice(0, 2)) {
    await enviar(subs, {
      title: `${n.tipo === 'video' ? '🎬' : '📰'} ${n.fuente}`,
      body: n.titulo,
      url: n.link,
      image: n.imagen || undefined,
      tag: `noticia-${huella(n.link)}`,
    });
  }
  if (nuevas.length > 2) {
    await enviar(subs, { title: 'Central al Día', body: `Hay ${nuevas.length - 2} noticias nuevas más de Central`, url: APP, tag: 'noticias' });
  }
  console.log(`Avisos de noticias enviados a ${subs.length} celulares`);
}

const ENTRADAS = /\bentradas?\b|\bticket/i;
const VENTA = /venta|socios|precio|valor|c[oó]mo (comprar|conseguir|sacar)|agotad|expendio|ubicaciones|cupos?\b|se (venden|consiguen)/i;
const hoyAR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

/* ----------------------- Entradas cargadas en la app ----------------------- */
async function avisosDeEntradasCargadas(datos, estado) {
  const p = [datos.actual, ...(datos.proximos || [])].find((x) => x && x.estado !== 'final');
  if (!p) return;
  const ex = await leer(`extras/${p.id}`);
  const e = ex?.entradas;
  if (!e || e.estado !== 'venta') return;
  estado.entradasAvisadas ??= {};
  const h = huella(e);
  if (estado.entradasAvisadas[p.id] === h) return;
  estado.entradasAvisadas = { [p.id]: h };
  const rival = p.local.id === CENTRAL ? p.visitante.nombre : p.local.nombre;
  const subs = (await todasLasSuscripciones()).filter((s) => quiere(s, 'entradas'));
  const n = await enviar(subs, {
    title: '🎟️ ¡Salieron las entradas!', body: `Central vs ${rival}${e.texto ? `: ${e.texto}` : ''}`.slice(0, 180),
    url: `${APP}#partidos`, tag: `entradas-${p.id}`, urgente: true,
  });
  console.log(`Aviso de entradas cargadas: ${n} enviados`);
}

/* ---------------------------- Pases confirmados ---------------------------- */
async function avisosDePases(estado) {
  const pases = await listar('pases');
  const verdes = pases.filter((x) => x.estado === 'verde');
  if (!estado.pasesVerdes) { estado.pasesVerdes = verdes.map((x) => x.id); return; }
  const nuevos = verdes.filter((x) => !estado.pasesVerdes.includes(x.id));
  estado.pasesVerdes = verdes.map((x) => x.id).slice(-200);
  if (!nuevos.length) return;
  const subs = (await todasLasSuscripciones()).filter((s) => quiere(s, 'pases'));
  for (const x of nuevos.slice(0, 3)) {
    const llega = x.tipo !== 'se_va';
    await enviar(subs, {
      title: llega ? '🟢 ¡Confirmado! Refuerzo para Central' : '🟢 Confirmado: se va de Central',
      body: `${x.jugador}${x.club ? (llega ? ` (viene de ${x.club})` : ` (se va a ${x.club})`) : ''}`,
      url: `${APP}#pases`, tag: `pase-${x.id}`,
    });
  }
  console.log(`Pases confirmados avisados: ${nuevos.length}`);
}

/* --------------------- Central en 1 minuto (cada mañana) --------------------- */
async function resumenDiario(datos, estado) {
  const h = new Date().getUTCHours();
  if (h < 12 || h > 14 || estado.resumen === hoyAR()) return; // 9 a 11 de la mañana en Argentina
  estado.resumen = hoyAR();
  let noticias = [];
  try { noticias = JSON.parse(await readFile(new URL('../datos/noticias.json', import.meta.url), 'utf8')).noticias || []; } catch { /* nada */ }
  const recientes = noticias.filter((n) => Date.now() - Date.parse(n.fecha) < 864e5);
  const p = datos && [datos.actual, ...(datos.proximos || [])].find((x) => x && x.estado === 'programado');
  const juegaHoy = p && new Date(Date.parse(p.fecha) - 3 * 3600e3).toISOString().slice(0, 10) === hoyAR();
  const rival = p && (p.local.id === CENTRAL ? p.visitante.nombre : p.local.nombre);
  const cuerpo = juegaHoy
    ? `¡Hoy juega Central vs ${rival}! Horario, TV y todo lo que tenés que saber.`
    : `${recientes.length ? `${recientes.length} noticias en las últimas 24 horas. ` : ''}Lo más importante del Canalla, en 1 minuto.`;
  const subs = (await todasLasSuscripciones()).filter((s) => quiere(s, 'resumen'));
  const n = await enviar(subs, { title: '☀️ Central en 1 minuto', body: cuerpo, url: `${APP}?resumen=1`, tag: 'resumen' });
  console.log(`Resumen diario: ${n} enviados`);
}

/* --------------------------------- Programa --------------------------------- */
async function principal() {
  if (!CLAVE) {
    console.log('Falta el secreto ROBOT_CLAVE: el robot no hace nada (las noticias igual se actualizan).');
    return;
  }
  const r = await fetch(`${AUTH}/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: MAIL, password: CLAVE, returnSecureToken: true }),
  }).then((x) => x.json());
  if (!r.idToken) throw new Error(`No se pudo entrar con la cuenta del robot: ${JSON.stringify(r.error?.message || r)}`);
  token = r.idToken;

  // Claves para las notificaciones (se crean una sola vez).
  let vapid = await leer('privado/vapid');
  if (!vapid) {
    const k = webpush.generateVAPIDKeys();
    vapid = { publica: k.publicKey, privada: k.privateKey };
    await guardar('privado/vapid', vapid);
    await guardar('config/push', { publica: vapid.publica });
    console.log('Claves de notificaciones creadas.');
  }
  webpush.setVapidDetails(APP, vapid.publica, vapid.privada);

  const estado = (await leer('privado/estado')) || {};
  delete estado.id;
  const paso = async (nombre, fn) => {
    try { await fn(); } catch (e) { console.log(`✘ ${nombre}: ${e.message}`); }
  };

  let datos = null;
  try { datos = JSON.parse(await readFile(new URL('../datos/partidos.json', import.meta.url), 'utf8')); } catch { /* sin partidos */ }
  if (datos) {
    await paso('partidos', () => cargarPartidos(datos, estado));
    await paso('avisos del partido', () => avisosDelPartido(datos.actual, estado));
    await paso('prode', () => puntuarProde(datos, estado));
    await paso('encuestas', () => encuestas(datos, estado));
    await paso('entradas', () => avisosDeEntradasCargadas(datos, estado));
  }
  await paso('pases', () => avisosDePases(estado));
  await paso('resumen', () => resumenDiario(datos, estado));
  await paso('insignias', () => insignias(estado));
  await paso('mensajes', () => avisosDeMensajes(estado));
  await paso('noticias', () => avisosDeNoticias());
  await guardar('privado/estado', estado);
  console.log('Robot listo.');
}

principal().catch((e) => { console.error(e.message); process.exitCode = 0; });
