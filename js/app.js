'use strict';
/*
 * app.js — El "cerebro" de la app: descarga las noticias, decide qué pestaña
 * y filtro se muestran, dibuja la pantalla y responde a los botones.
 */
(() => {
  const $ = (selector) => document.querySelector(selector);
  const contenido = $('#contenido');
  const chips = $('#chips');
  const estado = $('#estado');
  const estadoTexto = $('#estado-texto');
  const pildora = $('#pildora-nuevas');
  const btnActualizar = $('#btn-actualizar');

  const CLAVE_CACHE = 'carc.noticias.cache.v1';
  const CLAVE_PESTANA = 'carc.pestana';
  const URLS_DATOS = [
    // Directo del repositorio: se ve apenas el robot guarda noticias nuevas.
    `https://raw.githubusercontent.com/${CONFIG.repo}/refs/heads/${CONFIG.rama}/datos/noticias.json`,
    // La copia publicada junto con la app (GitHub Pages).
    'datos/noticias.json',
  ];

  let pestana = leerLocal(CLAVE_PESTANA) === 'ultimo' ? 'ultimo' : 'paraVos';
  let filtro = 'todos';
  let cantidad = CONFIG.noticiasPorPagina;
  let datos = null;          // { actualizado, noticias: [...] }
  let pendientes = null;     // noticias nuevas que esperan a que toques la píldora
  let nuevasIds = new Set(); // para marcar las recién llegadas
  let error = false;
  let ultimaRevision = 0;

  function leerLocal(clave) {
    try { return localStorage.getItem(clave); } catch { return null; }
  }
  function escribirLocal(clave, valor) {
    try { localStorage.setItem(clave, valor); } catch { /* sin espacio */ }
  }

  /* ---------------------------- Descargar ---------------------------- */
  async function descargar() {
    const respuestas = await Promise.allSettled(URLS_DATOS.map(async (url) => {
      const r = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }));
    const validas = respuestas
      .filter((r) => r.status === 'fulfilled' && Array.isArray(r.value?.noticias))
      .map((r) => r.value);
    if (!validas.length) throw new Error('No se pudieron descargar las noticias');
    // Si las dos copias responden, nos quedamos con la más nueva.
    return validas.sort((a, b) => String(b.actualizado).localeCompare(String(a.actualizado)))[0];
  }

  async function actualizar({ manual = false } = {}) {
    ultimaRevision = Date.now();
    btnActualizar.classList.add('girando');
    try {
      const nuevo = await descargar();
      error = false;
      if (datos && nuevo.actualizado === datos.actualizado) {
        if (manual) avisar('Ya estás al día ✅');
        return;
      }
      escribirLocal(CLAVE_CACHE, JSON.stringify(nuevo));

      const conocidas = new Set((pendientes || datos)?.noticias.map((n) => n.id) || []);
      const recien = datos ? nuevo.noticias.filter((n) => !conocidas.has(n.id) && !Perfil.oculta(n.id)) : [];

      // Si estás leyendo más abajo, no te movemos la lista: mostramos un aviso arriba.
      if (datos && !manual && window.scrollY > 200 && recien.length) {
        pendientes = nuevo;
        mostrarPildora(recien.length);
        datos.actualizado = nuevo.actualizado;
        pintarEstado();
      } else {
        aplicar(nuevo, recien);
        if (manual) avisar(!recien.length ? 'Ya estás al día ✅' : recien.length === 1 ? '1 noticia nueva' : `${recien.length} noticias nuevas`);
      }
    } catch (e) {
      console.warn(e);
      error = true;
      if (manual || !datos) avisar('No se pudieron cargar las noticias. Revisá tu conexión.');
      if (!datos) render();
    } finally {
      setTimeout(() => btnActualizar.classList.remove('girando'), 400);
    }
  }

  function aplicar(nuevo, recien = []) {
    datos = nuevo;
    pendientes = null;
    pildora.hidden = true;
    nuevasIds = new Set(recien.map((n) => n.id));
    render();
  }

  function mostrarPildora(n) {
    pildora.textContent = `↑ ${n} ${n === 1 ? 'noticia nueva' : 'noticias nuevas'}`;
    pildora.hidden = false;
  }

  /* ----------------------------- Dibujar ----------------------------- */
  function pintarEstado() {
    if (!datos) {
      estadoTexto.textContent = error ? 'Sin conexión' : 'Cargando…';
      return;
    }
    const minutos = (Date.now() - Date.parse(datos.actualizado)) / 60000;
    const atrasado = minutos > 90;
    estado.classList.toggle('atrasado', atrasado || error);
    estadoTexto.textContent = `${atrasado ? '' : 'En vivo · '}actualizado ${Vistas.hace(datos.actualizado)}`;
  }

  function listaActual() {
    const todas = datos.noticias;
    if (filtro !== 'todos') return Algoritmo.ultimoMomento(todas).filter((n) => n.genero === filtro);
    return pestana === 'paraVos' ? Algoritmo.paraVos(todas) : Algoritmo.ultimoMomento(todas);
  }

  function render() {
    document.querySelectorAll('[data-pestana]').forEach((b) => {
      b.setAttribute('aria-selected', String(b.dataset.pestana === pestana));
    });
    pintarEstado();

    if (!datos) {
      chips.innerHTML = '';
      contenido.innerHTML = error
        ? Vistas.vacio('No se pudieron cargar las noticias', 'Revisá tu conexión a internet y probá de nuevo.',
          '<button type="button" class="btn primario" data-reintentar>Reintentar</button>')
        : Vistas.cargando();
      return;
    }

    const conteo = {};
    datos.noticias.forEach((n) => { if (!Perfil.oculta(n.id)) conteo[n.genero] = (conteo[n.genero] || 0) + 1; });
    if (filtro !== 'todos' && !conteo[filtro]) filtro = 'todos';
    chips.innerHTML = Vistas.chips(filtro, conteo);

    const lista = listaActual();
    if (!lista.length) {
      contenido.innerHTML = pestana === 'paraVos' && filtro === 'todos'
        ? Vistas.vacio('Por ahora no hay noticias de tus temas',
          'Mirá todas las noticias en "Último momento" o sumá más temas en tus gustos.',
          '<button type="button" class="btn primario" data-ir-ultimo>Ver último momento</button>')
        : Vistas.vacio('No hay noticias acá', 'Probá con otro filtro.');
      return;
    }

    contenido.innerHTML = Vistas.lista(lista, {
      cantidad,
      agrupar: pestana === 'ultimo' || filtro !== 'todos',
      mostrarMotivo: pestana === 'paraVos' && filtro === 'todos',
      nuevas: nuevasIds,
    });
  }

  /* ------------------------------ Avisos ------------------------------ */
  const aviso = $('#aviso');
  let temporizadorAviso = null;

  function avisar(texto, accion = null) {
    clearTimeout(temporizadorAviso);
    aviso.innerHTML = `<span>${Vistas.esc(texto)}</span>`;
    if (accion) {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.textContent = accion.texto;
      boton.addEventListener('click', () => { aviso.classList.remove('visible'); accion.hacer(); });
      aviso.appendChild(boton);
    }
    aviso.classList.add('visible');
    temporizadorAviso = setTimeout(() => aviso.classList.remove('visible'), 4500);
  }

  /* ------------------------------ Eventos ------------------------------ */
  const noticiaDe = (el) => {
    const fila = el.closest('[data-id]');
    return fila && datos ? datos.noticias.find((n) => n.id === fila.dataset.id) : null;
  };

  function irArriba() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  document.querySelectorAll('[data-pestana]').forEach((b) => {
    b.addEventListener('click', () => {
      pestana = b.dataset.pestana;
      filtro = 'todos';
      cantidad = CONFIG.noticiasPorPagina;
      escribirLocal(CLAVE_PESTANA, pestana);
      render();
      irArriba();
    });
  });

  chips.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-filtro]');
    if (!chip) return;
    filtro = chip.dataset.filtro;
    cantidad = CONFIG.noticiasPorPagina;
    render();
    chips.querySelector(`[data-filtro="${filtro}"]`)?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
    irArriba();
  });

  // Al abrir una noticia, el algoritmo aprende (también con clic del medio o "abrir en otra pestaña").
  const alAbrir = (e) => {
    const enlace = e.target.closest('[data-abrir]');
    if (!enlace) return;
    const n = noticiaDe(enlace);
    if (n) {
      Perfil.registrarLectura(n);
      enlace.closest('.noticia').classList.add('leida');
    }
  };
  contenido.addEventListener('click', alAbrir);
  contenido.addEventListener('auxclick', alAbrir);

  contenido.addEventListener('click', (e) => {
    const accion = e.target.closest('[data-accion]');
    if (accion) {
      const n = noticiaDe(accion);
      if (!n) return;
      const g = Generos.de(n.genero);
      if (accion.dataset.accion === 'mas') {
        Perfil.masDeEsto(n);
        accion.classList.add('hecho');
        avisar(`Vas a ver más de ${g.nombre} ${g.emoji}`);
      } else {
        Perfil.noMeInteresa(n);
        const fila = accion.closest('.noticia');
        fila.classList.add('saliendo');
        setTimeout(render, 250);
        avisar(`Vas a ver menos de ${g.nombre}`, {
          texto: 'Deshacer',
          hacer() { Perfil.deshacerOcultar(n); render(); },
        });
      }
      return;
    }
    if (e.target.closest('[data-ver-mas]')) {
      cantidad += CONFIG.noticiasPorPagina;
      render();
      return;
    }
    if (e.target.closest('[data-ir-ultimo]')) {
      $('[data-pestana="ultimo"]').click();
      return;
    }
    if (e.target.closest('[data-reintentar]')) actualizar({ manual: true });
  });

  pildora.addEventListener('click', () => {
    if (!pendientes) return;
    const conocidas = new Set(datos.noticias.map((n) => n.id));
    aplicar(pendientes, pendientes.noticias.filter((n) => !conocidas.has(n.id)));
    irArriba();
  });

  btnActualizar.addEventListener('click', () => actualizar({ manual: true }));

  /* ---------------------------- Mis gustos ---------------------------- */
  const dialogoGustos = $('#dialogo-gustos');
  dialogoGustos.addEventListener('click', (e) => {
    if (e.target === dialogoGustos || e.target.closest('[data-cerrar]')) dialogoGustos.close();
  });

  function textoNivel(p) {
    if (p <= 0) return 'No me interesa';
    if (p < 1.5) return 'Un poco';
    if (p < 2.5) return 'Bastante';
    if (p < 3.5) return 'Mucho';
    return '¡Me encanta!';
  }

  $('#btn-gustos').addEventListener('click', () => {
    const ordenados = [...Generos.lista].sort((a, b) => Perfil.peso(b.id) - Perfil.peso(a.id));
    $('#lista-gustos').innerHTML = ordenados.map((g) => {
      const p = Perfil.peso(g.id);
      return `
        <li class="fila-gusto${p <= 0 ? ' apagado' : ''}" style="--gen:${g.color}">
          <span class="gusto-nombre">${g.emoji} ${Vistas.esc(g.nombre)}</span>
          <span class="gusto-barra"><span style="width:${(p / Perfil.PESO_MAXIMO) * 100}%"></span></span>
          <span class="gusto-nivel">${textoNivel(p)}</span>
        </li>`;
    }).join('');
    dialogoGustos.showModal();
  });

  const alTerminarEncuesta = () => {
    pestana = 'paraVos';
    filtro = 'todos';
    cantidad = CONFIG.noticiasPorPagina;
    render();
    irArriba();
    avisar('¡Listo! Armamos tu portada ✨');
  };

  $('#btn-rehacer').addEventListener('click', () => {
    dialogoGustos.close();
    Encuesta.abrir(alTerminarEncuesta);
  });

  $('#btn-reiniciar').addEventListener('click', () => {
    if (!window.confirm('¿Borrar tus gustos y tu historial y empezar de cero?')) return;
    Perfil.reiniciar();
    dialogoGustos.close();
    render();
    Encuesta.abrir(alTerminarEncuesta);
  });

  /* ------------------------------ Arranque ------------------------------ */
  // Mostrar al instante las últimas noticias guardadas, mientras llegan las nuevas.
  try {
    const cache = JSON.parse(leerLocal(CLAVE_CACHE));
    if (cache && Array.isArray(cache.noticias)) datos = cache;
  } catch { /* sin cache */ }

  render();
  actualizar();
  if (!Perfil.encuestaHecha()) Encuesta.abrir(alTerminarEncuesta);

  // Buscar noticias nuevas cada pocos minutos, y al volver a la app.
  setInterval(() => { if (!document.hidden) actualizar(); }, CONFIG.minutosEntreActualizaciones * 60000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - ultimaRevision > 60000) actualizar();
  });
  // Refrescar los "hace X min".
  setInterval(() => {
    pintarEstado();
    document.querySelectorAll('.noticia').forEach((fila) => {
      const n = noticiaDe(fila);
      const span = fila.querySelector('.noticia-hora span');
      if (n && span) span.textContent = Vistas.hace(n.fecha);
    });
  }, 30000);
})();
