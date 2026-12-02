'use strict';
/*
 * vistas.js — Arma el HTML de la lista de noticias y de los filtros.
 * Solo genera HTML: no maneja clics ni guarda nada.
 */
const Vistas = (() => {
  const fHora = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
  const fDia = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

  /** Escapa texto para meterlo en HTML sin riesgos. */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  const urlSegura = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : '#');

  /** "recién", "hace 5 min", "hace 2 h", "ayer"… */
  function hace(fechaISO, ahora = Date.now()) {
    const min = Math.max(0, Math.round((ahora - Date.parse(fechaISO)) / 60000));
    if (min < 1) return 'recién';
    if (min < 60) return `hace ${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return `hace ${h} h`;
    return h < 48 ? 'ayer' : `hace ${Math.floor(h / 24)} días`;
  }

  function nombreDia(fecha) {
    const hoy = new Date();
    const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
    if (fecha.toDateString() === hoy.toDateString()) return 'Hoy';
    if (fecha.toDateString() === ayer.toDateString()) return 'Ayer';
    const t = fDia.format(fecha);
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  /** Una fila de la tabla de noticias. */
  function fila(n, { mostrarMotivo = false, nueva = false } = {}) {
    const g = Generos.de(n.genero);
    const fecha = new Date(n.fecha);
    const leida = Perfil.leida(n.id);
    return `
      <article class="noticia${leida ? ' leida' : ''}${nueva ? ' nueva' : ''}" data-id="${esc(n.id)}" style="--gen:${g.color}">
        <div class="noticia-hora">
          <strong>${fHora.format(fecha)}</strong>
          <span>${hace(n.fecha)}</span>
        </div>
        <div class="noticia-cuerpo">
          <div class="noticia-etiquetas">
            <span class="etiqueta-genero">${g.emoji} ${esc(g.nombre)}</span>
            <span class="fuente">${esc(n.fuente)}</span>
            ${nueva ? '<span class="etiqueta-nueva">Nueva</span>' : ''}
          </div>
          <h3 class="noticia-titulo">
            <a href="${urlSegura(n.link)}" target="_blank" rel="noopener noreferrer" data-abrir>${esc(n.titulo)}</a>
          </h3>
          ${n.resumen ? `<p class="noticia-resumen">${esc(n.resumen)}</p>` : ''}
          <div class="noticia-acciones">
            ${mostrarMotivo ? `<span class="motivo">${esc(Algoritmo.motivo(n))}</span>` : ''}
            <button type="button" class="accion" data-accion="mas" title="Mostrarme más de ${esc(g.nombre)}">👍 Más de esto</button>
            <button type="button" class="accion" data-accion="menos" title="Ocultar y mostrar menos de ${esc(g.nombre)}">👎 No me interesa</button>
          </div>
        </div>
        ${n.imagen ? `<img class="noticia-imagen" src="${urlSegura(n.imagen)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
      </article>`;
  }

  /**
   * La lista completa.
   * agrupar: separa por día ("Hoy", "Ayer") — se usa en "Último momento".
   */
  function lista(noticias, { cantidad, agrupar = false, mostrarMotivo = false, nuevas = new Set() }) {
    const visibles = noticias.slice(0, cantidad);
    let html = '';
    let diaActual = '';
    for (const n of visibles) {
      if (agrupar) {
        const dia = nombreDia(new Date(n.fecha));
        if (dia !== diaActual) {
          html += `<h2 class="separador-dia">${dia}</h2>`;
          diaActual = dia;
        }
      }
      html += fila(n, { mostrarMotivo, nueva: nuevas.has(n.id) });
    }
    if (noticias.length > cantidad) {
      html += `<button type="button" class="btn ver-mas" data-ver-mas>Ver más noticias (${noticias.length - cantidad})</button>`;
    }
    return `<section class="lista-noticias">${html}</section>`;
  }

  function vacio(titulo, texto, boton = '') {
    return `
      <div class="vacio">
        <div class="vacio-icono" aria-hidden="true">📭</div>
        <h2>${titulo}</h2>
        <p>${texto}</p>
        ${boton}
      </div>`;
  }

  function cargando() {
    return `<div class="lista-noticias">${'<div class="esqueleto"></div>'.repeat(6)}</div>`;
  }

  /** Botones de filtro por género. Primero los que más te gustan. */
  function chips(filtro, conteo) {
    const ordenados = [...Generos.lista].sort((a, b) => Perfil.peso(b.id) - Perfil.peso(a.id));
    const boton = (id, texto, color = '') => `
      <button type="button" class="chip" data-filtro="${id}" aria-pressed="${filtro === id}"
        ${color ? `style="--gen:${color}"` : ''}>${texto}</button>`;
    return boton('todos', 'Todo') + ordenados
      .filter((g) => conteo[g.id])
      .map((g) => boton(g.id, `${g.emoji} ${esc(g.nombre)}`, g.color))
      .join('');
  }

  return { lista, vacio, cargando, chips, hace, esc };
})();
