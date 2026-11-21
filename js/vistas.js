'use strict';
/*
 * vistas.js — Arma el HTML de las tres vistas del calendario (día, semana y mes)
 * y de las tarjetas de tareas. Solo genera HTML: no maneja clics ni guarda nada.
 */
const Vistas = (() => {
  const MIN_HORA_VISIBLE = 30; // una tarea en la línea de tiempo mide al menos 30 min de alto
  const COLOR_SIN_CATEGORIA = '#6b7488';
  const NOMBRE_PRIORIDAD = { alta: 'Alta', media: 'Media', baja: 'Baja' };
  const ICONO_CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  /** Escapa texto para meterlo en HTML sin riesgos. */
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  const colorDe = (t) => Almacen.categoria(t.categoriaId)?.color || COLOR_SIN_CATEGORIA;

  /**
   * Tarjeta de una tarea.
   * opciones.compacta: versión chica (vista semana).
   * opciones.clase / opciones.estilo: extras para la línea de tiempo.
   */
  function tarjeta(t, { compacta = false, clase = '', estilo = '' } = {}) {
    const cat = Almacen.categoria(t.categoriaId);
    const duracion = Fechas.textoDuracion(t.duracion);
    const cuando = t.hora ? `${t.hora} · ${duracion}` : duracion;

    const meta = compacta
      ? `${t.hora ? `<span class="hora-tarea">${t.hora}</span>` : ''}
         <span class="punto-prio prio-${t.prioridad}" title="Prioridad ${NOMBRE_PRIORIDAD[t.prioridad].toLowerCase()}"></span>`
      : `<span class="hora-tarea">${cuando}</span>
         <span class="prio prio-${t.prioridad}">${NOMBRE_PRIORIDAD[t.prioridad]}</span>
         ${cat ? `<span class="cat-nombre">${esc(cat.nombre)}</span>` : ''}`;

    return `
      <article class="tarea prioridad-${t.prioridad}${t.hecha ? ' hecha' : ''}${compacta ? ' compacta' : ''} ${clase}"
        data-id="${t.id}" data-arrastrable data-duracion="${t.duracion}" tabindex="0"
        style="--cat:${colorDe(t)};${estilo}" title="${esc(t.titulo)}">
        <button class="check" type="button" data-accion="alternar" aria-pressed="${t.hecha}"
          aria-label="${t.hecha ? 'Marcar como pendiente' : 'Marcar como hecha'}: ${esc(t.titulo)}">${ICONO_CHECK}</button>
        <div class="tarea-cuerpo">
          <div class="tarea-titulo"><span>${esc(t.titulo)}</span></div>
          <div class="tarea-meta">${meta}</div>
        </div>
      </article>`;
  }

  /**
   * Para tareas que se superponen en el tiempo: las reparte en "carriles"
   * (columnas) para que no se tapen entre sí.
   */
  function calcularCarriles(lista) {
    const resultado = new Map();
    let grupo = [];
    let carriles = [];
    let finGrupo = -1;

    const cerrarGrupo = () => {
      grupo.forEach((info) => { info.total = carriles.length; });
      grupo = [];
      carriles = [];
    };

    for (const t of lista) {
      const inicio = Fechas.aMinutos(t.hora);
      const fin = inicio + Math.max(t.duracion, MIN_HORA_VISIBLE);
      if (grupo.length && inicio >= finGrupo) cerrarGrupo();

      let carril = carriles.findIndex((finCarril) => finCarril <= inicio);
      if (carril === -1) {
        carril = carriles.length;
        carriles.push(fin);
      } else {
        carriles[carril] = fin;
      }
      const info = { inicio, fin, carril, total: 1 };
      grupo.push(info);
      resultado.set(t.id, info);
      finGrupo = Math.max(finGrupo, fin);
    }
    cerrarGrupo();
    return resultado;
  }

  /* ---------------------------------- DÍA ---------------------------------- */
  function dia(fecha) {
    const k = Fechas.clave(fecha);
    const esHoy = k === Fechas.clave(Fechas.hoy());
    const tareas = Almacen.tareasDelDia(k);
    const total = tareas.length;
    const hechas = tareas.filter((t) => t.hecha).length;
    const quedan = total - hechas;
    const porcentaje = total ? Math.round((hechas / total) * 100) : 0;

    let mensaje;
    if (!total) mensaje = 'No hay tareas para este día. Tocá <strong>+</strong> para agregar una.';
    else if (!quedan) mensaje = '¡Terminaste todo! 🎉';
    else mensaje = `Te ${quedan === 1 ? 'queda' : 'quedan'} <strong>${quedan}</strong> ${quedan === 1 ? 'tarea' : 'tareas'}`;

    const sinHora = tareas.filter((t) => !t.hora);
    const conHora = tareas.filter((t) => t.hora);
    const carriles = calcularCarriles(conHora);

    let horas = '';
    for (let h = 0; h < 24; h++) {
      horas += `<div class="hora" style="top:${h * 60}px"><span>${String(h).padStart(2, '0')}:00</span></div>`;
    }

    const bloques = conHora.map((t) => {
      const { inicio, carril, total: columnas } = carriles.get(t.id);
      const alto = Math.max(t.duracion, MIN_HORA_VISIBLE) - 2;
      const ancho = `(100% - var(--col-horas) - 8px) / ${columnas}`;
      const estilo = `top:${inicio + 1}px;height:${alto}px;`
        + `left:calc(var(--col-horas) + ${ancho} * ${carril});width:calc(${ancho} - 4px);`;
      return tarjeta(t, { clase: `en-linea${alto < 46 ? ' corta' : ''}`, estilo });
    }).join('');

    const lineaAhora = esHoy ? `<div class="ahora" style="top:${Fechas.minutosAhora()}px"></div>` : '';

    return `
      <section class="vista vista-dia">
        <div class="resumen${total && !quedan ? ' completo' : ''}">
          <div class="resumen-fila">
            <p class="resumen-texto">${mensaje}</p>
            ${total ? `<span class="resumen-numero">${hechas}/${total} hechas</span>` : ''}
          </div>
          <div class="progreso" role="progressbar" aria-label="Progreso del día"
            aria-valuemin="0" aria-valuemax="100" aria-valuenow="${porcentaje}">
            <div class="progreso-barra" data-porcentaje="${porcentaje}"></div>
          </div>
        </div>

        <div class="sin-hora" data-drop-fecha="${k}" data-drop-sin-hora>
          <h3 class="subtitulo">Sin horario</h3>
          <div class="lista">
            ${sinHora.map((t) => tarjeta(t)).join('') || '<p class="vacio">Arrastrá una tarea acá para quitarle la hora.</p>'}
          </div>
        </div>

        <div class="linea-scroll">
          <div class="linea-tiempo" data-drop-fecha="${k}" data-drop-linea>
            ${horas}${bloques}${lineaAhora}
          </div>
        </div>
      </section>`;
  }

  /* -------------------------------- SEMANA -------------------------------- */
  function semana(fecha) {
    const inicio = Fechas.inicioSemana(fecha);
    const hoyK = Fechas.clave(Fechas.hoy());
    let columnas = '';

    for (let i = 0; i < 7; i++) {
      const d = Fechas.sumarDias(inicio, i);
      const k = Fechas.clave(d);
      const tareas = Almacen.tareasDelDia(k);
      const hechas = tareas.filter((t) => t.hecha).length;

      columnas += `
        <div class="col-dia${k === hoyK ? ' es-hoy' : ''}" data-drop-fecha="${k}">
          <button class="col-cabecera" type="button" data-ir-dia="${k}" aria-label="Ver ${Fechas.tituloDia(d)}">
            <span class="col-nombre">${Fechas.DIAS_SEMANA[i]}</span>
            <span class="col-numero">${d.getDate()}</span>
            ${tareas.length ? `<span class="col-cuenta">${hechas}/${tareas.length}</span>` : ''}
          </button>
          <div class="lista">${tareas.map((t) => tarjeta(t, { compacta: true })).join('')}</div>
          <button class="agregar" type="button" data-nueva-fecha="${k}">+ Agregar</button>
        </div>`;
    }
    return `<section class="vista vista-semana">${columnas}</section>`;
  }

  /* ---------------------------------- MES ---------------------------------- */
  const MAX_CHIPS = 3;

  function chip(t) {
    return `
      <div class="chip${t.hecha ? ' hecha' : ''}" data-id="${t.id}" data-arrastrable data-duracion="${t.duracion}"
        style="--cat:${colorDe(t)}" title="${esc(t.titulo)}">
        <span class="chip-texto">${t.hora ? `<b>${t.hora}</b> ` : ''}${esc(t.titulo)}</span>
      </div>`;
  }

  function mes(fecha) {
    const primero = new Date(fecha.getFullYear(), fecha.getMonth(), 1);
    const ultimo = new Date(fecha.getFullYear(), fecha.getMonth() + 1, 0);
    const inicio = Fechas.inicioSemana(primero);
    const fin = Fechas.sumarDias(Fechas.inicioSemana(ultimo), 6);
    const hoyK = Fechas.clave(Fechas.hoy());

    let celdas = '';
    for (let d = inicio; d <= fin; d = Fechas.sumarDias(d, 1)) {
      const k = Fechas.clave(d);
      const tareas = Almacen.tareasDelDia(k);
      const visibles = tareas.slice(0, MAX_CHIPS);
      const extra = tareas.length - visibles.length;
      const clases = ['celda'];
      if (d.getMonth() !== fecha.getMonth()) clases.push('fuera');
      if (k === hoyK) clases.push('es-hoy');
      if (tareas.length && tareas.every((t) => t.hecha)) clases.push('completa');

      celdas += `
        <div class="${clases.join(' ')}" data-drop-fecha="${k}" data-ir-dia="${k}" role="button" tabindex="0"
          aria-label="${Fechas.tituloDia(d)}: ${tareas.length} tareas">
          <span class="celda-numero">${d.getDate()}</span>
          <div class="chips">
            ${visibles.map(chip).join('')}
            ${extra > 0 ? `<span class="mas">+${extra}</span>` : ''}
          </div>
        </div>`;
    }

    return `
      <section class="vista vista-mes">
        <div class="mes-cabecera">${Fechas.DIAS_SEMANA.map((n) => `<span>${n}</span>`).join('')}</div>
        <div class="mes-grilla">${celdas}</div>
      </section>`;
  }

  return { dia, semana, mes, esc };
})();
