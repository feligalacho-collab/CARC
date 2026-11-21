'use strict';
/*
 * almacen.js — Los datos de la app (tareas, categorías y preferencias)
 * y cómo se guardan en el navegador con localStorage.
 *
 * Una tarea tiene esta forma:
 * {
 *   id: "lq3k9x2ab", titulo: "Estudiar matemática",
 *   fecha: "2026-11-21", hora: "18:00" (o "" si no tiene hora),
 *   duracion: 60 (minutos), prioridad: "alta" | "media" | "baja",
 *   categoriaId: "colegio" (o null), notas: "", hecha: false, creada: 1732200000000
 * }
 */
const Almacen = (() => {
  const CLAVES = {
    tareas: 'carc.tareas.v1',
    categorias: 'carc.categorias.v1',
    preferencias: 'carc.preferencias.v1',
  };

  const CATEGORIAS_INICIALES = [
    { id: 'colegio', nombre: 'Colegio', color: '#7c8cff' },
    { id: 'deporte', nombre: 'Deporte', color: '#3ddc97' },
    { id: 'personal', nombre: 'Personal', color: '#ff8fb1' },
    { id: 'hogar', nombre: 'Hogar', color: '#ffb84d' },
    { id: 'amigos', nombre: 'Amigos', color: '#4cc9f0' },
  ];

  const PRIORIDADES = ['alta', 'media', 'baja'];
  const PESO_PRIORIDAD = { alta: 0, media: 1, baja: 2 };

  let tareas = [];
  let categorias = [];
  let preferencias = {};

  function leer(clave, porDefecto) {
    try {
      const texto = localStorage.getItem(clave);
      return texto ? JSON.parse(texto) : porDefecto;
    } catch {
      return porDefecto;
    }
  }

  function escribir(clave, valor) {
    try {
      localStorage.setItem(clave, JSON.stringify(valor));
    } catch (error) {
      console.warn('No se pudo guardar en el navegador:', error);
    }
  }

  const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const colorValido = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#7c8cff');

  /** Se asegura de que una tarea tenga todos los campos y valores válidos. */
  function normalizar(t) {
    return {
      id: String(t.id || nuevoId()),
      titulo: String(t.titulo || '').trim().slice(0, 120) || 'Sin título',
      fecha: /^\d{4}-\d{2}-\d{2}$/.test(t.fecha) ? t.fecha : Fechas.clave(Fechas.hoy()),
      hora: /^\d{2}:\d{2}$/.test(t.hora) ? t.hora : '',
      duracion: Math.min(24 * 60, Math.max(5, parseInt(t.duracion, 10) || 30)),
      prioridad: PRIORIDADES.includes(t.prioridad) ? t.prioridad : 'media',
      categoriaId: t.categoriaId || null,
      notas: String(t.notas || '').slice(0, 500),
      hecha: Boolean(t.hecha),
      creada: Number(t.creada) || Date.now(),
    };
  }

  function cargar() {
    const t = leer(CLAVES.tareas, []);
    tareas = Array.isArray(t) ? t.filter(Boolean).map(normalizar) : [];

    const c = leer(CLAVES.categorias, null);
    categorias = Array.isArray(c)
      ? c.filter((x) => x && x.id).map((x) => ({
          id: String(x.id), nombre: String(x.nombre || 'Categoría'), color: colorValido(x.color),
        }))
      : CATEGORIAS_INICIALES.map((x) => ({ ...x }));

    const p = leer(CLAVES.preferencias, {});
    preferencias = p && typeof p === 'object' ? p : {};
  }

  const guardarTareas = () => escribir(CLAVES.tareas, tareas);

  /** Orden dentro de un día: primero las sin hora, después por hora y por prioridad. */
  function ordenar(a, b) {
    const ma = Fechas.aMinutos(a.hora);
    const mb = Fechas.aMinutos(b.hora);
    if (ma === null && mb !== null) return -1;
    if (mb === null && ma !== null) return 1;
    if (ma !== mb) return ma - mb;
    return PESO_PRIORIDAD[a.prioridad] - PESO_PRIORIDAD[b.prioridad] || a.creada - b.creada;
  }

  const indice = (id) => tareas.findIndex((t) => t.id === id);

  function tarea(id) {
    return tareas.find((t) => t.id === id) || null;
  }

  function tareasDelDia(fecha) {
    return tareas.filter((t) => t.fecha === fecha).sort(ordenar);
  }

  function agregarTarea(datos) {
    const t = normalizar({ ...datos, id: null, hecha: false, creada: Date.now() });
    tareas.push(t);
    guardarTareas();
    return t;
  }

  function actualizarTarea(id, cambios) {
    const i = indice(id);
    if (i < 0) return null;
    tareas[i] = normalizar({ ...tareas[i], ...cambios, id });
    guardarTareas();
    return tareas[i];
  }

  function alternarHecha(id) {
    const t = tarea(id);
    return t ? actualizarTarea(id, { hecha: !t.hecha }) : null;
  }

  function borrarTarea(id) {
    const i = indice(id);
    if (i < 0) return null;
    const [borrada] = tareas.splice(i, 1);
    guardarTareas();
    return borrada;
  }

  function restaurarTarea(t) {
    tareas.push(normalizar(t));
    guardarTareas();
  }

  function guardarCategorias(lista) {
    categorias = lista.map((c) => ({
      id: c.id || nuevoId(),
      nombre: String(c.nombre || '').trim().slice(0, 24) || 'Categoría',
      color: colorValido(c.color),
    }));
    escribir(CLAVES.categorias, categorias);

    // Las tareas de una categoría borrada quedan "sin categoría".
    const ids = new Set(categorias.map((c) => c.id));
    let cambio = false;
    tareas.forEach((t) => {
      if (t.categoriaId && !ids.has(t.categoriaId)) {
        t.categoriaId = null;
        cambio = true;
      }
    });
    if (cambio) guardarTareas();
  }

  cargar();

  return {
    recargar: cargar,
    tarea,
    tareasDelDia,
    agregarTarea,
    actualizarTarea,
    alternarHecha,
    borrarTarea,
    restaurarTarea,
    categorias: () => categorias,
    categoria: (id) => categorias.find((c) => c.id === id) || null,
    guardarCategorias,
    preferencia: (k) => preferencias[k],
    guardarPreferencia(k, v) {
      preferencias[k] = v;
      escribir(CLAVES.preferencias, preferencias);
    },
  };
})();
