/*
 * historia.js — Pestaña "Historia": lo que pasó un día como hoy y datos curiosos del Canalla.
 * Mezcla la base que viene con la app (datos/historia.json) con lo que suma el admin (Firestore).
 */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const vista = $('#vista-historia');
const ZONA = 'America/Argentina/Buenos_Aires';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
let items = null;
let cargando = null;

/** Hoy en Argentina, como "MM-DD". */
function hoyMD() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  return `${p.find((x) => x.type === 'month').value}-${p.find((x) => x.type === 'day').value}`;
}
const textoDia = (md) => `${Number(md.slice(3))} de ${MESES[Number(md.slice(0, 2)) - 1]}`;
/** Días que faltan desde hoy hasta esa fecha (MM-DD), entre -182 y 182. */
function distancia(md) {
  const anio = new Date().getFullYear();
  const a = Date.UTC(anio, Number(hoyMD().slice(0, 2)) - 1, Number(hoyMD().slice(3)));
  let b = Date.UTC(anio, Number(md.slice(0, 2)) - 1, Number(md.slice(3)));
  let d = Math.round((b - a) / 864e5);
  if (d > 182) { b = Date.UTC(anio - 1, Number(md.slice(0, 2)) - 1, Number(md.slice(3))); d = Math.round((b - a) / 864e5); }
  if (d < -182) d += 365;
  return d;
}

async function cargar() {
  if (items) return items;
  cargando ||= (async () => {
    let base = [];
    try { base = (await window.Central.descargarJSON('historia.json')).items || []; } catch { /* sin base */ }
    let extra = [];
    const s = window.Social;
    if (s) {
      try {
        const q = await s.F.getDocs(s.F.collection(s.db, 'historia'));
        extra = q.docs.map((d) => ({ id: d.id, ...d.data(), propio: true }));
      } catch { /* sin conexión */ }
    }
    const porId = new Map([...base, ...extra].map((x) => [x.id, x]));
    items = [...porId.values()];
    return items;
  })().finally(() => { cargando = null; });
  return cargando;
}

/** Lo de hoy; si no hay nada, lo más cercano de esta semana. */
async function hoy() {
  const todos = await cargar();
  const conFecha = todos.filter((x) => /^\d\d-\d\d$/.test(x.dia || ''));
  const deHoy = conFecha.filter((x) => x.dia === hoyMD());
  if (deHoy.length) return { tipo: 'hoy', lista: deHoy };
  const cerca = conFecha.map((x) => ({ ...x, d: distancia(x.dia) })).filter((x) => Math.abs(x.d) <= 7).sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
  if (cerca.length) return { tipo: 'semana', lista: cerca.slice(0, 2) };
  const datos = todos.filter((x) => !x.dia);
  const n = Number(hoyMD().replace('-', '')) % Math.max(1, datos.length);
  return { tipo: 'dato', lista: datos.slice(n, n + 1) };
}

function cuandoFue(x) {
  if (!x.dia) return '';
  const d = distancia(x.dia);
  if (d === 0) return x.anio ? `Hoy hace ${new Date().getFullYear() - x.anio} años` : 'Hoy';
  if (d === 1) return `Mañana, ${textoDia(x.dia)}`;
  if (d === -1) return `Ayer, ${textoDia(x.dia)}`;
  return `${d > 0 ? 'En' : 'Hace'} ${Math.abs(d)} días · ${textoDia(x.dia)}`;
}

function tarjeta(x, grande = false) {
  return `
    <article class="dato${grande ? ' dato-grande' : ''}" data-dato="${esc(x.id)}">
      ${x.anio ? `<span class="dato-anio">${x.anio}</span>` : ''}
      ${x.dia ? `<span class="dato-cuando">${esc(cuandoFue(x))}</span>` : ''}
      <h3>${esc(x.titulo)}</h3>
      <p>${esc(x.texto)}</p>
      <div class="dato-acciones">
        <button type="button" class="link-btn" data-hist="compartir">📲 Compartir</button>
        ${x.propio ? '<button type="button" class="link-btn mini solo-admin" data-hist="editar">✏️ Editar</button>' : ''}
      </div>
    </article>`;
}

