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

  /*
   * Página web de cada medio, para mostrar su logo. Se arma con los links de sus notas;
   * para los más conocidos ya la sabemos.
   */
  const DOMINIOS_CONOCIDOS = {
    'Olé': 'ole.com.ar', 'TyC Sports': 'tycsports.com', 'ESPN Argentina': 'espn.com.ar', 'ESPN Deportes': 'espn.com',
    'ESPN': 'espn.com.ar', 'La Capital': 'lacapital.com.ar', 'Rosario3': 'rosario3.com', 'Rosario Central': 'rosariocentral.com',
    'Infobae': 'infobae.com', 'La Nación': 'lanacion.com.ar', 'Clarín': 'clarin.com', 'Clarin.com': 'clarin.com',
    'Página|12': 'pagina12.com.ar', 'El Gráfico': 'elgrafico.com.ar', 'Doble Amarilla': 'dobleamarilla.com.ar',
    'Bolavip Argentina': 'bolavip.com', 'TN': 'tn.com.ar', 'Perfil': 'perfil.com', 'Ambito': 'ambito.com', 'Ámbito': 'ambito.com',
    'Cadena 3 Argentina': 'cadena3.com', 'El Litoral': 'ellitoral.com', 'Crónica': 'cronica.com.ar', 'C5N': 'c5n.com',
    'Diario Popular': 'diariopopular.com.ar', 'Filo News': 'filo.news', 'El Ciudadano': 'elciudadanoweb.com',
  };
  let dominios = {};

  /** Calcula el dominio más usado por cada medio (se llama cada vez que llegan noticias). */
  function aprenderDominios(noticias) {
    const cuenta = {};
    noticias.forEach((n) => {
      try {
        const host = new URL(n.link).hostname.replace(/^(www|m|amp)\./, '');
        if (host.includes('news.google.com') || host.includes('bing.com')) return;
        cuenta[n.fuente] ??= {};
        cuenta[n.fuente][host] = (cuenta[n.fuente][host] || 0) + 1;
      } catch { /* link raro */ }
    });
    dominios = { ...DOMINIOS_CONOCIDOS };
    Object.entries(cuenta).forEach(([fuente, hosts]) => {
      if (!dominios[fuente]) dominios[fuente] = Object.entries(hosts).sort((a, b) => b[1] - a[1])[0][0];
    });
  }

  /** Iniciales, color fijo y logo para el "avatar" de cada medio. */
  function avatar(fuente) {
    const palabras = fuente.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
    const iniciales = (palabras.length > 1 ? palabras[0][0] + palabras[1][0] : (palabras[0] || '?').slice(0, 2)).toUpperCase();
    let h = 0;
    for (const c of fuente) h = (h * 31 + c.charCodeAt(0)) % 360;
    const dominio = dominios[fuente];
    const logo = dominio === 'rosariocentral.com'
      ? 'icono-180.png'
      : dominio ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(dominio)}&sz=128` : null;
    return { iniciales, color: `hsl(${h} 45% 38%)`, logo };
  }

  /** El círculo del medio: su logo, o sus iniciales si no hay logo. */
  function circuloMedio(a) {
    return `${esc(a.iniciales)}${a.logo
      ? `<img class="logo-medio" src="${esc(a.logo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`
      : ''}`;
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

  /** Saca tildes y mayúsculas, para buscar "pase" y encontrar "PASÉ". */
  const normalizar = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  /** Pinta en amarillo las palabras buscadas (sin importar tildes). */
  const VARIANTES = { a: '[aáàä]', e: '[eéèë]', i: '[iíìï]', o: '[oóòö]', u: '[uúùü]', n: '[nñ]' };
  function resaltar(texto, palabras) {
    const html = esc(texto);
    const limpias = (palabras || []).filter((p) => p.length > 1 && !/[&<>"';#]/.test(p));
    if (!limpias.length) return html;
    const patron = limpias
      .map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[aeioun]/g, (c) => VARIANTES[c]))
      .join('|');
    return html.replace(new RegExp(`(${patron})`, 'gi'), '<mark>$1</mark>');
  }

  function publicacion(n, nueva, palabras) {
    const a = avatar(n.fuente);
    const video = n.tipo === 'video';
    const etiqueta = n.etiqueta && ETIQUETAS[n.etiqueta];
    const imagen = n.imagen
      ? `<img src="${urlSegura(n.imagen)}" alt="" loading="lazy" referrerpolicy="no-referrer"
           onerror="this.closest('.foto').classList.add('sin-foto'); this.remove()">`
      : '';
    return `
      <article class="post${nueva ? ' nueva' : ''}" data-id="${esc(n.id)}">
        <header class="post-cabecera">
          <span class="avatar" style="background:${a.color}">${circuloMedio(a)}</span>
          <div class="post-medio">
            <strong>${esc(n.fuente)}${video ? ' <span class="chip-video">VIDEO</span>' : ''}</strong>
            ${etiqueta ? `<span>${esc(etiqueta)}</span>` : ''}
          </div>
          ${nueva ? '<span class="punto-nueva" title="Nueva">Nueva</span>' : ''}
          <time datetime="${esc(n.fecha)}" data-fecha="${esc(n.fecha)}">${hace(n.fecha)}</time>
        </header>

        <a class="foto${n.imagen ? '' : ' sin-foto'}${video ? ' es-video' : ''}" href="${urlSegura(n.link)}" target="_blank" rel="noopener noreferrer" tabindex="-1" aria-hidden="true">
          ${imagen}
          <span class="foto-texto">${esc(n.titulo)}</span>
          ${video ? '<span class="play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span>' : ''}
          <span class="corazon-grande" aria-hidden="true">💙</span>
        </a>

        <div class="post-acciones">
          <button class="icono-btn accion-reaccion" type="button" data-reaccionar aria-label="Me gusta" aria-pressed="false">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.5 8.1 3.6 4.5 7.2 4.5c2 0 3.6 1.1 4.8 2.8 1.2-1.7 2.8-2.8 4.8-2.8 3.6 0 5.7 3.6 4.5 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>
            <span class="cuenta" data-cuenta-reacciones></span>
          </button>
          <button class="icono-btn accion-comentar" type="button" data-comentar aria-label="Comentarios">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 12a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.1-4.6A8.5 8.5 0 1 1 20.5 12z"/></svg>
            <span class="cuenta" data-cuenta-comentarios></span>
          </button>
          <button class="icono-btn" type="button" data-compartir aria-label="Enviar">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 3 11 14M22 3l-7 19-4-8-8-4z"/></svg>
          </button>
          <a class="icono-btn accion-abrir" href="${urlSegura(n.link)}" target="_blank" rel="noopener noreferrer" aria-label="${video ? 'Ver el video' : 'Abrir la nota'}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>
          </a>
        </div>

        <div class="post-texto">
          <h2><a href="${urlSegura(n.link)}" target="_blank" rel="noopener noreferrer">${resaltar(n.titulo, palabras)}</a></h2>
          ${n.resumen ? `<p>${resaltar(n.resumen, palabras)}</p>` : ''}
          <a class="post-link" href="${urlSegura(n.link)}" target="_blank" rel="noopener noreferrer">${esc(linkVisible(n))}</a>
          <time class="post-fecha" data-fecha-larga="${esc(n.fecha)}">${hace(n.fecha, true)}</time>
        </div>
      </article>`;
  }

  function feed(noticias, { cantidad, nuevas, palabras }) {
    let html = noticias.slice(0, cantidad).map((n) => publicacion(n, nuevas.has(n.id), palabras)).join('');
    if (noticias.length > cantidad) {
      html += `<button type="button" class="btn ver-mas" data-ver-mas>Ver más publicaciones</button>`;
    } else {
      html += '<p class="fin">Ya viste todas las noticias de los últimos días 💙💛</p>';
    }
    return html;
  }

  /** Fila de círculos con los medios (como las historias de Instagram). */
  function historias(noticias, filtro) {
    aprenderDominios(noticias);
    const conteo = new Map();
    noticias.forEach((n) => conteo.set(n.fuente, (conteo.get(n.fuente) || 0) + 1));
    const medios = [...conteo.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([f]) => f);
    const circulo = (valor, texto, contenido, estilo = '') => `
      <button type="button" class="historia" data-filtro="${esc(valor)}" aria-pressed="${filtro === valor}">
        <span class="historia-aro"><span class="historia-circulo" style="${estilo}">${contenido}</span></span>
        <span class="historia-nombre">${esc(texto)}</span>
      </button>`;
    const hayVideos = noticias.some((n) => n.tipo === 'video');
    const resumen = `
      <button type="button" class="historia historia-resumen" data-resumen aria-label="Central en 1 minuto">
        <span class="historia-aro"><span class="historia-circulo"><img class="logo-medio" src="escudo.png" alt=""><b class="un-minuto">1'</b></span></span>
        <span class="historia-nombre">En 1 minuto</span>
      </button>`;
    return resumen + circulo('', 'Todas', '<img class="logo-medio" src="icono-180.png" alt="">')
      + (hayVideos ? circulo('__videos', 'Videos', '<span class="circulo-video">▶</span>', 'background:#c4302b') : '')
      + medios.map((f) => {
        const a = avatar(f);
        return circulo(f, f, circuloMedio(a), `background:${a.color}`);
      }).join('');
  }

  /** Lista de búsquedas recientes. */
  function historial(busquedas) {
    if (!busquedas.length) return '<li class="historial-vacio">Todavía no buscaste nada.</li>';
    return busquedas.map((b) => `
      <li>
        <button type="button" class="historial-item" data-buscar="${esc(b)}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          <span>${esc(b)}</span>
        </button>
        <button type="button" class="historial-quitar" data-quitar="${esc(b)}" aria-label="Quitar ${esc(b)}">✕</button>
      </li>`).join('');
  }

  /** Chips para tocar y buscar. */
  function chips(lista, activo, atributo) {
    return lista.map(([valor, texto]) => `
      <button type="button" class="chip" ${atributo}="${esc(valor)}" aria-pressed="${activo === valor}">${esc(texto)}</button>`).join('');
  }

  /** Torneos con la cantidad de noticias de cada uno. */
  function torneos(noticias, activo) {
    const conteo = {};
    noticias.forEach((n) => { if (n.etiqueta) conteo[n.etiqueta] = (conteo[n.etiqueta] || 0) + 1; });
    const lista = Object.keys(ETIQUETAS).filter((k) => conteo[k]);
    if (!lista.length) return '<li class="historial-vacio">Sin noticias de torneos esta semana.</li>';
    return lista.map((k) => `
      <li><button type="button" class="torneo" data-etiqueta="${esc(k)}" aria-pressed="${activo === k}">
        <span>${esc(ETIQUETAS[k])}</span><span class="cuenta">${conteo[k]}</span>
      </button></li>`).join('');
  }

  function cargando() {
    return '<div class="post esqueleto"><div></div><div></div><div></div></div>'.repeat(2);
  }

  function vacio(titulo, texto, boton = '') {
    return `<div class="vacio"><img src="escudo.png" alt="" width="40" height="74"><h2>${titulo}</h2><p>${texto}</p>${boton}</div>`;
  }

  return { feed, historias, historial, chips, torneos, cargando, vacio, hace, esc, normalizar };
})();
