/*
 * admin.js — Herramientas para el que administra la app: cargar el canal de TV, las entradas,
 * los pases, los sectores de la cancha y los datos de la historia, desde el mismo celu.
 * Quiénes son admins lo dice el documento config/admins (lo carga el robot).
 */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const dlg = $('#editor');
let lista = null;
let esAdmin = false;

async function listo() {
  if (window.Social) return window.Social;
  await new Promise((ok) => document.addEventListener('central:listo', ok, { once: true }));
  return window.Social;
}
async function revisar() {
  const s = await listo();
  const yo = s?.yo();
  if (!yo) { esAdmin = false; return false; }
  if (!lista) {
    try {
      const d = await s.F.getDoc(s.F.doc(s.db, 'config', 'admins'));
      lista = d.exists() ? (d.data().uids || []) : [];
    } catch { lista = []; }
  }
  esAdmin = lista.includes(yo.uid);
  document.documentElement.classList.toggle('soy-admin', esAdmin);
  return esAdmin;
}

/**
 * Muestra un formulario y devuelve los valores (o null si cancela, o 'borrar').
 * campos: [{ nombre, etiqueta, tipo: 'text'|'textarea'|'select'|'url'|'number', opciones: [[valor, texto]], valor, ayuda }]
 */
function formulario({ titulo, campos, conBorrar = false, ayuda = '' }) {
  return new Promise((ok) => {
    dlg.innerHTML = `
      <form class="hoja editor" method="dialog">
        <div class="hoja-manija" aria-hidden="true"></div>
        <h2>${esc(titulo)}</h2>
        ${ayuda ? `<p>${esc(ayuda)}</p>` : ''}
        ${campos.map((c) => `
          <label class="campo">
            <span>${esc(c.etiqueta)}</span>
            ${c.tipo === 'textarea' ? `<textarea name="${c.nombre}" rows="3" maxlength="${c.max || 600}">${esc(c.valor)}</textarea>`
    : c.tipo === 'select' ? `<select name="${c.nombre}">${c.opciones.map(([v, t]) => `<option value="${esc(v)}" ${String(c.valor ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`
      : `<input name="${c.nombre}" type="${c.tipo === 'number' ? 'number' : c.tipo === 'url' ? 'url' : 'text'}" value="${esc(c.valor)}" maxlength="${c.max || 200}" ${c.placeholder ? `placeholder="${esc(c.placeholder)}"` : ''}>`}
            ${c.ayuda ? `<small>${esc(c.ayuda)}</small>` : ''}
          </label>`).join('')}
        <div class="editor-botones">
          ${conBorrar ? '<button type="button" class="btn peligro" data-ed="borrar">Borrar</button>' : ''}
          <button type="button" class="btn secundario" data-ed="cancelar">Cancelar</button>
          <button type="submit" class="btn primario">Guardar</button>
        </div>
      </form>`;
    const terminar = (v) => { dlg.close(); ok(v); };
    dlg.onclick = (e) => {
      if (e.target === dlg) terminar(null);
      const b = e.target.closest('[data-ed]');
      if (b?.dataset.ed === 'cancelar') terminar(null);
      if (b?.dataset.ed === 'borrar' && confirm('¿Seguro que lo querés borrar?')) terminar('borrar');
    };
    dlg.onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      terminar(Object.fromEntries(campos.map((c) => {
        const v = String(f.get(c.nombre) ?? '').trim();
        return [c.nombre, c.tipo === 'number' ? (v === '' ? null : Number(v)) : v];
      })));
    };
    dlg.oncancel = () => ok(null);
    dlg.showModal();
  });
}

/** Guarda un documento (completo) y avisa. */
async function guardar(ruta, datos) {
  const s = await listo();
  try {
    await s.F.setDoc(s.F.doc(s.db, ...ruta.split('/')), { ...datos, actualizado: s.F.serverTimestamp() });
    window.Central?.avisar('Guardado ✓');
    return true;
  } catch (e) {
    console.warn(e);
    window.Central?.avisar('No se pudo guardar. ¿Sos admin?');
    return false;
  }
}
async function borrar(ruta) {
  const s = await listo();
  try {
    await s.F.deleteDoc(s.F.doc(s.db, ...ruta.split('/')));
    window.Central?.avisar('Borrado');
    return true;
  } catch { window.Central?.avisar('No se pudo borrar'); return false; }
}

window.Admin = { es: () => esAdmin, revisar, formulario, guardar, borrar };
document.addEventListener('central:usuario', async () => {
  const antes = esAdmin;
  await revisar();
  if (antes !== esAdmin) document.dispatchEvent(new CustomEvent('central:admin', { detail: esAdmin }));
});
