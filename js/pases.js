/*
 * pases.js — Pestaña "Pases": semáforo del mercado de pases.
 *   🟢 confirmado · 🟡 en negociación · 🔴 humo.
 * El admin carga los nombres; la app cuenta sola cuántas notas hablan de cada uno
 * y los hinchas votan si lo quieren o no.
 */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const vista = $('#vista-pases');
const S = () => window.Social;
const ESTADOS = {
  verde: ['🟢', 'Confirmado', 'Ya es oficial.'],
  amarillo: ['🟡', 'Negociando', 'Hay conversaciones concretas.'],
  rojo: ['🔴', 'Humo', 'Lo dicen, pero no hay nada.'],
};
const ORDEN = { verde: 0, amarillo: 1, rojo: 2 };
const RUMOR = /refuerzo|inter[eé]s (de|por|en)|lo quiere|quiere jugar en|negocia|oferta|incorpor|firm[oóa] (con|su|el contrato)|contrat[oóa]|pr[eé]stamo|cl[aá]usula|transfer|fichaje|mercado de pases|sonde|renov|se va de|vendid|venta de|pretend|llegar[ií]a a|nuevo jugador|ya le puso precio/i;
let pases = null;
let modo = 'llega';
let votos = new Map();   // id → { si, no, mio }

const sinAcentos = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/** Notas de la última semana que nombran al jugador (por su apellido). */
function notasDe(jugador) {
  const partes = sinAcentos(jugador).split(/\s+/).filter((x) => x.length > 2);
  const apellido = partes[partes.length - 1];
  if (!apellido) return [];
  return (window.Central.noticias?.() || []).filter((n) => Date.now() - Date.parse(n.fecha) < 7 * 864e5
    && sinAcentos(`${n.titulo} ${n.resumen || ''}`).includes(apellido));
}

