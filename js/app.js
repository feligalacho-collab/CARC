'use strict';
/*
 * app.js — El "cerebro" de la app. Guarda qué vista y qué fecha se están mirando,
 * dibuja la pantalla y responde a los botones, clics y teclas.
 */
(() => {
  const $ = (selector) => document.querySelector(selector);
  const contenido = $('#contenido');
  const tituloPeriodo = $('#titulo-periodo');
  const VISTAS = ['dia', 'semana', 'mes'];

  let vista = VISTAS.includes(Almacen.preferencia('vista')) ? Almacen.preferencia('vista') : 'dia';
  let fecha = Fechas.hoy();
  let desplazarLinea = true;    // al entrar a un día, mover la línea de tiempo a la hora útil
  let progresoAnterior = null;  // para animar la barra desde donde estaba
  let recienHecha = null;       // id de la tarea que se acaba de completar (para la animación)
  let celebrar = false;

  /* ------------------------------ Dibujar ------------------------------ */
  function render() {
    const scrollPrevio = contenido.querySelector('.linea-scroll')?.scrollTop ?? null;

    document.querySelectorAll('[data-vista]').forEach((b) => {
      b.setAttribute('aria-selected', String(b.dataset.vista === vista));
    });
    tituloPeriodo.textContent = vista === 'dia' ? Fechas.tituloDia(fecha)
      : vista === 'semana' ? Fechas.tituloSemana(Fechas.inicioSemana(fecha))
        : Fechas.tituloMes(fecha);
    document.title = `${tituloPeriodo.textContent} · CARC`;

    contenido.dataset.vista = vista;
    contenido.innerHTML = Vistas[vista](fecha);

    if (vista === 'dia') despuesDeDibujarDia(scrollPrevio);

    if (recienHecha) {
      contenido.querySelector(`[data-id="${recienHecha}"]`)?.classList.add('recien-hecha');
      recienHecha = null;
    }
  }

  function despuesDeDibujarDia(scrollPrevio) {
    // Barra de progreso animada.
    const barra = contenido.querySelector('.progreso-barra');
    const porcentaje = Number(barra.dataset.porcentaje);
    const k = Fechas.clave(fecha);
    const desde = progresoAnterior?.clave === k ? progresoAnterior.porcentaje : 0;
    barra.style.width = `${desde}%`;
    void barra.offsetWidth; // fuerza al navegador a aplicar el ancho inicial
    requestAnimationFrame(() => { barra.style.width = `${porcentaje}%`; });
    progresoAnterior = { clave: k, porcentaje };

    if (celebrar) {
      contenido.querySelector('.resumen').classList.add('celebrar');
      celebrar = false;
    }

    // Altura y posición de la línea de tiempo.
    const scroll = contenido.querySelector('.linea-scroll');
    ajustarAlto(scroll);
    if (desplazarLinea || scrollPrevio === null) {
      scroll.scrollTop = minutoInicial();
      desplazarLinea = false;
    } else {
      scroll.scrollTop = scrollPrevio;
    }
  }

  /** La línea de tiempo ocupa el resto de la pantalla (con un mínimo). */
  function ajustarAlto(scroll) {
    if (!scroll) return;
    const arriba = scroll.getBoundingClientRect().top + window.scrollY;
    const altoBarra = $('.barra').offsetHeight;
    const disponible = window.innerHeight - arriba - 16;
    scroll.style.height = `${Math.max(disponible >= 360 ? disponible : window.innerHeight - altoBarra - 32, 320)}px`;
  }

  /** A qué hora arranca visible la línea de tiempo. */
  function minutoInicial() {
    const k = Fechas.clave(fecha);
    if (k === Fechas.clave(Fechas.hoy())) return Math.max(0, Fechas.minutosAhora() - 90);
    const primera = Almacen.tareasDelDia(k).find((t) => t.hora);
    const minutos = primera ? Fechas.aMinutos(primera.hora) - 30 : Infinity;
    return Math.max(0, Math.min(7 * 60, minutos));
  }

  /* ----------------------------- Navegación ----------------------------- */
  function cambiarVista(nueva) {
    if (!VISTAS.includes(nueva)) return;
    vista = nueva;
    desplazarLinea = true;
    Almacen.guardarPreferencia('vista', vista);
    render();
    window.scrollTo(0, 0);
  }

  function navegar(direccion) {
    if (vista === 'dia') fecha = Fechas.sumarDias(fecha, direccion);
    else if (vista === 'semana') fecha = Fechas.sumarDias(fecha, 7 * direccion);
    else fecha = Fechas.sumarMeses(fecha, direccion);
    desplazarLinea = true;
    render();
  }

  function irA(nuevaFecha, nuevaVista = vista) {
    fecha = nuevaFecha;
    if (nuevaVista !== vista) cambiarVista(nuevaVista);
    else { desplazarLinea = true; render(); }
  }

  /** ¿La fecha "AAAA-MM-DD" se ve en la pantalla actual? */
  function esVisible(k) {
    if (vista === 'dia') return k === Fechas.clave(fecha);
    if (vista === 'semana') {
      const inicio = Fechas.inicioSemana(fecha);
      return k >= Fechas.clave(inicio) && k <= Fechas.clave(Fechas.sumarDias(inicio, 6));
    }
    return k.slice(0, 7) === Fechas.clave(fecha).slice(0, 7);
  }

  /* ------------------------------- Tareas ------------------------------- */
  function nuevaTarea(base = {}) {
    const k = base.fecha ?? Fechas.clave(fecha);
    let hora = base.hora;
    if (hora === undefined) {
      // Propone la próxima hora en punto si es hoy, o las 9:00 para otro día.
      const esHoy = k === Fechas.clave(Fechas.hoy());
      hora = esHoy ? Fechas.desdeMinutos(Math.min(23, Math.floor(Fechas.minutosAhora() / 60) + 1) * 60) : '09:00';
    }
    Formulario.abrir(null, { fecha: k, hora });
  }

  function editarTarea(id) {
    const t = Almacen.tarea(id);
    if (t) Formulario.abrir(t);
  }

  function alternarTarea(id) {
    const t = Almacen.alternarHecha(id);
    if (!t) return;
    if (t.hecha) {
      recienHecha = id;
      if (navigator.vibrate) navigator.vibrate(10);
      const delDia = Almacen.tareasDelDia(t.fecha);
      celebrar = vista === 'dia' && delDia.every((x) => x.hecha);
    }
    render();
  }

  Formulario.configurar({
    guardar(id, datos) {
      if (id) {
        Almacen.actualizarTarea(id, datos);
        render();
        if (!esVisible(datos.fecha)) avisoVer('Tarea movida al', datos.fecha);
      } else {
        Almacen.agregarTarea(datos);
        render();
        if (esVisible(datos.fecha)) avisar('Tarea creada');
        else avisoVer('Tarea creada para el', datos.fecha);
      }
    },
    borrar(id) {
      const borrada = Almacen.borrarTarea(id);
      render();
      avisar('Tarea borrada', {
        texto: 'Deshacer',
        hacer() { Almacen.restaurarTarea(borrada); render(); },
      });
    },
  });

  function avisoVer(texto, k) {
    const d = Fechas.desdeClave(k);
    avisar(`${texto} ${Fechas.textoCorto(d)}`, { texto: 'Ver', hacer: () => irA(d) });
  }

  // Lo que pasa al soltar una tarea arrastrada.
  Arrastre.iniciar(contenido, (id, destino) => {
    const t = Almacen.tarea(id);
    if (!t) return;
    const antes = { fecha: t.fecha, hora: t.hora };
    const cambios = { fecha: destino.fecha };
    if (destino.hora !== undefined) cambios.hora = destino.hora;
    if (cambios.fecha === antes.fecha && (cambios.hora === undefined || cambios.hora === antes.hora)) return;

    Almacen.actualizarTarea(id, cambios);
    render();
    const d = Fechas.desdeClave(cambios.fecha);
    const cuando = cambios.hora ? ` a las ${cambios.hora}` : (cambios.hora === '' ? ' (sin hora)' : '');
    const texto = cambios.fecha !== antes.fecha ? `Movida al ${Fechas.textoCorto(d)}${cuando}` : `Movida${cuando}`;
    avisar(texto, { texto: 'Deshacer', hacer() { Almacen.actualizarTarea(id, antes); render(); } });
  });

  /* ------------------------------- Avisos ------------------------------- */
  const aviso = $('#aviso');
  let temporizadorAviso = null;

  function avisar(texto, accion = null) {
    clearTimeout(temporizadorAviso);
    aviso.innerHTML = `<span>${Vistas.esc(texto)}</span>`;
    if (accion) {
      const boton = document.createElement('button');
      boton.type = 'button';
      boton.textContent = accion.texto;
      boton.addEventListener('click', () => { ocultarAviso(); accion.hacer(); });
      aviso.appendChild(boton);
    }
    aviso.classList.add('visible');
    temporizadorAviso = setTimeout(ocultarAviso, 5000);
  }

  function ocultarAviso() {
    aviso.classList.remove('visible');
  }

  /* ------------------------------- Eventos ------------------------------- */
  document.querySelectorAll('[data-vista]').forEach((b) => {
    b.addEventListener('click', () => cambiarVista(b.dataset.vista));
  });
  $('#btn-anterior').addEventListener('click', () => navegar(-1));
  $('#btn-siguiente').addEventListener('click', () => navegar(1));
  $('#btn-hoy').addEventListener('click', () => irA(Fechas.hoy()));
  $('#btn-nueva').addEventListener('click', () => nuevaTarea());
  $('#btn-categorias').addEventListener('click', () => EditorCategorias.abrir(render));

  contenido.addEventListener('click', (e) => {
    const check = e.target.closest('[data-accion="alternar"]');
    if (check) { alternarTarea(check.closest('[data-id]').dataset.id); return; }

    const tarea = e.target.closest('[data-id]');
    if (tarea) { editarTarea(tarea.dataset.id); return; }

    const agregar = e.target.closest('[data-nueva-fecha]');
    if (agregar) { nuevaTarea({ fecha: agregar.dataset.nuevaFecha }); return; }

    const dia = e.target.closest('[data-ir-dia]');
    if (dia) { irA(Fechas.desdeClave(dia.dataset.irDia), 'dia'); return; }

    // Clic en un hueco de la línea de tiempo: nueva tarea a esa hora (redondeada a 30 min).
    const linea = e.target.closest('[data-drop-linea]');
    if (linea) {
      const minutos = Math.floor((e.clientY - linea.getBoundingClientRect().top) / 30) * 30;
      nuevaTarea({ fecha: linea.dataset.dropFecha, hora: Fechas.desdeMinutos(Math.min(23 * 60 + 30, Math.max(0, minutos))) });
    }
  });

  // Teclado: Enter abre una tarea o un día del mes; espacio marca la tarea como hecha.
  contenido.addEventListener('keydown', (e) => {
    const el = e.target;
    if (el.matches('.tarea') && e.key === 'Enter') { e.preventDefault(); editarTarea(el.dataset.id); }
    else if (el.matches('.tarea') && e.key === ' ') { e.preventDefault(); alternarTarea(el.dataset.id); }
    else if (el.matches('.celda') && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      irA(Fechas.desdeClave(el.dataset.irDia), 'dia');
    }
  });

  // Atajos: ← → para moverse, T = hoy, D/S/M = vistas, N = nueva tarea.
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('dialog[open]') || e.target.closest('input, textarea, select')) return;
    const atajos = {
      ArrowLeft: () => navegar(-1), ArrowRight: () => navegar(1),
      t: () => irA(Fechas.hoy()), d: () => cambiarVista('dia'),
      s: () => cambiarVista('semana'), m: () => cambiarVista('mes'), n: () => nuevaTarea(),
    };
    const accion = atajos[e.key] || atajos[e.key.toLowerCase()];
    if (accion) { e.preventDefault(); accion(); }
  });

  window.addEventListener('resize', () => {
    if (vista === 'dia') ajustarAlto(contenido.querySelector('.linea-scroll'));
  });

  // Si la app está abierta en dos pestañas, mantenerlas sincronizadas.
  window.addEventListener('storage', () => { Almacen.recargar(); render(); });

  // Mover la línea roja de "ahora" cada minuto.
  setInterval(() => {
    const ahora = contenido.querySelector('.ahora');
    if (ahora) ahora.style.top = `${Fechas.minutosAhora()}px`;
  }, 60 * 1000);

  render();
})();
