/*
 * partidos.js — Pestaña "Partidos": próximo partido con cuenta regresiva o resultado en vivo,
 * prode (pronósticos y ranking), encuesta de la figura, fixture y tabla de posiciones.
 * Los partidos los trae el robot de ESPN cada 5 minutos (datos/partidos.json).
 */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const CENTRAL = '17';
const vista = $('#vista-partidos');
const puntoVivo = $('#tab-vivo');
const S = () => window.Social;

let datos = null;
let cargando = null;
let ultimaCarga = 0;
let reloj = null;
let prodeDe = null;        // id del partido del prode que está pintado
let prodeUsuario = null;   // uid con el que se pintó
let rankingModo = 'global';
let encuestaId = null;

/* ------------------------------- Utilidades ------------------------------- */
const ZONA = 'America/Argentina/Buenos_Aires';
const diaHora = new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONA });
const dia = new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'short', timeZone: ZONA });
const hora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONA });
const esCentral = (e) => e?.id === CENTRAL;
const rivalDe = (p) => (esCentral(p.local) ? p.visitante : p.local);
function escudo(e, tam = 44) {
  const src = esCentral(e) ? 'escudo.png' : e?.logo;
  return src
    ? `<img class="escudo-equipo" src="${esc(src)}" alt="" width="${tam}" height="${tam}" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'escudo-equipo sin-escudo',textContent:'${esc((e?.nombre || '?')[0])}'}))">`
    : `<span class="escudo-equipo sin-escudo">${esc((e?.nombre || '?')[0])}</span>`;
}
function resultadoCentral(p) {
  const c = esCentral(p.local) ? p.local : p.visitante;
  const r = rivalDe(p);
  if (c.goles == null || r.goles == null) return '';
  if (c.goles === r.goles) {
    if (c.penales != null && r.penales != null) return c.penales > r.penales ? 'g' : 'p';
    return 'e';
  }
  return c.goles > r.goles ? 'g' : 'p';
}
function faltan(ms) {
  if (ms <= 0) return 'Por empezar';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  const dos = (n) => String(n).padStart(2, '0');
  return d > 0 ? `${d}d ${dos(h)}h ${dos(m)}m` : `${dos(h)}:${dos(m)}:${dos(seg)}`;
}
const titulo = (t, extra = '') => `<h2 class="seccion-titulo">${t}${extra}</h2>`;

/* --------------------------------- Datos --------------------------------- */
async function cargar(forzar = false) {
  if (!forzar && datos && Date.now() - ultimaCarga < 60000) return datos;
  cargando ||= window.Central.descargarJSON('partidos.json')
    .then((d) => { datos = d; ultimaCarga = Date.now(); return d; })
    .catch(() => datos)
    .finally(() => { cargando = null; });
  return cargando;
}
const proximoProde = () => [datos?.actual, ...(datos?.proximos || [])]
  .find((p) => p && p.estado === 'programado' && Date.parse(p.fecha) > Date.now()) || (datos?.actual?.estado === 'en_vivo' ? datos.actual : null);

/* ------------------------------- Pintado ------------------------------- */
function esqueleto() {
  vista.innerHTML = `
    <div class="partidos">
      <div id="p-hero"></div>
      <section class="bloque" id="p-prode"></section>
      <section class="bloque" id="p-encuesta" hidden></section>
      <section class="bloque" id="p-ranking"></section>
      <section class="bloque" id="p-fixture"></section>
      <section class="bloque" id="p-tabla"></section>
    </div>`;
}

