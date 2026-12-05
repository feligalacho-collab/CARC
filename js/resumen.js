/*
 * resumen.js — "Central en 1 minuto": lo más importante del día en formato historias
 * (como Instagram). Junta las notas que hablan de lo mismo, se queda con las que más
 * medios cuentan y suma el próximo partido y la efeméride del día.
 * También pinta la franja del próximo partido arriba de las noticias.
 */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const urlSegura = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : '#');
const dlg = $('#resumen');
const franja = $('#franja-partido');
const ZONA = 'America/Argentina/Buenos_Aires';
const CLAVE_VISTO = 'carc.central.resumen';
const VACIAS = new Set(('central rosario canalla canallas para como contra sobre desde tras ante entre este esta estos estas '
  + 'porque cuando donde quien todo todos tiene tienen hace hizo será sera fue fueron pero sino solo cual cuales '
  + 'despues después antes ahora otra otro otros otras partido equipo club futbol fútbol torneo liga clausura '
  + 'apertura juega jugar jugara jugará dijo habló hablo tras desde hasta mientras video videos así asi').split(' '));

const sinAcentos = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const palabras = (t) => new Set(sinAcentos(t).split(/[^a-zñ0-9]+/).filter((w) => w.length >= 4 && !VACIAS.has(w)));
const parecido = (a, b) => {
  let comun = 0;
  a.forEach((w) => { if (b.has(w)) comun += 1; });
  return comun / Math.max(1, Math.min(a.size, b.size));
};
const hoyAR = () => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date());
const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const escribir = (k, v) => { try { localStorage.setItem(k, v); } catch { /* nada */ } };

/** Agrupa las notas por tema y devuelve los temas más importantes. */
function temas(noticias, cuantos = 5) {
  let recientes = noticias.filter((n) => Date.now() - Date.parse(n.fecha) < 24 * 3600e3);
  if (recientes.length < 6) recientes = noticias.filter((n) => Date.now() - Date.parse(n.fecha) < 72 * 3600e3);
  const grupos = [];
  for (const n of recientes) {
    if (/cuotas|apuestas?\b|casas? de apuesta/i.test(n.titulo)) continue;
    const p = palabras(n.titulo);
    if (p.size < 2) continue;
    const g = grupos.find((x) => parecido(x.palabras, p) >= 0.45 && [...x.palabras].filter((w) => p.has(w)).length >= 2);
    if (g) g.notas.push(n); else grupos.push({ palabras: p, notas: [n] });
  }
  // Segundo paso: une temas que siguen siendo la misma historia contada distinto.
  for (let i = 0; i < grupos.length; i += 1) {
    for (let j = grupos.length - 1; j > i; j -= 1) {
      const comun = [...grupos[i].palabras].filter((w) => grupos[j].palabras.has(w)).length;
      if (comun >= 2 && parecido(grupos[i].palabras, grupos[j].palabras) >= 0.3) {
        grupos[i].notas.push(...grupos[j].notas);
        grupos.splice(j, 1);
      }
    }
  }
  return grupos.map((g) => {
    const fuentes = new Set(g.notas.map((n) => n.fuente));
    const conFoto = g.notas.filter((n) => n.imagen && n.tipo !== 'video');
    const principal = (conFoto.length ? conFoto : g.notas).sort((a, b) => (b.resumen?.length || 0) - (a.resumen?.length || 0))[0];
    const horas = (Date.now() - Math.max(...g.notas.map((n) => Date.parse(n.fecha)))) / 3600e3;
    return { principal, fuentes: [...fuentes], puntos: fuentes.size * 3 + g.notas.length + (conFoto.length ? 2 : 0) - horas / 6 };
  }).sort((a, b) => b.puntos - a.puntos).slice(0, cuantos);
}

const fechaLarga = () => new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: ZONA })
  .format(new Date()).replace(/^./, (c) => c.toUpperCase());
const horaAR = (iso) => new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONA }).format(new Date(iso));
const diaCorto = (iso) => new Intl.DateTimeFormat('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: ZONA }).format(new Date(iso));
const diaAR = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date(iso));
const esCentral = (e) => e?.id === '17';
const escudo = (e) => (esCentral(e) ? 'escudo.png' : e?.logo || '');

function cuandoJuega(p) {
  const falta = Date.parse(p.fecha) - Date.now();
  if (p.estado === 'en_vivo') return `EN VIVO ${p.reloj || ''}`;
  if (diaAR(p.fecha) === hoyAR()) return `HOY ${horaAR(p.fecha)}`;
  if (falta > 0 && falta < 2 * 864e5 && diaAR(Date.now() + 864e5) === diaAR(p.fecha)) return `MAÑANA ${horaAR(p.fecha)}`;
  return `${diaCorto(p.fecha)} · ${horaAR(p.fecha)}`;
}

