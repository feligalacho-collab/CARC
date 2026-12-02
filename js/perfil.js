'use strict';
/*
 * perfil.js — Lo que la app sabe de tus gustos. Se guarda en el navegador (localStorage).
 *
 * "pesos" dice cuánto te interesa cada género:
 *   0 = nada, 1 = un poco, 2 = bastante, 3 = mucho (puede subir hasta 5 con el uso).
 * La encuesta pone los pesos iniciales y después la app los va ajustando sola:
 *   - abrir una noticia ........ +0,15 a ese género
 *   - "👍 Más de esto" ......... +0,5
 *   - "👎 No me interesa" ...... −0,35 (y esa noticia se oculta)
 */
const Perfil = (() => {
  const CLAVE = 'carc.perfil.v1';
  const PESO_MAXIMO = 5;
  const MAX_GUARDADAS = 800;

  const vacio = () => ({ encuestaHecha: false, pesos: {}, leidas: [], ocultas: [] });

  let datos = cargar();
  let leidas = new Set(datos.leidas);
  let ocultas = new Set(datos.ocultas);

  function cargar() {
    try {
      const d = JSON.parse(localStorage.getItem(CLAVE));
      if (d && typeof d === 'object') return { ...vacio(), ...d };
    } catch { /* datos rotos: empezamos de cero */ }
    return vacio();
  }

  function guardar() {
    datos.leidas = [...leidas].slice(-MAX_GUARDADAS);
    datos.ocultas = [...ocultas].slice(-MAX_GUARDADAS);
    try {
      localStorage.setItem(CLAVE, JSON.stringify(datos));
    } catch { /* sin espacio o modo privado */ }
  }

  function sumar(genero, cantidad) {
    const nuevo = (datos.pesos[genero] || 0) + cantidad;
    datos.pesos[genero] = Math.round(Math.min(PESO_MAXIMO, Math.max(0, nuevo)) * 100) / 100;
  }

  return {
    PESO_MAXIMO,
    encuestaHecha: () => datos.encuestaHecha,
    pesos: () => ({ ...datos.pesos }),
    peso: (genero) => datos.pesos[genero] || 0,
    leida: (id) => leidas.has(id),
    oculta: (id) => ocultas.has(id),

    guardarEncuesta(pesos) {
      datos.pesos = { ...pesos };
      datos.encuestaHecha = true;
      guardar();
    },
    registrarLectura(noticia) {
      if (!leidas.has(noticia.id)) {
        leidas.add(noticia.id);
        sumar(noticia.genero, 0.15);
        guardar();
      }
    },
    masDeEsto(noticia) {
      sumar(noticia.genero, 0.5);
      guardar();
    },
    noMeInteresa(noticia) {
      ocultas.add(noticia.id);
      sumar(noticia.genero, -0.35);
      guardar();
    },
    deshacerOcultar(noticia) {
      ocultas.delete(noticia.id);
      sumar(noticia.genero, 0.35);
      guardar();
    },
    reiniciar() {
      datos = vacio();
      leidas = new Set();
      ocultas = new Set();
      guardar();
    },
  };
})();