function hero(p) {
  if (!p) return '<div class="hero-partido vacio"><p>Todavía no hay partidos cargados. Volvé en un ratito.</p></div>';
  const vivo = p.estado === 'en_vivo';
  const fin = p.estado === 'final';
  const conGoles = vivo || fin;
  const goles = (p.goles || []).map((g) => `
    <li class="${g.equipo === p.local.id ? 'gol-local' : 'gol-visitante'}">
      ⚽ <strong>${esc(g.jugador)}</strong> ${esc(g.minuto)}${g.penal ? ' (penal)' : ''}${g.enContra ? ' (en contra)' : ''}
    </li>`).join('');
  const r = fin ? resultadoCentral(p) : '';
  const estado = vivo ? `<span class="en-vivo"><span class="punto"></span> EN VIVO ${esc(p.reloj)}</span>`
    : fin ? `<span class="final final-${r}">${{ g: '¡Ganó Central!', e: 'Empate', p: 'Final' }[r] || 'Final'}</span>`
      : p.estado === 'postergado' ? '<span class="final">Postergado</span>'
        : `<span class="cuenta-regresiva" data-hasta="${Date.parse(p.fecha)}">${faltan(Date.parse(p.fecha) - Date.now())}</span>`;
  const pen = (e) => (e.penales != null ? `<small>(${e.penales})</small>` : '');
  return `
    <article class="hero-partido${vivo ? ' vivo' : ''}">
      <p class="hero-torneo">${esc(p.torneo)}${p.fase ? ` · ${esc(p.fase)}` : ''}</p>
      <div class="hero-equipos">
        <div class="hero-equipo">${escudo(p.local, 64)}<span>${esc(p.local.nombre)}</span></div>
        <div class="hero-centro">
          ${conGoles ? `<span class="marcador">${p.local.goles ?? 0}${pen(p.local)} <i>-</i> ${pen(p.visitante)}${p.visitante.goles ?? 0}</span>`
    : `<span class="hora-grande">${hora.format(new Date(p.fecha))}</span><span class="dia-chico">${diaHora.format(new Date(p.fecha)).replace(/,? \d\d:\d\d.*$/, '')}</span>`}
          ${estado}
        </div>
        <div class="hero-equipo">${escudo(p.visitante, 64)}<span>${esc(p.visitante.nombre)}</span></div>
      </div>
      ${goles ? `<ul class="hero-goles">${goles}</ul>` : ''}
      ${p.estadio ? `<p class="hero-estadio">📍 ${esc(p.estadio)}</p>` : ''}
    </article>`;
}

function filaPartido(p) {
  const fin = p.estado === 'final';
  const r = fin ? resultadoCentral(p) : '';
  return `
    <li class="fila-partido">
      <span class="fp-fecha">${fin ? dia.format(new Date(p.fecha)) : diaHora.format(new Date(p.fecha))}<small>${esc(p.torneo)}${p.fase ? ` · ${esc(p.fase)}` : ''}</small></span>
      <span class="fp-equipos">
        <span class="${esCentral(p.local) ? 'es-central' : ''}">${escudo(p.local, 22)} ${esc(p.local.nombre)}</span>
        <span class="${esCentral(p.visitante) ? 'es-central' : ''}">${escudo(p.visitante, 22)} ${esc(p.visitante.nombre)}</span>
      </span>
      ${fin ? `<span class="fp-goles res-${r}"><b>${p.local.goles ?? ''}</b><b>${p.visitante.goles ?? ''}</b></span>`
    : p.estado === 'en_vivo' ? '<span class="fp-goles"><span class="en-vivo"><span class="punto"></span></span></span>' : '<span class="fp-goles"></span>'}
    </li>`;
}

function fixture() {
  const prox = (datos?.proximos || []).filter((p) => p.id !== datos?.actual?.id);
  const ult = datos?.ultimos || [];
  return `
    ${prox.length ? `${titulo('📅 Próximos partidos')}<ul class="lista-partidos">${prox.map(filaPartido).join('')}</ul>` : ''}
    ${ult.length ? `${titulo('🗂️ Últimos resultados')}<ul class="lista-partidos">${ult.map(filaPartido).join('')}</ul>` : ''}`;
}