async function pintar() {
  vista.innerHTML = '<div class="pagina-historia"><p class="cargando-mini">Abriendo el baúl de los recuerdos…</p></div>';
  const todos = await cargar();
  const destacado = await hoy();
  const efemerides = todos.filter((x) => x.dia).sort((a, b) => a.dia.localeCompare(b.dia));
  const curiosos = todos.filter((x) => !x.dia);
  const titulo = { hoy: `📅 Un día como hoy · ${textoDia(hoyMD())}`, semana: '📅 Esta semana en la historia', dato: '💡 El dato del día' }[destacado.tipo];
  vista.innerHTML = `
    <div class="pagina-historia">
      <header class="seccion-cabeza">
        <h2>Historia canalla</h2>
        <p>Lo que pasó un día como hoy y los datos que todo hincha tiene que saber.</p>
        <button type="button" class="btn secundario solo-admin" data-hist="nuevo">＋ Agregar dato o efeméride</button>
      </header>
      <h3 class="seccion-titulo">${titulo}</h3>
      <div class="destacados">${destacado.lista.map((x) => tarjeta(x, true)).join('')}</div>
      <h3 class="seccion-titulo">💡 ¿Sabías que…?</h3>
      <div class="carrusel">${curiosos.map((x) => tarjeta(x)).join('')}</div>
      <h3 class="seccion-titulo">🗓️ Calendario canalla</h3>
      <ul class="calendario-canalla">${efemerides.map((x) => `
        <li class="${x.dia === hoyMD() ? 'es-hoy' : ''}" data-dato="${esc(x.id)}">
          <span class="cc-fecha"><b>${Number(x.dia.slice(3))}</b>${MESES[Number(x.dia.slice(0, 2)) - 1].slice(0, 3)}</span>
          <span class="cc-texto"><b>${esc(x.titulo)}</b><small>${x.anio || ''}</small></span>
          <button type="button" class="icono-btn mini" data-hist="compartir" aria-label="Compartir">📲</button>
        </li>`).join('')}</ul>
    </div>`;
}

async function editar(x) {
  const r = await window.Admin.formulario({
    titulo: x ? 'Editar dato' : 'Nuevo dato o efeméride',
    ayuda: 'Si le ponés fecha, aparece en "Un día como hoy". Si no, va a "¿Sabías que…?".',
    conBorrar: Boolean(x),
    campos: [
      { nombre: 'titulo', etiqueta: 'Título', valor: x?.titulo || '', max: 100 },
      { nombre: 'texto', etiqueta: 'Texto', tipo: 'textarea', valor: x?.texto || '', max: 600 },
      { nombre: 'dia', etiqueta: 'Fecha (día/mes, opcional)', valor: x?.dia ? `${x.dia.slice(3)}/${x.dia.slice(0, 2)}` : '', placeholder: 'Ej: 19/12' },
      { nombre: 'anio', etiqueta: 'Año (opcional)', tipo: 'number', valor: x?.anio ?? '' },
    ],
  });
  if (!r) return;
  const id = x?.id || `a${Date.now().toString(36)}`;
  if (r === 'borrar') { if (await window.Admin.borrar(`historia/${id}`)) { items = null; pintar(); } return; }
  const m = r.dia.match(/^(\d{1,2})\s*[/-]\s*(\d{1,2})$/);
  const dato = {
    titulo: r.titulo, texto: r.texto,
    dia: m ? `${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '',
    anio: Number.isInteger(r.anio) ? r.anio : null,
  };
  if (!dato.titulo || !dato.texto) { window.Central.avisar('Falta el título o el texto'); return; }
  if (await window.Admin.guardar(`historia/${id}`, dato)) { items = null; pintar(); }
}

vista.addEventListener('click', (e) => {
  const b = e.target.closest('[data-hist]');
  if (!b) return;
  if (b.dataset.hist === 'nuevo') { editar(null); return; }
  const id = b.closest('[data-dato]')?.dataset.dato;
  const x = items?.find((i) => i.id === id);
  if (!x) return;
  if (b.dataset.hist === 'compartir') window.Tarjetas?.compartir('dato', { ...x, hoy: x.dia === hoyMD() });
  if (b.dataset.hist === 'editar') editar(x);
});
document.addEventListener('central:vista', (e) => { if (e.detail === 'historia') pintar(); });
document.addEventListener('central:listo', () => { items = null; if (window.Central.vista() === 'historia') pintar(); });
if (window.Central.vista() === 'historia') pintar();

window.Historia = { hoy, cargar, textoDia, cuandoFue };
