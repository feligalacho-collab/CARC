'use strict';
/*
 * config.js — Ajustes generales de la app.
 */
const CONFIG = {
  // Versión de la app. Si en version.txt hay otra, la app se recarga sola con lo nuevo.
  version: '202612042027',

  // De dónde se leen las noticias. El robot de GitHub (scripts/actualizar-noticias.mjs)
  // las guarda en datos/noticias.json de este repositorio y rama.
  repo: 'feligalacho-collab/CARC',
  rama: 'claude/charming-bell-wapvea',

  // Canal de notificaciones de la app ntfy. Tiene que ser el mismo que en
  // .github/workflows/noticias.yml (NTFY_TOPIC).
  temaNotificaciones: 'carc-central-bffd6cd220ad',

  // Cada cuántos segundos la app se fija si hay noticias nuevas.
  segundosEntreRevisiones: 60,

  // Cuántas publicaciones se muestran antes del botón "Ver más".
  porPagina: 20,
};

// Nombres de las etiquetas que pone el robot según el torneo o el tema.
const ETIQUETAS = {
  libertadores: 'Copa Libertadores',
  sudamericana: 'Copa Sudamericana',
  'copa-argentina': 'Copa Argentina',
  liga: 'Liga Profesional',
  clasico: 'Clásico',
  mercado: 'Mercado de pases',
  femenino: 'Femenino',
  inferiores: 'Inferiores',
};
