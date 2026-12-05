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
  let filtro = '';       // medio elegido en las "historias"
  let etiqueta = '';     // torneo elegido
  let busqueda = '';     // lo que se escribió en el buscador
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
    document.dispatchEvent(new CustomEvent('central:noticias'));
    pintarTorneos();
    const palabras = Vistas.normalizar(busqueda).split(/\s+/).filter(Boolean);
    const lista = datos.noticias.filter((n) => {
      if (filtro === '__videos') { if (n.tipo !== 'video') return false; } else if (filtro && n.fuente !== filtro) return false;
      if (etiqueta && n.etiqueta !== etiqueta) return false;
      if (!palabras.length) return true;
      const texto = Vistas.normalizar(`${n.titulo} ${n.resumen} ${n.fuente} ${ETIQUETAS[n.etiqueta] || ''}`);
      return palabras.every((p) => texto.includes(p));
    });
    pintarResultados(lista.length);
    if (lista.length) {
      contenido.innerHTML = Vistas.feed(lista, { cantidad, nuevas, palabras });
      document.dispatchEvent(new CustomEvent('central:feed'));
    } else if (busqueda || etiqueta || filtro) {
      contenido.innerHTML = Vistas.vacio('No encontramos noticias',
        'Probá con otra palabra o sacá los filtros.',
        '<button type="button" class="btn primario" data-limpiar-filtros>Ver todas las noticias</button>');
    } else {
      contenido.innerHTML = Vistas.vacio('Todavía no hay noticias', 'El robot está buscando. Volvé en unos minutos.');
    }
  }

  /* ---------------------- Buscador, historial y torneos ---------------------- */
  const CLAVE_HISTORIAL = 'carc.central.busquedas';
  const SUGERENCIAS = ['Clásico', 'Gigante de Arroyito', 'Refuerzos', 'Lesión', 'Entrenador', 'Hinchas', 'Reserva', 'Copa'];
  const campo = $('#campo-buscar');
  const panelBuscar = $('#panel-buscar');
  const btnBuscar = $('#btn-buscar');
  const resultados = $('#resultados');
  let busquedas = [];
  try { busquedas = JSON.parse(leer(CLAVE_HISTORIAL)) || []; } catch { busquedas = []; }

  function pintarHistorial() {
    $('#historial').innerHTML = Vistas.historial(busquedas);
    $('#btn-borrar-historial').hidden = !busquedas.length;
  }
  function pintarTorneos() {
    $('#torneos').innerHTML = Vistas.torneos(datos.noticias, etiqueta);
    const conNoticias = Object.keys(ETIQUETAS).filter((k) => datos.noticias.some((n) => n.etiqueta === k));
    $('#torneos-movil').innerHTML = Vistas.chips(conNoticias.map((k) => [k, ETIQUETAS[k]]), etiqueta, 'data-etiqueta');
  }
  function pintarResultados(total) {
    const partes = [];
    if (busqueda) partes.push(`“${Vistas.esc(busqueda)}”`);
    if (etiqueta) partes.push(Vistas.esc(ETIQUETAS[etiqueta]));
    if (filtro) partes.push(filtro === '__videos' ? 'Videos' : Vistas.esc(filtro));
    resultados.hidden = !partes.length;
    if (!partes.length) return;
    resultados.innerHTML = `<span><strong>${total}</strong> ${total === 1 ? 'noticia' : 'noticias'} · ${partes.join(' · ')}</span>
      <button type="button" class="link-btn" data-limpiar-filtros>Limpiar</button>`;
  }

  function guardarBusqueda(texto) {
    const t = texto.trim();
    if (t.length < 2) return;
    busquedas = [t, ...busquedas.filter((b) => Vistas.normalizar(b) !== Vistas.normalizar(t))].slice(0, 8);
    escribir(CLAVE_HISTORIAL, JSON.stringify(busquedas));
    pintarHistorial();
  }

  function buscar(texto, { guardar = false, subir = true } = {}) {
    busqueda = texto.trim();
    if (campo.value !== texto) campo.value = texto;
    $('#btn-limpiar-busqueda').hidden = !campo.value;
    cantidad = CONFIG.porPagina;
    panelBuscar.classList.toggle('con-texto', !!busqueda);
    if (guardar) guardarBusqueda(busqueda);
    if (datos) render();
    // En el celu, al buscar se esconde el teclado y el historial para ver los resultados.
    if (guardar && window.matchMedia('(max-width: 999px)').matches) document.activeElement?.blur();
    if (subir) window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  let esperaBusqueda = null;
  campo.addEventListener('input', () => {
    clearTimeout(esperaBusqueda);
    $('#btn-limpiar-busqueda').hidden = !campo.value;
    esperaBusqueda = setTimeout(() => buscar(campo.value, { subir: false }), 180);
  });
  campo.addEventListener('change', () => guardarBusqueda(campo.value));
  campo.addEventListener('keydown', (e) => { if (e.key === 'Escape') buscar(''); });
  $('#form-buscar').addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(esperaBusqueda);
    buscar(campo.value, { guardar: true });
  });
  $('#btn-limpiar-busqueda').addEventListener('click', () => { buscar(''); campo.focus(); });

  panelBuscar.addEventListener('click', (e) => {
    const quitar = e.target.closest('[data-quitar]');
    if (quitar) {
      busquedas = busquedas.filter((b) => b !== quitar.dataset.quitar);
      escribir(CLAVE_HISTORIAL, JSON.stringify(busquedas));
      pintarHistorial();
      return;
    }
    const item = e.target.closest('[data-buscar]');
    if (item) { buscar(item.dataset.buscar, { guardar: true }); return; }
    const chip = e.target.closest('[data-etiqueta]');
    if (chip) elegirTorneo(chip.dataset.etiqueta);
  });
  $('#btn-borrar-historial').addEventListener('click', () => {
    busquedas = [];
    escribir(CLAVE_HISTORIAL, '[]');
    pintarHistorial();
  });
  $('#torneos').addEventListener('click', (e) => {
    const t = e.target.closest('[data-etiqueta]');
    if (t) elegirTorneo(t.dataset.etiqueta);
  });
  function elegirTorneo(k) {
    etiqueta = etiqueta === k ? '' : k;
    cantidad = CONFIG.porPagina;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // En el celu y el iPad parado, la lupa abre y cierra el buscador.
  btnBuscar.addEventListener('click', () => {
    const abrir = !document.body.classList.contains('buscando');
    document.body.classList.toggle('buscando', abrir);
    btnBuscar.setAttribute('aria-expanded', abrir);
    if (abrir) {
      window.scrollTo({ top: 0 });
      campo.focus();
    }
  });
  // En la compu: tecla "/" para ir directo al buscador.
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/input|textarea/i.test(document.activeElement.tagName) && !document.querySelector('dialog[open]')) {
      e.preventDefault();
      if (!document.body.classList.contains('buscando')) btnBuscar.click();
      campo.focus();
    }
  });

  $('#sugerencias').innerHTML = Vistas.chips(SUGERENCIAS.map((s) => [s, s]), null, 'data-buscar');
  pintarHistorial();

  /* ------------------------------ Avisos ------------------------------ */
  const aviso = $('#aviso');
  let temporizador = null;
  function avisar(texto) {
    clearTimeout(temporizador);
    aviso.textContent = texto;
    // Como "popover" se ve por encima de las ventanas abiertas (chat, etc.).
    if (aviso.showPopover) {
      try { if (aviso.matches(':popover-open')) aviso.hidePopover(); aviso.showPopover(); } catch { /* viejo */ }
    }
    aviso.classList.add('visible');
    temporizador = setTimeout(() => aviso.classList.remove('visible'), 3500);
  }
  /* ----------------------------- Bienvenida ----------------------------- */
  const CLAVE_MISION = 'carc.central.mision';
  const dialogoBienvenida = $('#dialogo-bienvenida');
  function bienvenida(mostrar) {
    if (!mostrar || leer(CLAVE_MISION) || dialogoBienvenida.open) return;
    dialogoBienvenida.classList.toggle('sin-cuentas', !window.FIREBASE_CONFIG);
    if (document.querySelector('dialog[open]')) return;
    dialogoBienvenida.showModal();
  }
  dialogoBienvenida.addEventListener('close', () => escribir(CLAVE_MISION, '1'));
  dialogoBienvenida.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bienvenida]');
    if (!b) return;
    dialogoBienvenida.close();
    if (b.dataset.bienvenida === 'crear') window.Social?.crearCuenta();
    if (b.dataset.bienvenida === 'entrar') window.Social?.entrar();
  });
  window.Central = { avisar, bienvenida };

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
    if (e.target.closest('[data-limpiar-filtros]')) {
      limpiarFiltros();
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
      if (window.Social) { window.Social.enviarNoticia(n); return; } // mandar a un chat
      try {
        if (navigator.share) await navigator.share({ title: n.titulo, url: n.link });
        else {
          await navigator.clipboard.writeText(n.link);
          avisar('Link copiado');
        }
      } catch { /* cancelado */ }
    }
  });

  function limpiarFiltros() {
    filtro = '';
    etiqueta = '';
    buscar('');
  }
  resultados.addEventListener('click', (e) => { if (e.target.closest('[data-limpiar-filtros]')) limpiarFiltros(); });

  pildora.addEventListener('click', () => {
    if (!pendientes) return;
    const conocidas = new Set(datos.noticias.map((n) => n.id));
    aplicar(pendientes, pendientes.noticias.filter((n) => !conocidas.has(n.id)));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  btnActualizar.addEventListener('click', () => revisar({ manual: true }));
  $('.logo').addEventListener('click', () => { if (location.hash) location.hash = ''; window.scrollTo({ top: 0, behavior: 'smooth' }); });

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
  $('#btn-invitar-panel').addEventListener('click', () => dialogoInvitar.showModal());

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
    setTimeout(() => { if (!document.querySelector('dialog[open]')) cartel.hidden = false; }, 4000);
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

  /* --------------------------- Secciones (tabs) --------------------------- */
  const VISTAS = ['inicio', 'partidos', 'pases', 'historia', 'tribuna', 'perfil'];
  let vistaActual = 'inicio';
  function irA() {
    const v = location.hash.replace('#', '');
    const vista = VISTAS.includes(v) ? v : 'inicio';
    const cambio = vista !== vistaActual;
    vistaActual = vista;
    document.querySelectorAll('.vista').forEach((s) => { s.hidden = s.dataset.vista !== vista; });
    document.querySelectorAll('.tabbar [data-tab]').forEach((t) => {
      if (t.dataset.tab === vista) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    document.documentElement.dataset.vista = vista;
    if (vista !== 'inicio') pildora.hidden = true;
    if (cambio) window.scrollTo({ top: 0 });
    document.dispatchEvent(new CustomEvent('central:vista', { detail: vista }));
  }
  window.addEventListener('hashchange', irA);
  document.querySelector('.tabbar').addEventListener('click', (e) => {
    const t = e.target.closest('a.tab');
    if (t && t.dataset.tab === vistaActual) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' }); // tocar la misma pestaña: volver arriba
    } else if (t && t.dataset.tab === 'inicio') {
      e.preventDefault();
      history.pushState(null, '', location.pathname + location.search);
      irA();
    }
  });
  window.Central.vista = () => vistaActual;
  window.Central.noticia = (id) => datos?.noticias.find((x) => x.id === id) || null;
  window.Central.noticias = () => datos?.noticias || [];
  /** Va al inicio y busca un texto (por ejemplo, el nombre de un jugador). */
  window.Central.buscar = (texto) => {
    if (location.hash) { history.pushState(null, '', location.pathname + location.search); irA(); }
    buscar(texto, { guardar: true });
  };
  window.Central.descargarJSON = async (archivo) => {
    const urls = [`https://raw.githubusercontent.com/${CONFIG.repo}/refs/heads/${CONFIG.rama}/datos/${archivo}`, `datos/${archivo}`];
    const r = await Promise.allSettled(urls.map(async (u) => {
      const x = await fetch(`${u}?t=${Date.now()}`, { cache: 'no-store' });
      if (!x.ok) throw new Error(x.status);
      return x.json();
    }));
    const ok = r.filter((x) => x.status === 'fulfilled' && x.value).map((x) => x.value);
    if (!ok.length) throw new Error('sin datos');
    return ok.sort((a, b) => String(b.actualizado).localeCompare(String(a.actualizado)))[0];
  };
  irA();

  /* ------------------------- Actualizar la app ------------------------- */
  // La app instalada en el inicio guarda su propia copia; así se entera si hay una versión nueva.
  async function revisarVersion() {
    try {
      const r = await fetch(`version.txt?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) return;
      const nueva = (await r.text()).trim();
      if (!/^\d+$/.test(nueva) || nueva === CONFIG.version) return;
      if (sessionStorage.getItem('carc.central.recargada') === nueva) return; // no recargar en bucle
      sessionStorage.setItem('carc.central.recargada', nueva);
      location.replace(`${location.pathname}?v=${nueva}`);
    } catch { /* sin conexión */ }
  }

  /* ------------------------------ Arranque ------------------------------ */
  try {
    const cache = JSON.parse(leer(CLAVE_CACHE));
    if (esDeCentral(cache)) datos = cache;
  } catch { /* sin cache */ }

  render();
  revisar();
  revisarVersion();
  // Bienvenida (misión + crear cuenta): la pide social.js cuando sabe si hay sesión.
  // Si no hay chat configurado, se muestra igual pero sin los botones de cuenta.
  if (!window.FIREBASE_CONFIG) setTimeout(() => window.Central.bienvenida(true), 300);

  setInterval(() => { if (!document.hidden) revisar(); }, CONFIG.segundosEntreRevisiones * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) revisarVersion();
    if (!document.hidden && Date.now() - ultimaRevision > 30000) revisar();
  });
  setInterval(() => {
    pintarEstado();
    document.querySelectorAll('[data-fecha]').forEach((t) => { t.textContent = Vistas.hace(t.dataset.fecha); });
    document.querySelectorAll('[data-fecha-larga]').forEach((t) => { t.textContent = Vistas.hace(t.dataset.fechaLarga, true); });
  }, 30000);
})();
