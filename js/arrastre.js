'use strict';
/*
 * arrastre.js — Arrastrar y soltar tareas, con mouse o con el dedo.
 *
 * - Con mouse: hacé clic sobre una tarea y movela.
 * - En celular / iPad: mantené apretada la tarea medio segundo y después arrastrala
 *   (así no se confunde con hacer scroll).
 *
 * Cualquier elemento con el atributo data-drop-fecha es un lugar donde soltar.
 *   - data-drop-linea: la línea de tiempo del día (cambia también la hora).
 *   - data-drop-sin-hora: la zona "Sin horario" (le quita la hora).
 *   - otros (días de la semana o del mes): cambia solo la fecha.
 */
const Arrastre = (() => {
  const RETARDO_TACTIL = 350; // ms que hay que mantener apretado en pantallas táctiles
  const UMBRAL_MOUSE = 6;     // px que hay que mover el mouse para empezar a arrastrar
  const TOLERANCIA_TACTIL = 10;
  const PASO_MINUTOS = 15;    // al soltar en la línea de tiempo, la hora se redondea a 15 min
  const MARGEN_SCROLL = 50;
  const VELOCIDAD_SCROLL = 12;

  let estado = null;
  let suprimirClick = false;
  let alSoltar = () => {};

  function iniciar(contenedor, callback) {
    alSoltar = callback;
    contenedor.addEventListener('pointerdown', alPresionar);
    window.addEventListener('pointermove', alMover, { passive: false });
    window.addEventListener('pointerup', alLevantar);
    window.addEventListener('pointercancel', () => terminar());
    // Mientras se arrastra con el dedo, evita que la página haga scroll.
    window.addEventListener('touchmove', (e) => { if (estado?.activo) e.preventDefault(); }, { passive: false });
    window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && estado) terminar(); });
    // Después de soltar no queremos que el clic abra el formulario.
    contenedor.addEventListener('click', (e) => {
      if (suprimirClick) { e.preventDefault(); e.stopPropagation(); }
    }, true);
    contenedor.addEventListener('contextmenu', (e) => { if (estado) e.preventDefault(); });
  }

  function alPresionar(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = e.target.closest('[data-arrastrable]');
    if (!el || e.target.closest('.check')) return;

    const r = el.getBoundingClientRect();
    estado = {
      el,
      id: el.dataset.id,
      duracion: Number(el.dataset.duracion) || 30,
      pointerId: e.pointerId,
      tactil: e.pointerType !== 'mouse',
      x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY,
      offX: e.clientX - r.left, offY: e.clientY - r.top,
      ancho: r.width, alto: r.height,
      activo: false, temporizador: null,
      fantasma: null, zona: null, guia: null, destino: null,
    };
    if (estado.tactil) {
      el.classList.add('presionando');
      estado.temporizador = setTimeout(activar, RETARDO_TACTIL);
    }
  }

  function alMover(e) {
    if (!estado || e.pointerId !== estado.pointerId) return;
    estado.x = e.clientX;
    estado.y = e.clientY;
    const distancia = Math.hypot(estado.x - estado.x0, estado.y - estado.y0);

    if (!estado.activo) {
      if (!estado.tactil && distancia > UMBRAL_MOUSE) activar();
      else if (estado.tactil && distancia > TOLERANCIA_TACTIL) terminar(); // estaba haciendo scroll
      if (!estado?.activo) return;
    }
    e.preventDefault();
    posicionarFantasma();
    actualizarDestino();
  }

  function alLevantar(e) {
    if (!estado || e.pointerId !== estado.pointerId) return;
    if (estado.activo) {
      const { id, destino } = estado;
      suprimirClick = true;
      setTimeout(() => { suprimirClick = false; }, 250);
      terminar();
      if (destino) alSoltar(id, destino);
    } else {
      terminar();
    }
  }

  function activar() {
    if (!estado) return;
    clearTimeout(estado.temporizador);
    estado.activo = true;
    estado.el.classList.remove('presionando');

    const fantasma = estado.el.cloneNode(true);
    fantasma.classList.add('fantasma');
    fantasma.removeAttribute('data-arrastrable');
    fantasma.style.width = `${estado.ancho}px`;
    fantasma.style.height = `${estado.alto}px`;
    document.body.appendChild(fantasma);
    estado.fantasma = fantasma;

    estado.el.classList.add('arrastrando');
    document.body.classList.add('modo-arrastre');
    if (navigator.vibrate) navigator.vibrate(12);

    posicionarFantasma();
    actualizarDestino();
    requestAnimationFrame(bucle);
  }

  function posicionarFantasma() {
    const { fantasma, x, y, offX, offY } = estado;
    fantasma.style.transform = `translate(${x - offX}px, ${y - offY}px) rotate(1.5deg) scale(1.03)`;
  }

  function actualizarDestino() {
    const debajo = document.elementFromPoint(estado.x, estado.y);
    const zona = debajo ? debajo.closest('[data-drop-fecha]') : null;

    if (zona !== estado.zona) {
      estado.zona?.classList.remove('drop-activo');
      quitarGuia();
      zona?.classList.add('drop-activo');
      estado.zona = zona;
    }
    if (!zona) { estado.destino = null; return; }

    const destino = { fecha: zona.dataset.dropFecha };
    if ('dropLinea' in zona.dataset) {
      // 1 px = 1 minuto en la línea de tiempo.
      const r = zona.getBoundingClientRect();
      let minutos = Math.round((estado.y - estado.offY - r.top) / PASO_MINUTOS) * PASO_MINUTOS;
      minutos = Math.min(24 * 60 - PASO_MINUTOS, Math.max(0, minutos));
      destino.hora = Fechas.desdeMinutos(minutos);
      mostrarGuia(zona, minutos);
    } else if ('dropSinHora' in zona.dataset) {
      destino.hora = '';
    }
    estado.destino = destino;
  }

  /** Rectángulo punteado que muestra dónde va a quedar la tarea en la línea de tiempo. */
  function mostrarGuia(zona, minutos) {
    if (!estado.guia) {
      estado.guia = document.createElement('div');
      estado.guia.className = 'guia-drop';
      zona.appendChild(estado.guia);
    }
    const fin = Math.min(24 * 60, minutos + estado.duracion);
    estado.guia.style.top = `${minutos}px`;
    estado.guia.style.height = `${Math.max(estado.duracion, 30)}px`;
    estado.guia.textContent = `${Fechas.desdeMinutos(minutos)} – ${fin === 1440 ? '24:00' : Fechas.desdeMinutos(fin)}`;
  }

  function quitarGuia() {
    estado?.guia?.remove();
    if (estado) estado.guia = null;
  }

  /** Mientras se arrastra: hace scroll solo si la tarea está cerca de un borde. */
  function bucle() {
    if (!estado?.activo) return;
    let desplazo = false;

    const scroll = estado.zona?.closest('.linea-scroll');
    if (scroll) {
      const r = scroll.getBoundingClientRect();
      if (estado.y < r.top + MARGEN_SCROLL && scroll.scrollTop > 0) {
        scroll.scrollTop -= VELOCIDAD_SCROLL; desplazo = true;
      } else if (estado.y > r.bottom - MARGEN_SCROLL
        && scroll.scrollTop + scroll.clientHeight < scroll.scrollHeight) {
        scroll.scrollTop += VELOCIDAD_SCROLL; desplazo = true;
      }
    }
    if (!desplazo) {
      const borde = document.querySelector('.barra').getBoundingClientRect().bottom;
      if (estado.y < borde + MARGEN_SCROLL) { window.scrollBy(0, -VELOCIDAD_SCROLL); desplazo = true; }
      else if (estado.y > window.innerHeight - MARGEN_SCROLL) { window.scrollBy(0, VELOCIDAD_SCROLL); desplazo = true; }
    }
    if (desplazo) actualizarDestino();
    requestAnimationFrame(bucle);
  }

  function terminar() {
    if (!estado) return;
    clearTimeout(estado.temporizador);
    estado.el.classList.remove('presionando', 'arrastrando');
    estado.fantasma?.remove();
    estado.zona?.classList.remove('drop-activo');
    quitarGuia();
    document.body.classList.remove('modo-arrastre');
    estado = null;
  }

  return { iniciar };
})();
