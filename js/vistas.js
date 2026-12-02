'use strict';
/*
 * vistas.js — Arma el HTML de las publicaciones (estilo Instagram) y de la fila
 * de "historias" con los medios. Solo genera HTML: no maneja clics.
 */
const Vistas = (() => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
  const urlSegura = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : '#');

  /** "recién", "5 min", "2 h", "3 d" — como Instagram. */
  function hace(fechaISO, largo = false) {
    const min = Math.max(0, Math.round((Date.now() - Date.parse(fechaISO)) / 60000));
    if (min < 1) return 'recién';
    if (min < 60) return largo ? `hace ${min} min` : `${min} min`;
    const h = Math.floor(min / 60);
    if (h < 24) return largo ? `hace ${h} h` : `${h} h`;
    const d = Math.floor(h / 24);
    return largo ? `hace ${d} ${d === 1 ? 'día' : 'días'}` : `${d} d`;
  }

  /** Iniciales y color fijo para el "avatar" de cada medio. */
  function avatar(fuente) {
    const palabras = fuente.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
    const iniciales = (palabras.length > 1 ? palabras[0][0] + palabras[1][0] : (palabras[0] || '?').slice(0, 2)).toUpperCase();
    let h = 0;
    for (const c of fuente) h = (h * 31 + c.charCodeAt(0)) % 360;
    return { iniciales, color: `hsl(${h} 45% 38%)` };
  }

  /** El link "lindo" que se muestra en azul. */
  function linkVisible(n) {
    try {
      const u = new URL(n.link);
      if (u.hostname.includes('news.google.com')) return `Leer la nota en ${n.fuente}`;
      const ruta = decodeURIComponent(u.pathname).replace(/\/$/, '');
      return u.hostname.replace(/^www\./, '') + ruta;
    } catch {
      return n.link;
    }
  }

  function publicacion(n, nueva) {
    const a = avatar(n.fuente);
    const etiqueta = n.etiqueta && ETIQUETAS[n.etiqueta];
    const imagen = n.imagen
      ? `<img src="${urlSegura(n.imagen)}" alt="" loading="lazy" referrerpolicy="no-referrer"
           onerror="this.closest('.foto').classList.add('sin-foto'); this.remove()">`
      : '';
    return `
      <article class="post${nueva ? ' nueva' : ''}" data-id="${esc(n.id)}">
        <header class="post-cabecera">
          <span class="avatar" style="background:${a.color}">${esc(a.iniciales)}</span>
          <div class="post-medio">
            <strong>${esc(n.fuente)}</strong>
            ${etiqueta ? `<span>${esc(etiqueta)}</span>` : ''}
          </div>
          ${nueva ? '<span class="punto-nueva" title="Nueva">Nueva</span>' : ''}
          <time datetime="${esc(n.fecha)}" data-fecha="${esc(n.fecha)}">${hace(n.fecha)}</time>
        </header>

        <a class="foto${n.imagen ? '' : ' sin-foto'}" href="${urlSegura(n.link)}" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-hidden="true">
          ${imagen}
          <span class="foto-texto">${esc(n.titulo)}</span>
        </a>

        <div class="post-acciones">
          <a class="icono-btn" href="${urlSegura(n.link)}" target="_blank" rel="noopener noreferrer" aria-label="Abrir la nota">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>
          </a>
          <button class="icono-btn" type="button" data-compartir aria-label="Compartir">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 3 11 14M22 3l-7 19-4-8-8-4z"/></svg>
          </button>
        </div>

        <div class="post-texto">
          <h2><a href="${urlSegura(n.link)}" target="_blank" rel="noopener noreferrer">${esc(n.titulo)}</a></h2>
          ${n.resumen ? `<p>${esc(n.resumen)}</p>` : ''}
          <a class="post-link" href="${urlSegura(n.link)}" target="_blank" rel="noopener noreferrer">${esc(linkVisible(n))}</a>
          <time class="post-fecha" data-fecha-larga="${esc(n.fecha)}">${hace(n.fecha, true)}</time>
        </div>
      </article>`;
  }

  function feed(noticias, { cantidad, nuevas }) {
    let html = noticias.slice(0, cantidad).map((n) => publicacion(n, nuevas.has(n.id))).join('');
    if (noticias.length > cantidad) {
      html += `<button type="button" class="btn ver-mas" data-ver-mas>Ver más publicaciones</button>`;
    } else {
      html += '<p class="fin">Ya viste todas las noticias de los últimos días 💙💛</p>';
    }
    return html;
  }

  /** Fila de círculos con los medios (como las historias de Instagram). */
  function historias(noticias, filtro) {
    const conteo = new Map();
    noticias.forEach((n) => conteo.set(n.fuente, (conteo.get(n.fuente) || 0) + 1));
    const medios = [...conteo.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([f]) => f);
    const circulo = (valor, texto, contenido, estilo = '') => `
      <button type="button" class="historia" data-filtro="${esc(valor)}" aria-pressed="${filtro === valor}">
        <span class="historia-aro"><span class="historia-circulo" style="${estilo}">${contenido}</span></span>
        <span class="historia-nombre">${esc(texto)}</span>
      </button>`;
    return circulo('', 'Todas', '<img src="icono.svg" alt="">')
      + medios.map((f) => {
        const a = avatar(f);
        return circulo(f, f, esc(a.iniciales), `background:${a.color}`);
      }).join('');
  }

  function cargando() {
    return '<div class="post esqueleto"><div></div><div></div><div></div></div>'.repeat(2);
  }

  function vacio(titulo, texto, boton = '') {
    return `<div class="vacio"><img src="icono.svg" alt="" width="64" height="64"><h2>${titulo}</h2><p>${texto}</p>${boton}</div>`;
  }

  return { feed, historias, cargando, vacio, hace, esc };
})();
