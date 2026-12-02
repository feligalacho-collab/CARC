'use strict';
/*
 * generos.js — Los géneros de noticias que existen.
 * Los "id" tienen que coincidir con los de scripts/actualizar-noticias.mjs.
 */
const Generos = (() => {
  const LISTA = [
    { id: 'futbol', nombre: 'Fútbol', emoji: '⚽', color: '#3ddc97' },
    { id: 'deportes', nombre: 'Otros deportes', emoji: '🏀', color: '#4cc9f0' },
    { id: 'economia', nombre: 'Economía', emoji: '💰', color: '#ffd166' },
    { id: 'politica', nombre: 'Política', emoji: '🏛️', color: '#ff8fa3' },
    { id: 'mundo', nombre: 'Mundo', emoji: '🌎', color: '#7c8cff' },
    { id: 'tecnologia', nombre: 'Tecnología', emoji: '💻', color: '#5eead4' },
    { id: 'ciencia', nombre: 'Ciencia', emoji: '🔬', color: '#a3e635' },
    { id: 'salud', nombre: 'Salud', emoji: '🩺', color: '#f472b6' },
    { id: 'espectaculos', nombre: 'Espectáculos', emoji: '🎭', color: '#c084fc' },
    { id: 'musica', nombre: 'Música', emoji: '🎵', color: '#fb923c' },
    { id: 'cine', nombre: 'Cine y series', emoji: '🎬', color: '#f87171' },
    { id: 'videojuegos', nombre: 'Videojuegos', emoji: '🎮', color: '#a5b4fc' },
  ];

  const desconocido = (id) => ({ id, nombre: 'Otros', emoji: '📰', color: '#94a3b8' });

  return {
    lista: LISTA,
    de: (id) => LISTA.find((g) => g.id === id) || desconocido(id),
  };
})();