function tabla() {
  const t = datos?.tabla;
  if (!t?.filas?.length) return '';
  return `${titulo('📊 Tabla de posiciones')}
    <p class="bloque-sub">${esc(t.nombre)}</p>
    <div class="tabla-scroll"><table class="tabla-posiciones">
      <thead><tr><th>#</th><th class="izq">Equipo</th><th>PJ</th><th>G</th><th>E</th><th>P</th><th>DG</th><th>Pts</th></tr></thead>
      <tbody>${t.filas.map((f) => `
        <tr class="${f.id === CENTRAL ? 'es-central' : ''}">
          <td>${f.pos}</td>
          <td class="izq"><span class="tp-equipo">${escudo(f, 20)} ${esc(f.nombre)}</span></td>
          <td>${f.pj}</td><td>${f.g}</td><td>${f.e}</td><td>${f.p}</td><td>${f.dg > 0 ? '+' : ''}${f.dg}</td><td><b>${f.pts}</b></td>
        </tr>`).join('')}</tbody>
    </table></div>`;
}

function pintarDatos() {
  if (!$('#p-hero', vista)) esqueleto();
  $('#p-hero', vista).innerHTML = hero(datos?.actual);
  $('#p-fixture', vista).innerHTML = fixture();
  $('#p-tabla', vista).innerHTML = tabla();
  pintarProde();
  pintarEncuesta();
  if (!$('#p-ranking', vista).innerHTML) pintarRanking();
}

/* --------------------------------- Prode --------------------------------- */
async function pintarProde(forzar = false) {
  const caja = $('#p-prode', vista);
  if (!caja) return;
  const p = proximoProde();
  const yo = S()?.yo();
  if (!forzar && p?.id === prodeDe && (yo?.uid || null) === prodeUsuario && caja.innerHTML) return;
  prodeDe = p?.id || null;
  prodeUsuario = yo?.uid || null;
  const cabeza = titulo('🎯 Prode', '<button type="button" class="link-btn mini" data-prode="reglas">¿Cómo se juega?</button>');
  if (!p) { caja.innerHTML = `${cabeza}<p class="bloque-sub">Cuando se confirme el próximo partido vas a poder cargar tu resultado.</p>`; return; }
  const empezo = Date.parse(p.fecha) <= Date.now();
  const nombreL = esc(p.local.nombre);
  const nombreV = esc(p.visitante.nombre);
  if (!window.FIREBASE_CONFIG) { caja.innerHTML = ''; return; }
  if (!yo) {
    caja.innerHTML = `${cabeza}<p class="bloque-sub">¿Cómo sale ${nombreL} vs ${nombreV}? Creá tu cuenta para jugar y competir con tus amigos.</p>
      <button type="button" class="btn primario" data-prode="cuenta">Crear cuenta y jugar</button>`;
    return;
  }
  const { F, db } = S();
  let mio = null;
  try {
    const d = await F.getDoc(F.doc(db, 'prode', p.id, 'pronosticos', yo.uid));
    mio = d.exists() ? d.data() : null;
  } catch { /* sin conexión */ }
  if (empezo) {
    caja.innerHTML = `${cabeza}<p class="bloque-sub">${nombreL} vs ${nombreV} ya empezó. ${mio ? `Tu pronóstico: <b>${mio.local} - ${mio.visitante}</b>` : 'No llegaste a cargar tu pronóstico.'}</p>
      <div class="prode-reparto" id="prode-reparto"><span class="cargando-mini">Viendo qué dijo la hinchada…</span></div>`;
    repartoProde(p);
    return;
  }
  const l = mio?.local ?? 0;
  const v = mio?.visitante ?? 0;
  caja.innerHTML = `${cabeza}
    <p class="bloque-sub">¿Cómo sale? Se cierra cuando empieza el partido. 3 puntos si clavás el resultado, 1 si acertás quién gana.</p>
    <form class="prode-form" data-partido="${esc(p.id)}">
      <div class="prode-equipo">${escudo(p.local, 40)}<span>${nombreL}</span>
        <div class="stepper"><button type="button" data-paso="local:-1" aria-label="Menos">−</button><output data-gol="local">${l}</output><button type="button" data-paso="local:1" aria-label="Más">+</button></div>
      </div>
      <span class="prode-vs">vs</span>
      <div class="prode-equipo">${escudo(p.visitante, 40)}<span>${nombreV}</span>
        <div class="stepper"><button type="button" data-paso="visitante:-1" aria-label="Menos">−</button><output data-gol="visitante">${v}</output><button type="button" data-paso="visitante:1" aria-label="Más">+</button></div>
      </div>
      <button type="submit" class="btn primario prode-guardar">${mio ? 'Cambiar pronóstico' : 'Guardar pronóstico'}</button>
      ${mio ? `<p class="prode-guardado">✅ Guardaste <b>${mio.local} - ${mio.visitante}</b></p>` : ''}
    </form>`;
}

