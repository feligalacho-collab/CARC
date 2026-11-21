'use strict';
/*
 * formulario.js — Las ventanas (diálogos) de la app:
 *   - Formulario: crear, editar y borrar una tarea.
 *   - EditorCategorias: agregar, renombrar, cambiar color y borrar categorías.
 */

/** Cierra un diálogo al tocar afuera o un botón con data-cerrar. */
function prepararDialogo(dialogo) {
  dialogo.addEventListener('click', (e) => {
    if (e.target === dialogo || e.target.closest('[data-cerrar]')) dialogo.close();
  });
}

const Formulario = (() => {
  const dialogo = document.getElementById('dialogo-tarea');
  const form = document.getElementById('form-tarea');
  const campos = form.elements;
  const titulo = document.getElementById('titulo-dialogo');
  const btnBorrar = document.getElementById('btn-borrar');
  const contCategorias = document.getElementById('opciones-categoria');

  let idEditando = null;
  let acciones = { guardar() {}, borrar() {} };

  prepararDialogo(dialogo);

  function configurar(nuevasAcciones) {
    acciones = nuevasAcciones;
  }

  function pintarCategorias(seleccion) {
    const opciones = [{ id: '', nombre: 'Ninguna', color: '#6b7488' }, ...Almacen.categorias()];
    contCategorias.innerHTML = opciones.map((c) => `
      <label class="opcion-cat" style="--cat:${c.color}">
        <input type="radio" name="categoria" value="${c.id}" ${c.id === (seleccion || '') ? 'checked' : ''}>
        <span>${Vistas.esc(c.nombre)}</span>
      </label>`).join('');
  }

  /** Si la duración no está en la lista (p. ej. 25 min), la agrega. */
  function elegirDuracion(minutos) {
    const select = campos.duracion;
    if (![...select.options].some((o) => Number(o.value) === minutos)) {
      select.add(new Option(Fechas.textoDuracion(minutos), String(minutos)));
    }
    select.value = String(minutos);
  }

  /**
   * Abre el formulario.
   * tarea: la tarea a editar, o null para una nueva.
   * base: valores iniciales para una tarea nueva ({ fecha, hora }).
   */
  function abrir(tarea, base = {}) {
    idEditando = tarea ? tarea.id : null;
    titulo.textContent = tarea ? 'Editar tarea' : 'Nueva tarea';
    campos.titulo.value = tarea?.titulo ?? '';
    campos.fecha.value = tarea?.fecha ?? base.fecha ?? Fechas.clave(Fechas.hoy());
    campos.hora.value = tarea ? tarea.hora : (base.hora ?? '');
    elegirDuracion(tarea?.duracion ?? 30);
    campos.prioridad.value = tarea?.prioridad ?? 'media';
    pintarCategorias(tarea ? tarea.categoriaId : Almacen.categorias()[0]?.id);
    campos.notas.value = tarea?.notas ?? '';
    btnBorrar.hidden = !tarea;
    form.classList.remove('con-error');

    dialogo.showModal();
    // En computadora ponemos el cursor en el título; en el celular no, para no abrir el teclado de golpe.
    if (!tarea && window.matchMedia('(pointer: fine)').matches) campos.titulo.focus();
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const texto = campos.titulo.value.trim();
    if (!texto) {
      form.classList.add('con-error');
      campos.titulo.focus();
      return;
    }
    const datos = {
      titulo: texto,
      fecha: campos.fecha.value || Fechas.clave(Fechas.hoy()),
      hora: campos.hora.value || '',
      duracion: parseInt(campos.duracion.value, 10) || 30,
      prioridad: campos.prioridad.value || 'media',
      categoriaId: campos.categoria?.value || null,
      notas: campos.notas.value.trim(),
    };
    dialogo.close();
    acciones.guardar(idEditando, datos);
  });

  campos.titulo.addEventListener('input', () => form.classList.remove('con-error'));
  document.getElementById('btn-sin-hora').addEventListener('click', () => { campos.hora.value = ''; });

  btnBorrar.addEventListener('click', () => {
    dialogo.close();
    if (idEditando) acciones.borrar(idEditando);
  });

  return { abrir, configurar, estaAbierto: () => dialogo.open };
})();

const EditorCategorias = (() => {
  const dialogo = document.getElementById('dialogo-categorias');
  const lista = document.getElementById('lista-categorias');
  const PALETA = ['#7c8cff', '#3ddc97', '#ff8fb1', '#ffb84d', '#4cc9f0', '#c77dff', '#ff6b6b', '#a3e635'];

  let copia = [];
  let alGuardar = () => {};

  prepararDialogo(dialogo);

  function pintar() {
    lista.innerHTML = copia.map((c, i) => `
      <li class="fila-cat">
        <input type="color" value="${c.color}" data-i="${i}" data-campo="color" aria-label="Color de ${Vistas.esc(c.nombre)}">
        <input type="text" value="${Vistas.esc(c.nombre)}" data-i="${i}" data-campo="nombre" maxlength="24" aria-label="Nombre de la categoría">
        <button type="button" class="btn-icono peligro" data-borrar="${i}" aria-label="Borrar ${Vistas.esc(c.nombre)}">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </li>`).join('') || '<li class="vacio">No hay categorías.</li>';
  }

  function abrir(callback) {
    alGuardar = callback;
    copia = Almacen.categorias().map((c) => ({ ...c }));
    pintar();
    dialogo.showModal();
  }

  lista.addEventListener('input', (e) => {
    const { i, campo } = e.target.dataset;
    if (i !== undefined) copia[i][campo] = e.target.value;
  });

  lista.addEventListener('click', (e) => {
    const boton = e.target.closest('[data-borrar]');
    if (!boton) return;
    copia.splice(Number(boton.dataset.borrar), 1);
    pintar();
  });

  document.getElementById('btn-agregar-categoria').addEventListener('click', () => {
    copia.push({ id: null, nombre: 'Nueva categoría', color: PALETA[copia.length % PALETA.length] });
    pintar();
    const campos = lista.querySelectorAll('input[type="text"]');
    const ultimo = campos[campos.length - 1];
    ultimo.focus();
    ultimo.select();
  });

  document.getElementById('btn-guardar-categorias').addEventListener('click', () => {
    Almacen.guardarCategorias(copia.filter((c) => c.nombre.trim()));
    dialogo.close();
    alGuardar();
  });

  return { abrir };
})();