async function cargar() {
  const s = S();
  if (!s) { pases ||= []; return pases; }
  try {
    const q = await s.F.getDocs(s.F.collection(s.db, 'pases'));
    pases = q.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch (e) { console.warn(e); pases = []; }
  return pases;
}
async function cargarVotos(lista) {
  const s = S();
  if (!s) return;
  const yo = s.yo();
  await Promise.all(lista.map(async (x) => {
    try {
      const col = s.F.collection(s.db, 'pases', x.id, 'votos');
      const [si, no, mio] = await Promise.all([
        s.F.getCountFromServer(s.F.query(col, s.F.where('voto', '==', 'si'))),
        s.F.getCountFromServer(s.F.query(col, s.F.where('voto', '==', 'no'))),
        yo ? s.F.getDoc(s.F.doc(s.db, 'pases', x.id, 'votos', yo.uid)) : null,
      ]);
      votos.set(x.id, { si: si.data().count, no: no.data().count, mio: mio?.exists() ? mio.data().voto : null });
    } catch { /* sin votos */ }
  }));
}

function tarjeta(x) {
  const [ic, nom, expl] = ESTADOS[x.estado] || ESTADOS.amarillo;
  const notas = notasDe(x.jugador);
  const v = votos.get(x.id) || { si: 0, no: 0, mio: null };
  const total = v.si + v.no;
  const pct = total ? Math.round((v.si / total) * 100) : 0;
  const llega = x.tipo !== 'se_va';
  return `
    <article class="pase estado-${esc(x.estado)}" data-pase="${esc(x.id)}">
      <div class="pase-cabeza">
        <span class="semaforo" aria-hidden="true"><i class="r"></i><i class="a"></i><i class="v"></i></span>
        <div class="pase-datos">
          <h3>${esc(x.jugador)}</h3>
          <p>${llega ? `${x.club ? `Viene de ${esc(x.club)}` : 'Podría llegar'}` : `${x.club ? `Se iría a ${esc(x.club)}` : 'Podría irse'}`}${x.puesto ? ` · ${esc(x.puesto)}` : ''}</p>
        </div>
        <span class="pase-estado" title="${expl}">${ic} ${nom}</span>
      </div>
      ${x.nota ? `<p class="pase-nota">${esc(x.nota)}</p>` : ''}
      <div class="pase-pie">
        <button type="button" class="link-btn" data-p="notas" ${notas.length ? '' : 'disabled'}>📰 ${notas.length ? `${notas.length} nota${notas.length === 1 ? '' : 's'} esta semana` : 'Sin notas esta semana'}</button>
        <button type="button" class="link-btn" data-p="compartir">📲</button>
        <button type="button" class="link-btn mini solo-admin" data-p="editar">✏️</button>
      </div>
      ${llega ? `
      <div class="pase-voto">
        <span>¿Lo querés en Central?</span>
        <div class="voto-botones">
          <button type="button" data-voto="si" aria-pressed="${v.mio === 'si'}">👍 Sí${total ? ` · ${pct}%` : ''}</button>
          <button type="button" data-voto="no" aria-pressed="${v.mio === 'no'}">👎 No${total ? ` · ${100 - pct}%` : ''}</button>
        </div>
        ${total ? `<div class="voto-barra"><i style="width:${pct}%"></i></div><small>${total} voto${total === 1 ? '' : 's'}</small>` : ''}
      </div>` : ''}
    </article>`;
}

function rumores() {
  const lista = (window.Central.noticias?.() || [])
    .filter((n) => Date.now() - Date.parse(n.fecha) < 7 * 864e5 && RUMOR.test(n.titulo) && /central|canalla/i.test(n.titulo)
      && !/pasillo|semifinal|\bfinal\b|partido|vs\.?\s|hora|\btv\b|entradas/i.test(n.titulo))
    .slice(0, 8);
  if (!lista.length) return '';
  return `<h3 class="seccion-titulo">🗞️ Lo que se dice en los medios</h3>
    <ul class="notas-mini">${lista.map((n) => `<li><a href="${esc(n.link)}" target="_blank" rel="noopener"><b>${esc(n.titulo)}</b><small>${esc(n.fuente)} · ${Vistas.hace(n.fecha)}</small></a></li>`).join('')}</ul>`;
}

async function pintar(recargar = true) {
  if (!pases || recargar) {
    if (!pases) vista.innerHTML = '<div class="pases"><p class="cargando-mini">Revisando el mercado…</p></div>';
    await cargar();
    await cargarVotos(pases);
  }
  const lista = pases.filter((x) => (modo === 'llega' ? x.tipo !== 'se_va' : x.tipo === 'se_va'))
    .sort((a, b) => (ORDEN[a.estado] ?? 1) - (ORDEN[b.estado] ?? 1) || String(a.jugador).localeCompare(b.jugador));
  const cuenta = (t) => pases.filter((x) => (t === 'llega' ? x.tipo !== 'se_va' : x.tipo === 'se_va')).length;
  vista.innerHTML = `
    <div class="pases">
      <header class="seccion-cabeza">
        <h2>🚦 Semáforo de pases</h2>
        <p>🟢 Confirmado · 🟡 Negociando · 🔴 Humo. Sin vueltas: qué hay de cierto en cada rumor.</p>
        <button type="button" class="btn secundario solo-admin" data-p="nuevo">＋ Agregar jugador</button>
      </header>
      <div class="segmentos" role="tablist">
        <button type="button" role="tab" data-modo="llega" aria-selected="${modo === 'llega'}">Llegan (${cuenta('llega')})</button>
        <button type="button" role="tab" data-modo="se_va" aria-selected="${modo === 'se_va'}">Se van (${cuenta('se_va')})</button>
      </div>
      <div class="lista-pases">${lista.length ? lista.map(tarjeta).join('')
    : `<div class="vacio-pases"><p><strong>${modo === 'llega' ? 'Todavía no hay nombres en el semáforo.' : 'Por ahora no se va nadie.'}</strong></p><p>Cuando aparezcan, te avisamos apenas uno se confirme 🟢.</p>
       <button type="button" class="btn secundario" data-p="avisos">🔔 Avisame de los pases</button></div>`}</div>
      ${rumores()}
    </div>`;
}

async function votar(id, voto) {
  const s = S();
  if (!s?.yo()) { s?.crearCuenta('Creá tu cuenta para votar'); return; }
  const v = votos.get(id) || { si: 0, no: 0, mio: null };
  const ref = s.F.doc(s.db, 'pases', id, 'votos', s.yo().uid);
  const nuevo = { ...v };
  if (v.mio) nuevo[v.mio] -= 1;
  if (v.mio === voto) nuevo.mio = null; else { nuevo[voto] += 1; nuevo.mio = voto; }
  votos.set(id, nuevo);
  pintar(false);
  try {
    if (nuevo.mio) await s.F.setDoc(ref, { voto, creado: s.F.serverTimestamp() });
    else await s.F.deleteDoc(ref);
  } catch (e) {
    console.warn(e);
    votos.set(id, v);
    pintar(false);
    window.Central.avisar('No se pudo votar');
  }
}

async function editar(x) {
  const r = await window.Admin.formulario({
    titulo: x ? `Editar · ${x.jugador}` : 'Nuevo jugador en el semáforo',
    ayuda: 'Si lo pasás a 🟢 Confirmado, le llega un aviso a todos.',
    conBorrar: Boolean(x),
    campos: [
      { nombre: 'jugador', etiqueta: 'Jugador', valor: x?.jugador || '', max: 60 },
      { nombre: 'tipo', etiqueta: '¿Llega o se va?', tipo: 'select', valor: x?.tipo || 'llega', opciones: [['llega', 'Llega a Central'], ['se_va', 'Se va de Central']] },
      { nombre: 'estado', etiqueta: 'Semáforo', tipo: 'select', valor: x?.estado || 'amarillo', opciones: [['verde', '🟢 Confirmado'], ['amarillo', '🟡 Negociando'], ['rojo', '🔴 Humo']] },
      { nombre: 'club', etiqueta: 'Club (de dónde viene / a dónde va)', valor: x?.club || '', max: 60 },
      { nombre: 'puesto', etiqueta: 'Puesto (opcional)', valor: x?.puesto || '', max: 40 },
      { nombre: 'nota', etiqueta: 'Comentario (opcional)', tipo: 'textarea', valor: x?.nota || '', max: 300 },
    ],
  });
  if (!r) return;
  const id = x?.id || `p${Date.now().toString(36)}`;
  if (r === 'borrar') { if (await window.Admin.borrar(`pases/${id}`)) pintar(); return; }
  if (!r.jugador) { window.Central.avisar('Falta el nombre'); return; }
  if (await window.Admin.guardar(`pases/${id}`, r)) pintar();
}

vista.addEventListener('click', (e) => {
  const m = e.target.closest('[data-modo]');
  if (m) { modo = m.dataset.modo; pintar(false); return; }
  const v = e.target.closest('[data-voto]');
  if (v) { votar(v.closest('[data-pase]').dataset.pase, v.dataset.voto); return; }
  const b = e.target.closest('[data-p]');
  if (!b) return;
  const x = pases?.find((i) => i.id === b.closest('[data-pase]')?.dataset.pase);
  if (b.dataset.p === 'nuevo') editar(null);
  if (b.dataset.p === 'avisos') $('#dialogo-notificaciones').showModal();
  if (b.dataset.p === 'editar' && x) editar(x);
  if (b.dataset.p === 'compartir' && x) window.Tarjetas?.compartir('pase', x);
  if (b.dataset.p === 'notas' && x) window.Central.buscar(x.jugador.split(/\s+/).pop());
});
document.addEventListener('central:vista', (e) => { if (e.detail === 'pases') pintar(); });
document.addEventListener('central:usuario', () => { if (window.Central.vista() === 'pases') pintar(); });
document.addEventListener('central:listo', () => { if (window.Central.vista() === 'pases') pintar(); });