async function repartoProde(p) {
  const { F, db } = S();
  const caja = $('#prode-reparto', vista);
  try {
    const s = await F.getDocs(F.query(F.collection(db, 'prode', p.id, 'pronosticos'), F.limit(1000)));
    const lista = s.docs.map((d) => d.data());
    if (!lista.length) { caja.innerHTML = '<p class="bloque-sub">Nadie cargó pronóstico para este partido.</p>'; return; }
    const cl = esCentral(p.local);
    let g = 0; let e = 0; let pe = 0;
    const marc = new Map();
    lista.forEach((x) => {
      const c = cl ? x.local : x.visitante;
      const r = cl ? x.visitante : x.local;
      if (c > r) g += 1; else if (c === r) e += 1; else pe += 1;
      const k = `${x.local}-${x.visitante}`;
      marc.set(k, (marc.get(k) || 0) + 1);
    });
    const pct = (n) => Math.round((n / lista.length) * 100);
    const top = [...marc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
    caja.innerHTML = `
      <div class="barras">
        <div class="barra"><span>Gana Central</span><i style="--p:${pct(g)}%"></i><b>${pct(g)}%</b></div>
        <div class="barra"><span>Empate</span><i style="--p:${pct(e)}%"></i><b>${pct(e)}%</b></div>
        <div class="barra"><span>Gana ${esc(rivalDe(p).nombre)}</span><i style="--p:${pct(pe)}%"></i><b>${pct(pe)}%</b></div>
      </div>
      <p class="bloque-sub">Lo más votado: ${top.map(([k, n]) => `<b>${k}</b> (${n})`).join(' · ')} · ${lista.length} pronósticos</p>`;
  } catch {
    caja.innerHTML = '';
  }
}

async function guardarProde(form) {
  const { F, db, yo } = S();
  const local = Number($('[data-gol=local]', form).value || $('[data-gol=local]', form).textContent);
  const visitante = Number($('[data-gol=visitante]', form).value || $('[data-gol=visitante]', form).textContent);
  const b = $('.prode-guardar', form);
  b.disabled = true;
  try {
    await F.setDoc(F.doc(db, 'prode', form.dataset.partido, 'pronosticos', yo().uid), { local, visitante, actualizado: F.serverTimestamp() });
    window.Central.avisar(`¡Pronóstico guardado! ${local} - ${visitante} 🎯`);
    pintarProde(true);
  } catch (e) {
    console.warn(e);
    b.disabled = false;
    window.Central.avisar(Date.parse(proximoProde()?.fecha) <= Date.now() ? 'Ya empezó el partido, se cerró el prode.' : 'El prode de este partido abre en unos minutos. Probá de nuevo en un rato.');
  }
}

/* -------------------------------- Ranking -------------------------------- */
async function pintarRanking() {
  const caja = $('#p-ranking', vista);
  if (!caja || !window.FIREBASE_CONFIG) return;
  const s = S();
  const pestañas = `<div class="segmentos" role="tablist">
      <button type="button" role="tab" data-ranking="global" aria-selected="${rankingModo === 'global'}">Global</button>
      <button type="button" role="tab" data-ranking="amigos" aria-selected="${rankingModo === 'amigos'}">Amigos</button>
    </div>`;
  caja.innerHTML = `${titulo('🏆 Ranking del prode')}${pestañas}<ol class="ranking"><li class="cargando-mini">Cargando…</li></ol>`;
  if (!s) return;
  const { F, db } = s;
  const yo = s.yo();
  let filas = [];
  try {
    if (rankingModo === 'global') {
      const q = await F.getDocs(F.query(F.collection(db, 'ranking'), F.orderBy('puntos', 'desc'), F.limit(30)));
      filas = q.docs.map((d) => ({ id: d.id, ...d.data() }));
    } else {
      if (!yo) {
        $('.ranking', caja).innerHTML = '<li class="vacio-ranking">Creá tu cuenta para competir con tus amigos.</li>';
        return;
      }
      const uids = [...new Set([yo.uid, ...s.contactos()])].slice(0, 60);
      const docs = await Promise.all(uids.map((u) => F.getDoc(F.doc(db, 'ranking', u)).catch(() => null)));
      filas = docs.filter((d) => d?.exists()).map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.puntos - a.puntos || b.exactos - a.exactos);
    }
  } catch (e) { console.warn(e); }
  if (rankingModo !== (caja.querySelector('[aria-selected=true]')?.dataset.ranking)) return;
  $('.ranking', caja).innerHTML = filas.length ? filas.map((r, i) => `
    <li class="${r.id === yo?.uid ? 'soy-yo' : ''}">
      <span class="rk-pos">${['🥇', '🥈', '🥉'][i] || i + 1}</span>
      <span class="rk-nombre"><b>${esc(r.nombre)}</b><small>@${esc(r.usuario)} · ${r.jugados || 0} jugados · ${r.exactos || 0} exactos</small></span>
      <span class="rk-puntos">${r.puntos || 0}<small>pts</small></span>
    </li>`).join('')
    : `<li class="vacio-ranking">${rankingModo === 'amigos' ? 'Tus amigos todavía no sumaron puntos. ¡Mandales la app!' : 'Todavía no hay puntos. Se suman cuando termina cada partido.'}</li>`;
}