/* ------------------------------- Historias ------------------------------- */
async function armarHistorias() {
  const noticias = window.Central.noticias?.() || [];
  const h = [];
  h.push({
    tipo: 'portada', dura: 4000,
    html: `<div class="vh-portada">
      <img src="escudo.png" alt="" width="70" height="128">
      <h2>Central<br>en 1 minuto</h2>
      <p>${esc(fechaLarga())}</p>
      <small>Tocá para pasar ›</small>
    </div>`,
  });
  const P = window.Partidos;
  const p = P?.proximo();
  if (p && Date.parse(p.fecha) - Date.now() < 8 * 864e5) {
    const tv = P.tvDe(p);
    h.push({
      tipo: 'partido', dura: 6000,
      html: `<div class="vh-partido">
        <p class="vh-etiqueta">⚽ ${p.estado === 'en_vivo' ? 'Se está jugando' : 'Se viene'}</p>
        <div class="vh-equipos">
          <span><img src="${esc(escudo(p.local))}" alt="" onerror="this.remove()">${esc(p.local.nombre)}</span>
          <b>${p.estado === 'en_vivo' ? `${p.local.goles ?? 0} - ${p.visitante.goles ?? 0}` : 'vs'}</b>
          <span><img src="${esc(escudo(p.visitante))}" alt="" onerror="this.remove()">${esc(p.visitante.nombre)}</span>
        </div>
        <p class="vh-grande">${esc(cuandoJuega(p))}</p>
        <p>${esc(p.torneo)}${p.fase ? ` · ${esc(p.fase)}` : ''}</p>
        ${tv ? `<p class="vh-tv">📺 ${esc(tv.texto)}</p>` : ''}
        <a class="vh-boton" href="#partidos" data-cerrar-vh>Prode, entradas y cómo llego ›</a>
      </div>`,
    });
  }
  temas(noticias).forEach((t) => {
    const n = t.principal;
    h.push({
      tipo: 'nota', dura: 7000,
      html: `<div class="vh-nota">
        ${n.imagen ? `<img class="vh-fondo" src="${urlSegura(n.imagen)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
        <div class="vh-texto">
          <p class="vh-etiqueta">${t.fuentes.length > 1 ? `🔥 Lo cuentan ${t.fuentes.length} medios` : `📰 ${esc(n.fuente)}`}</p>
          <h3>${esc(n.titulo)}</h3>
          ${n.resumen ? `<p>${esc(n.resumen.slice(0, 220))}${n.resumen.length > 220 ? '…' : ''}</p>` : ''}
          <a class="vh-boton" href="${urlSegura(n.link)}" target="_blank" rel="noopener">${n.tipo === 'video' ? 'Ver el video' : 'Leer la nota'} ›</a>
        </div>
      </div>`,
    });
  });
  try {
    const d = await window.Historia?.hoy();
    const x = d?.lista?.[0];
    if (x) {
      h.push({
        tipo: 'historia', dura: 7000,
        html: `<div class="vh-historia">
          <p class="vh-etiqueta">${d.tipo === 'hoy' ? '📅 Un día como hoy' : d.tipo === 'semana' ? '📅 Esta semana en la historia' : '💡 ¿Sabías que…?'}</p>
          ${x.anio ? `<p class="vh-anio">${x.anio}</p>` : ''}
          <h3>${esc(x.titulo)}</h3>
          <p>${esc(x.texto)}</p>
          <a class="vh-boton" href="#historia" data-cerrar-vh>Más historia canalla ›</a>
        </div>`,
      });
    }
  } catch { /* sin historia */ }
  h.push({
    tipo: 'fin', dura: 6000,
    html: `<div class="vh-portada">
      <h2>¡Listo!<br>Ya estás al día 💙💛</h2>
      <p>Mañana a la mañana te espera otro resumen.</p>
      <button type="button" class="vh-boton" data-vh="invitar">📲 Pasale la app a un amigo</button>
      <button type="button" class="vh-boton secundario" data-cerrar-vh>Ver todas las noticias</button>
    </div>`,
  });
  return h;
}

let lista = [];
let actual = 0;
let timer = null;
let inicio = 0;
let restante = 0;
let pausado = false;

function mostrar(i) {
  clearTimeout(timer);
  if (i < 0) i = 0;
  if (i >= lista.length) { dlg.close(); return; }
  actual = i;
  const h = lista[i];
  $('.vh-contenido', dlg).innerHTML = h.html;
  $('.vh-contenido', dlg).className = `vh-contenido vh-${h.tipo}`;
  dlg.querySelectorAll('.vh-barras i').forEach((b, j) => {
    b.className = j < i ? 'lleno' : '';
    b.style.animation = 'none';
  });
  const barra = dlg.querySelectorAll('.vh-barras i')[i];
  void barra.offsetWidth;
  barra.style.animation = `llenar ${h.dura}ms linear forwards`;
  restante = h.dura;
  inicio = Date.now();
  pausado = false;
  timer = setTimeout(() => mostrar(actual + 1), restante);
}
function pausar() {
  if (pausado) return;
  pausado = true;
  clearTimeout(timer);
  restante -= Date.now() - inicio;
  const b = dlg.querySelectorAll('.vh-barras i')[actual];
  if (b) b.style.animationPlayState = 'paused';
}
function seguir() {
  if (!pausado) return;
  pausado = false;
  inicio = Date.now();
  const b = dlg.querySelectorAll('.vh-barras i')[actual];
  if (b) b.style.animationPlayState = 'running';
  timer = setTimeout(() => mostrar(actual + 1), Math.max(300, restante));
}

async function abrir() {
  lista = await armarHistorias();
  dlg.innerHTML = `
    <div class="vh">
      <div class="vh-barras">${lista.map(() => '<span><i></i></span>').join('')}</div>
      <div class="vh-cabeza"><img src="escudo.png" alt="" width="16" height="30"><b>Central en 1 minuto</b>
        <button type="button" class="vh-cerrar" data-cerrar-vh aria-label="Cerrar">✕</button></div>
      <div class="vh-contenido"></div>
      <button type="button" class="vh-zona vh-atras" aria-label="Anterior"></button>
      <button type="button" class="vh-zona vh-adelante" aria-label="Siguiente"></button>
    </div>`;
  dlg.showModal();
  escribir(CLAVE_VISTO, hoyAR());
  marcarVisto();
  mostrar(0);
}

let tocado = 0;
dlg.addEventListener('pointerdown', (e) => {
  if (e.target.closest('a, [data-vh], [data-cerrar-vh]')) return;
  tocado = Date.now();
  pausar();
});
dlg.addEventListener('pointerup', () => { if (Date.now() - tocado > 350) setTimeout(seguir, 0); });
dlg.addEventListener('click', (e) => {
  if (e.target.closest('[data-cerrar-vh]')) { dlg.close(); return; }
  if (e.target.closest('[data-vh="invitar"]')) { dlg.close(); $('#btn-invitar')?.click(); return; }
  const largo = Date.now() - tocado > 350;
  if (e.target.closest('.vh-atras')) { if (largo) seguir(); else mostrar(actual - 1); }
  if (e.target.closest('.vh-adelante')) { if (largo) seguir(); else mostrar(actual + 1); }
});
dlg.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') mostrar(actual + 1);
  if (e.key === 'ArrowLeft') mostrar(actual - 1);
});
dlg.addEventListener('close', () => { clearTimeout(timer); dlg.innerHTML = ''; });
document.addEventListener('visibilitychange', () => { if (dlg.open) { if (document.hidden) pausar(); else seguir(); } });

function marcarVisto() {
  const visto = leer(CLAVE_VISTO) === hoyAR();
  document.querySelectorAll('.historia-resumen').forEach((b) => b.classList.toggle('visto', visto));
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-resumen]')) abrir(); });

/* ------------------------- Franja del próximo partido ------------------------- */
function pintarFranja() {
  const p = window.Partidos?.proximo();
  if (!franja) return;
  if (!p || Date.parse(p.fecha) - Date.now() > 10 * 864e5) { franja.hidden = true; return; }
  const tv = window.Partidos.tvDe(p);
  const ent = window.Partidos.extras()?.entradas;
  const vivo = p.estado === 'en_vivo';
  franja.hidden = false;
  franja.classList.toggle('vivo', vivo);
  franja.innerHTML = `
    <span class="fr-cuando">${vivo ? '<i class="punto"></i>' : ''}${esc(cuandoJuega(p))}</span>
    <span class="fr-equipos">${esc(p.local.nombre)} ${vivo ? `<b>${p.local.goles ?? 0}-${p.visitante.goles ?? 0}</b>` : 'vs'} ${esc(p.visitante.nombre)}</span>
    <span class="fr-extra">${tv ? `📺 ${esc(tv.texto.split(' / ')[0])}` : ''}${ent?.estado === 'venta' ? ' · 🎟️ Entradas' : ''}</span>
    <span class="fr-flecha" aria-hidden="true">›</span>`;
}
document.addEventListener('central:partidos', pintarFranja);
document.addEventListener('central:noticias', marcarVisto);
setInterval(pintarFranja, 60000);
pintarFranja();
marcarVisto();

// Al tocar la notificación de la mañana se abre solo.
const params = new URLSearchParams(location.search);
if (params.get('resumen')) {
  params.delete('resumen');
  history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : '') + location.hash);
  const esperar = () => ((window.Central.noticias?.() || []).length ? setTimeout(abrir, 300) : setTimeout(esperar, 300));
  esperar();
}

window.Resumen = { abrir, temas };
