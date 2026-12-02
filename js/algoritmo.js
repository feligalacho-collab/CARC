'use strict';
/*
 * algoritmo.js — Decide en qué orden mostrar las noticias.
 *
 * "Para vos": cada noticia recibe un puntaje
 *     puntaje = cuánto te gusta el género × qué tan nueva es
 *   - Una noticia "pierde la mitad" de su puntaje cada 6 horas.
 *   - Las que ya leíste bajan mucho.
 *   - Para que no sea todo del mismo tema, si las últimas noticias elegidas
 *     son del mismo género, la siguiente de ese género baja un poco.
 *
 * "Último momento": todas, de la más nueva a la más vieja.
 */
const Algoritmo = (() => {
  const VIDA_MEDIA_HORAS = 6;
  const PENALIDAD_REPETIR = 0.6;
  const MIRAR_ULTIMAS = 3;

  function puntaje(noticia, ahora) {
    const peso = Perfil.peso(noticia.genero);
    if (peso <= 0) return 0;
    const horas = Math.max(0, (ahora - Date.parse(noticia.fecha)) / 36e5);
    let p = peso * 0.5 ** (horas / VIDA_MEDIA_HORAS);
    if (noticia.imagen) p *= 1.05;
    if (Perfil.leida(noticia.id)) p *= 0.3;
    return p;
  }

  function paraVos(noticias) {
    const ahora = Date.now();
    // Una "fila" por género, cada una ordenada de mayor a menor puntaje.
    const filas = new Map();
    noticias.forEach((n) => {
      if (Perfil.oculta(n.id)) return;
      const p = puntaje(n, ahora);
      if (p <= 0) return;
      if (!filas.has(n.genero)) filas.set(n.genero, []);
      filas.get(n.genero).push({ n, p });
    });
    filas.forEach((fila) => fila.sort((a, b) => b.p - a.p));

    // Elegir de a una: gana la mejor noticia de cada género, pero si ese género
    // ya salió en las últimas noticias elegidas, su puntaje baja (así se mezclan).
    const resultado = [];
    const ultimas = [];
    while (filas.size) {
      let mejorGenero = null;
      let mejorPuntaje = -1;
      filas.forEach((fila, genero) => {
        const repetidas = ultimas.filter((g) => g === genero).length;
        const p = fila[0].p * PENALIDAD_REPETIR ** repetidas;
        if (p > mejorPuntaje) { mejorPuntaje = p; mejorGenero = genero; }
      });
      const fila = filas.get(mejorGenero);
      resultado.push(fila.shift().n);
      if (!fila.length) filas.delete(mejorGenero);
      ultimas.push(mejorGenero);
      if (ultimas.length > MIRAR_ULTIMAS) ultimas.shift();
    }
    return resultado;
  }

  function ultimoMomento(noticias) {
    return noticias
      .filter((n) => !Perfil.oculta(n.id))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  }

  /** Texto corto que explica por qué aparece una noticia en "Para vos". */
  function motivo(noticia) {
    const p = Perfil.peso(noticia.genero);
    const nombre = Generos.de(noticia.genero).nombre;
    if (p >= 3) return `Te encanta ${nombre}`;
    if (p >= 1.5) return `Te gusta ${nombre}`;
    return `Puede interesarte`;
  }

  return { paraVos, ultimoMomento, motivo };
})();
