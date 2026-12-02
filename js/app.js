'use strict';
/*
 * app.js — El "cerebro": descarga las noticias de Central, dibuja el feed,
 * revisa cada minuto si hay nuevas y maneja los botones.
 */
(() => {
  const $ = (s) => document.querySelector(s);
  const contenido = $('#contenido');
  const historias = $('#historias');
  const estado = $('#estado');
  const pildora = $('#pildora-nuevas');
  const btnActualizar = $('#btn-actualizar');

  const CLAVE_CACHE = 'carc.central.cache.v1';
  const CLAVE_BIENVENIDA = 'carc.central.bienvenida';
  const URLS = [
    `https://raw.githubusercontent.com/${CONFIG.repo}/refs/heads/${CONFIG.rama}/datos/noticias.json`,
    'datos/noticias.json',
  ];

  let datos = null;
  let pendientes = null;
  let nuevas = new Set();
  let filtro = '';
  let cantidad = CONFIG.porPagina;
  let error = false;
  let ultimaRevision = 0;

  const leer = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const escribir = (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin espacio */ } };
  const esDeCentral = (d) => d && d.tema === 'rosario-central' && Array.isArray(d.noticias);

  /* ---------------------------- Descargar ---------------------------- */
  async function descargar() {
    const resp = await Promise.allSettled(URLS.map(async (url) => {
      const r = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }));
    const validas = resp.filter((r) => r.status === 'fulfilled' && esDeCentral(r.value)).map((r) => r.value);
    if (!validas.length) throw new Error('Sin noticias');
    return validas.sort((a, b) => String(b.actualizado).localeCompare(String(a.actualizado)))[0];
  }

  async function revisar({ manual = false } = {}) {
    ultimaRevision = Date.now();
    btnActualizar.classList.add('girando');
    try {
      const nuevo = await descargar();
      error = false;
      if (datos && nuevo.actualizado === datos.actualizado) {
        if (manual) avisar('No hay noticias nuevas por ahora');
        return;
      }
      escribir(CLAVE_CACHE, JSON.stringify(nuevo));
      const conocidas = new Set((pendientes || datos)?.noticias.map((n) => n.id) || []);
      const recien = datos ? nuevo.noticias.filter((n) => !conocidas.has(n.id)) : [];

      if (datos && !manual && window.scrollY > 300 && recien.length) {
        pendientes = nuevo;
        pildora.textContent = `↑ ${recien.length} ${recien.length === 1 ? 'publicación nueva' : 'publicaciones nuevas'}`;
        pildora.hidden = false;
      } else {
        aplicar(nuevo, recien);
        if (manual) {
          avisar(recien.length
            ? `${recien.length} ${recien.length === 1 ? 'noticia nueva' : 'noticias nuevas'}`
            : 'No hay noticias nuevas por ahora');
        }
      }
    } catch (e) {
      console.warn(e);
      error = true;
      if (manual || !datos) avisar('No se pudieron cargar las noticias. Revisá tu conexión.');
      if (!datos) render();
    } finally {
      pintarEstado();
      setTimeout(() => btnActualizar.classList.remove('girando'), 400);
    }
  }

  function aplicar(nuevo, recien = []) {
    datos = nuevo;
    pendientes = null;
    pildora.hidden = true;
    nuevas = new Set(recien.map((n) => n.id));
    render();
  }

  /* ----------------------------- Dibujar ----------------------------- */
  function pintarEstado() {
    if (!datos) {
      estado.textContent = error ? 'Sin conexión' : 'Cargando…';
      return;
    }
    const ultima = datos.noticias[0];
    estado.textContent = ultima ? `Última noticia ${Vistas.hace(ultima.fecha, true)}` : 'Sin noticias recientes';
  }

  function render() {
    pintarEstado();
    if (!datos) {
      historias.innerHTML = '';
      contenido.innerHTML = error
        ? Vistas.vacio('No se pudieron cargar las noticias', 'Revisá tu conexión y probá de nuevo.',
          '<button type="button" class="btn primario" data-reintentar>Reintentar</button>')
        : Vistas.cargando();
      return;
    }
    historias.innerHTML = Vistas.historias(datos.noticias, filtro);
    const lista = filtro ? datos.noticias.filter((n) => n.fuente === filtro) : datos.noticias;
    contenido.innerHTML = lista.length
      ? Vistas.feed(lista, { cantidad, nuevas })
      : Vistas.vacio('Todavía no hay noticias', 'El robot está buscando. Volvé en unos minutos.');
  }

  /* ------------------------------ Avisos ------------------------------ */
  const aviso = $('#aviso');
  let temporizador = null;
  function avisar(texto) {
    clearTimeout(temporizador);
    aviso.textContent = texto;
    aviso.classList.add('visible');
    temporizador = setTimeout(() => aviso.classList.remove('visible'), 3500);
  }

  /* ------------------------------ Eventos ------------------------------ */
  historias.addEventListener('click', (e) => {
    const h = e.target.closest('[data-filtro]');
    if (!h) return;
    filtro = h.dataset.filtro;
    cantidad = CONFIG.porPagina;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  contenido.addEventListener('click', async (e) => {
    if (e.target.closest('[data-ver-mas]')) {
      cantidad += CONFIG.porPagina;
      render();
      return;
    }
    if (e.target.closest('[data-reintentar]')) {
      revisar({ manual: true });
      return;
    }
    const compartir = e.target.closest('[data-compartir]');
    if (compartir) {
      const id = compartir.closest('[data-id]').dataset.id;
      const n = datos.noticias.find((x) => x.id === id);
      if (!n) return;
      try {
        if (navigator.share) await navigator.share({ title: n.titulo, url: n.link });
        else {
          await navigator.clipboard.writeText(n.link);
          avisar('Link copiado');
        }
      } catch { /* cancelado */ }
    }
  });

  pildora.addEventListener('click', () => {
    if (!pendientes) return;
    const conocidas = new Set(datos.noticias.map((n) => n.id));
    aplicar(pendientes, pendientes.noticias.filter((n) => !conocidas.has(n.id)));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  btnActualizar.addEventListener('click', () => revisar({ manual: true }));
  $('.logo').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));

  /* -------------------------- Notificaciones -------------------------- */
  const dialogo = $('#dialogo-notificaciones');
  $('#nombre-canal').textContent = CONFIG.temaNotificaciones;
  dialogo.addEventListener('click', (e) => {
    if (e.target === dialogo || e.target.closest('[data-cerrar]')) dialogo.close();
  });
  dialogo.addEventListener('close', () => escribir(CLAVE_BIENVENIDA, '1'));
  $('#btn-notificaciones').addEventListener('click', () => dialogo.showModal());

  $('#btn-copiar').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(CONFIG.temaNotificaciones);
      avisar('Nombre del canal copiado');
    } catch {
      const r = document.createRange();
      r.selectNodeContents($('#nombre-canal'));
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      avisar('Mantené apretado el nombre para copiarlo');
    }
  });

  /* ------------------------ Invitar e instalar ------------------------ */
  const URL_APP = 'https://feligalacho-collab.github.io/CARC/';
  const TEXTO_INVITACION = 'Bajate Central al Día: todas las noticias del Canalla en un solo lugar, con notificaciones al instante 💙💛';
  const dialogoInvitar = $('#dialogo-invitar');
  dialogoInvitar.addEventListener('click', (e) => {
    if (e.target === dialogoInvitar) dialogoInvitar.close();
  });
  $('#btn-invitar').addEventListener('click', () => dialogoInvitar.showModal());

  async function copiarLink() {
    try {
      await navigator.clipboard.writeText(URL_APP);
      avisar('Link copiado. ¡Pegalo donde quieras!');
    } catch {
      avisar(URL_APP);
    }
  }
  $('#btn-copiar-link').addEventListener('click', copiarLink);
  $('#btn-compartir-app').addEventListener('click', async () => {
    if (!navigator.share) { copiarLink(); return; }
    try { await navigator.share({ title: 'Central al Día', text: TEXTO_INVITACION, url: URL_APP }); } catch { /* cancelado */ }
  });

  // Cartel "Instalá Central al Día": solo si la app no está instalada todavía.
  const CLAVE_CARTEL = 'carc.central.cartel';
  const cartel = $('#cartel-instalar');
  const instalada = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let pedidoInstalacion = null; // Android/Chrome: permite instalar con un toque

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedidoInstalacion = e;
  });
  if (!instalada && !leer(CLAVE_CARTEL)) {
    setTimeout(() => { if (!dialogo.open) cartel.hidden = false; }, 4000);
  }
  $('#btn-cerrar-cartel').addEventListener('click', () => {
    cartel.hidden = true;
    escribir(CLAVE_CARTEL, '1');
  });
  $('#btn-instalar').addEventListener('click', async () => {
    if (pedidoInstalacion) {
      pedidoInstalacion.prompt();
      const { outcome } = await pedidoInstalacion.userChoice;
      pedidoInstalacion = null;
      if (outcome === 'accepted') cartel.hidden = true;
      return;
    }
    dialogoInvitar.showModal();
    dialogoInvitar.querySelector('.instalar').scrollIntoView({ block: 'nearest' });
  });

  /* ------------------------------ Arranque ------------------------------ */
  try {
    const cache = JSON.parse(leer(CLAVE_CACHE));
    if (esDeCentral(cache)) datos = cache;
  } catch { /* sin cache */ }

  render();
  revisar();
  if (!leer(CLAVE_BIENVENIDA)) dialogo.showModal();

  setInterval(() => { if (!document.hidden) revisar(); }, CONFIG.segundosEntreRevisiones * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - ultimaRevision > 30000) revisar();
  });
  setInterval(() => {
    pintarEstado();
    document.querySelectorAll('[data-fecha]').forEach((t) => { t.textContent = Vistas.hace(t.dataset.fecha); });
    document.querySelectorAll('[data-fecha-larga]').forEach((t) => { t.textContent = Vistas.hace(t.dataset.fechaLarga, true); });
  }, 30000);
})();
