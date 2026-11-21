'use strict';
/*
 * fechas.js — Funciones para trabajar con fechas y horas.
 * Las fechas se guardan como texto "AAAA-MM-DD" y las horas como "HH:MM"
 * (siempre en hora local, así no hay problemas con zonas horarias).
 */
const Fechas = (() => {
  const pad = (n) => String(n).padStart(2, '0');
  const formato = (opciones) => new Intl.DateTimeFormat('es', opciones);

  const fDia = formato({ weekday: 'long', day: 'numeric', month: 'long' });
  const fDiaAnio = formato({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fDiaCorto = formato({ weekday: 'short', day: 'numeric', month: 'short' });
  const fMesAnio = formato({ month: 'long', year: 'numeric' });
  const fMesCorto = formato({ month: 'short' });

  const DIAS_SEMANA = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];

  const capitalizar = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const sinPunto = (s) => s.replace('.', '');

  /** Date -> "AAAA-MM-DD" */
  function clave(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  /** "AAAA-MM-DD" -> Date (a las 00:00 hora local) */
  function desdeClave(k) {
    const [a, m, d] = k.split('-').map(Number);
    return new Date(a, m - 1, d);
  }

  function hoy() {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function sumarDias(d, n) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  }

  function sumarMeses(d, n) {
    const ultimoDia = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
    return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), ultimoDia));
  }

  /** La semana empieza el lunes. */
  function inicioSemana(d) {
    return sumarDias(d, -((d.getDay() + 6) % 7));
  }

  /** "HH:MM" -> minutos desde las 00:00 (o null si no hay hora) */
  function aMinutos(hora) {
    if (!hora) return null;
    const [h, m] = hora.split(':').map(Number);
    return h * 60 + m;
  }

  /** minutos -> "HH:MM" */
  function desdeMinutos(min) {
    return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
  }

  function minutosAhora() {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  }

  function textoDuracion(min) {
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const m = min % 60;
    return m ? `${h} h ${m} min` : `${h} h`;
  }

  function tituloDia(d) {
    const esteAnio = d.getFullYear() === new Date().getFullYear();
    return capitalizar((esteAnio ? fDia : fDiaAnio).format(d));
  }

  function tituloSemana(inicio) {
    const fin = sumarDias(inicio, 6);
    const mesFin = sinPunto(fMesCorto.format(fin));
    if (inicio.getMonth() === fin.getMonth()) {
      return `${inicio.getDate()} – ${fin.getDate()} ${mesFin} ${fin.getFullYear()}`;
    }
    const mesIni = sinPunto(fMesCorto.format(inicio));
    return `${inicio.getDate()} ${mesIni} – ${fin.getDate()} ${mesFin} ${fin.getFullYear()}`;
  }

  function tituloMes(d) {
    return capitalizar(fMesAnio.format(d));
  }

  /** "lun 23 nov" */
  function textoCorto(d) {
    return fDiaCorto.format(d).replace(/\./g, '').replace(',', '');
  }

  return {
    DIAS_SEMANA, clave, desdeClave, hoy, sumarDias, sumarMeses, inicioSemana,
    aMinutos, desdeMinutos, minutosAhora, textoDuracion,
    tituloDia, tituloSemana, tituloMes, textoCorto,
  };
})();