/* -------------------------------- Encuesta -------------------------------- */
async function pintarEncuesta() {
  const caja = $('#p-encuesta', vista);
  const s = S();
  if (!caja || !s) return;
  const { F, db } = s;
  let enc = null;
  try {
    const q = await F.getDocs(F.query(F.collection(db, 'encuestas'), F.orderBy('creada', 'desc'), F.limit(1)));
    if (!q.empty) enc = { id: q.docs[0].id, ...q.docs[0].data() };
  } catch { /* nada */ }
  if (!enc || Date.now() - enc.cierra.toMillis() > 3 * 864e5) { caja.hidden = true; return; }
  encuestaId = enc.id;
  const yo = s.yo();
  let voto = null;
  if (yo) {
    try {
      const v = await F.getDoc(F.doc(db, 'encuestas', enc.id, 'votos', yo.uid));
      voto = v.exists() ? v.data().opcion : null;
    } catch { /* nada */ }
  }
  const cerrada = Date.now() > enc.cierra.toMillis();
  caja.hidden = false;
  const cabeza = `${titulo(`⭐ ${esc(enc.pregunta)}`)}<p class="bloque-sub">${esc(enc.partido)}${cerrada ? ' · Votación cerrada' : ''}</p>`;
  if (voto || cerrada) {
    const total = Math.max(1, enc.votos || Object.values(enc.resultados || {}).reduce((a, b) => a + b, 0));
    const orden = [...enc.opciones].sort((a, b) => (enc.resultados?.[b] || 0) - (enc.resultados?.[a] || 0));
    caja.innerHTML = `${cabeza}<div class="barras">${orden.slice(0, 8).map((o) => {
      const p = Math.round(((enc.resultados?.[o] || 0) / total) * 100);
      return `<div class="barra${o === voto ? ' mi-voto' : ''}"><span>${esc(o)}${o === voto ? ' ✓' : ''}</span><i style="--p:${p}%"></i><b>${p}%</b></div>`;
    }).join('')}</div>
      <p class="bloque-sub">${enc.votos || 0} votos · los resultados se actualizan cada 10 minutos</p>`;
    return;
  }
  caja.innerHTML = `${cabeza}<div class="opciones-figura">${enc.opciones.map((o) => `<button type="button" class="chip" data-figura="${esc(o)}">${esc(o)}</button>`).join('')}</div>
    ${yo ? '' : '<p class="bloque-sub">Creá tu cuenta para votar.</p>'}`;
}

