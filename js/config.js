'use strict';
/*
 * config.js — Ajustes generales de la app.
 */
const CONFIG = {
  // De dónde se leen las noticias. El robot de GitHub (scripts/actualizar-noticias.mjs)
  // las guarda en datos/noticias.json de este repositorio y rama.
  repo: 'feligalacho-collab/CARC',
  rama: 'claude/charming-bell-wapvea',

  // Cada cuántos minutos la app se fija si hay noticias nuevas.
  minutosEntreActualizaciones: 3,

  // Cuántas noticias se muestran antes del botón "Ver más".
  noticiasPorPagina: 40,
};
