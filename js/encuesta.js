'use strict';
/*
 * encuesta.js — La encuesta del principio: "¿qué géneros te gustan?".
 *   Paso 1: elegís los temas.
 *   Paso 2: decís cuánto te interesa cada uno (un poco / bastante / mucho).
 * Con eso se arman los pesos iniciales del algoritmo.
 */
const Encuesta = (() => {
  const dialogo = document.getElementById('dialogo-encuesta');
  const panel = document.getElementById('encuesta');
  const NIVELES = [
    { valor: 1, texto: 'Un poco' },
    { valor: 2, texto: 'Bastante' },
    { valor: 3, texto: 'Mucho' },
  ];

  let elegidos = new Map(); // id del género -> nivel (1, 2 o 3)
  let paso = 1;
  let alTerminar = () => {};

  const esc = (s) => Vistas.esc(s);

  function pintar() {
    if (paso === 1) pintarPaso1();
    else pintarPaso2();
  }

  function pintarPaso1() {
    const primeraVez = !Perfil.encuestaHecha();
    panel.innerHTML = `
      <div class="encuesta-progreso"><span class="activo"></span><span></span></div>
      <h2 id="titulo-encuesta" tabindex="-1">${primeraVez ? '¡Hola! 👋 ¿Qué te interesa?' : '¿Qué te interesa?'}</h2>
      <p class="ayuda">Elegí todos los temas que quieras. Con esto armamos tu portada de noticias.</p>
      <div class="grilla-generos">
        ${Generos.lista.map((g) => `
          <button type="button" class="tarjeta-genero" data-genero="${g.id}" aria-pressed="${elegidos.has(g.id)}" style="--gen:${g.color}">
            <span class="tarjeta-emoji" aria-hidden="true">${g.emoji}</span>
            <span>${esc(g.nombre)}</span>
            <span class="tarjeta-check" aria-hidden="true">✓</span>
          </button>`).join('')}
      </div>
      <div class="acciones">
        <span class="contador">${elegidos.size ? `Elegiste ${elegidos.size}` : 'Elegí al menos uno'}</span>
        <span class="espacio"></span>
        ${primeraVez ? '' : '<button type="button" class="btn" data-cancelar>Cancelar</button>'}
        <button type="button" class="btn primario" data-siguiente ${elegidos.size ? '' : 'disabled'}>Siguiente</button>
      </div>`;
  }

  function pintarPaso2() {
    panel.innerHTML = `
      <div class="encuesta-progreso"><span class="activo"></span><span class="activo"></span></div>
      <h2 id="titulo-encuesta" tabindex="-1">¿Cuánto te interesa cada uno?</h2>
      <p class="ayuda">Así sabemos qué mostrarte primero. Después la app va aprendiendo con lo que leés.</p>
      <ul class="lista-niveles">
        ${[...elegidos].map(([id, nivel]) => {
          const g = Generos.de(id);
          return `
            <li class="fila-nivel" style="--gen:${g.color}">
              <span class="fila-nivel-nombre">${g.emoji} ${esc(g.nombre)}</span>
              <div class="niveles" role="radiogroup" aria-label="Interés en ${esc(g.nombre)}">
                ${NIVELES.map((n) => `
                  <button type="button" role="radio" data-nivel="${n.valor}" data-genero="${id}"
                    aria-checked="${nivel === n.valor}">${n.texto}</button>`).join('')}
              </div>
            </li>`;
        }).join('')}
      </ul>
      <div class="acciones">
        <button type="button" class="btn" data-atras>Atrás</button>
        <span class="espacio"></span>
        <button type="button" class="btn primario" data-terminar>¡Listo! 🚀</button>
      </div>`;
  }

  panel.addEventListener('click', (e) => {
    const tarjeta = e.target.closest('[data-genero]:not([data-nivel])');
    if (tarjeta) {
      const id = tarjeta.dataset.genero;
      if (elegidos.has(id)) elegidos.delete(id);
      else elegidos.set(id, 2);
      pintar();
      panel.querySelector(`[data-genero="${id}"]`)?.focus();
      return;
    }
    const nivel = e.target.closest('[data-nivel]');
    if (nivel) {
      elegidos.set(nivel.dataset.genero, Number(nivel.dataset.nivel));
      nivel.parentElement.querySelectorAll('[data-nivel]').forEach((b) => {
        b.setAttribute('aria-checked', String(b === nivel));
      });
      return;
    }
    if (e.target.closest('[data-siguiente]')) { paso = 2; pintar(); panel.scrollTop = 0; return; }
    if (e.target.closest('[data-atras]')) { paso = 1; pintar(); return; }
    if (e.target.closest('[data-cancelar]')) { dialogo.close(); return; }
    if (e.target.closest('[data-terminar]')) terminar();
  });

  // La primera vez no se puede cerrar sin terminar la encuesta.
  dialogo.addEventListener('cancel', (e) => {
    if (!Perfil.encuestaHecha()) e.preventDefault();
  });

  function terminar() {
    const pesos = {};
    Generos.lista.forEach((g) => { pesos[g.id] = elegidos.get(g.id) || 0; });
    Perfil.guardarEncuesta(pesos);
    dialogo.close();
    alTerminar();
  }

  /** Abre la encuesta. Si ya se hizo antes, arranca con las respuestas actuales. */
  function abrir(callback) {
    alTerminar = callback;
    elegidos = new Map();
    Generos.lista.forEach((g) => {
      const p = Perfil.peso(g.id);
      if (p > 0) elegidos.set(g.id, Math.min(3, Math.max(1, Math.round(p))));
    });
    paso = 1;
    pintar();
    dialogo.showModal();
    panel.querySelector('h2').focus();
  }

  return { abrir };
})();