async function votar(opcion) {
  const s = S();
  if (!s?.yo()) { s?.crearCuenta('Creá tu cuenta para votar la figura'); return; }
  try {
    await s.F.setDoc(s.F.doc(s.db, 'encuestas', encuestaId, 'votos', s.yo().uid), { opcion, creado: s.F.serverTimestamp() });
    window.Central.avisar(`Votaste a ${opcion} ⭐`);
  } catch (e) {
    console.warn(e);
    window.Central.avisar('No se pudo votar. Probá de nuevo.');
  }
  pintarEncuesta();
}

/* -------------------------------- Eventos -------------------------------- */
vista.addEventListener('click', (e) => {
  const paso = e.target.closest('[data-paso]');
  if (paso) {
    const [lado, d] = paso.dataset.paso.split(':');
    const out = $(`[data-gol=${lado}]`, paso.closest('form'));
    const n = Math.max(0, Math.min(20, Number(out.textContent) + Number(d)));
    out.textContent = n;
    out.value = n;
    return;
  }
  const rk = e.target.closest('[data-ranking]');
  if (rk) { rankingModo = rk.dataset.ranking; pintarRanking(); return; }
  const fig = e.target.closest('[data-figura]');
  if (fig) { votar(fig.dataset.figura); return; }
  const pr = e.target.closest('[data-prode]');
  if (pr?.dataset.prode === 'cuenta') S()?.crearCuenta('Creá tu cuenta para jugar al prode');
  if (pr?.dataset.prode === 'reglas') {
    window.Central.avisar('Cargá cómo sale cada partido antes de que empiece: 3 puntos si clavás el resultado, 1 si acertás quién gana o el empate.');
  }
});
vista.addEventListener('submit', (e) => {
  if (!e.target.matches('.prode-form')) return;
  e.preventDefault();
  guardarProde(e.target);
});

function tic() {
  vista.querySelectorAll('[data-hasta]').forEach((el) => {
    const ms = Number(el.dataset.hasta) - Date.now();
    el.textContent = faltan(ms);
    if (ms <= 0 && ms > -2000) actualizar(true);
  });
}

async function actualizar(forzar = false) {
  await cargar(forzar);
  puntoVivo.hidden = datos?.actual?.estado !== 'en_vivo';
  if (window.Central.vista() === 'partidos') pintarDatos();
}

document.addEventListener('central:vista', (e) => {
  clearInterval(reloj);
  if (e.detail !== 'partidos') return;
  if (!datos) vista.innerHTML = '<div class="partidos"><div class="hero-partido vacio"><p>Cargando partidos…</p></div></div>';
  actualizar();
  reloj = setInterval(() => {
    tic();
    if (Date.now() - ultimaCarga > 60000) actualizar(true);
  }, 1000);
});
document.addEventListener('central:usuario', () => {
  if (window.Central.vista() !== 'partidos') { $('#p-ranking', vista) && ($('#p-ranking', vista).innerHTML = ''); return; }
  pintarProde(true);
  pintarEncuesta();
  pintarRanking();
});
document.addEventListener('central:listo', () => { if (window.Central.vista() === 'partidos') pintarDatos(); });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') actualizar(true);
});

if (window.Central.vista() === 'partidos') document.dispatchEvent(new CustomEvent('central:vista', { detail: 'partidos' }));
else actualizar();
