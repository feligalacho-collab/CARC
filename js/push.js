/*
 * push.js — Notificaciones al celu sin otras apps: noticias, partidos (goles, arranque, final)
 * y mensajes nuevos. En iPhone/iPad funciona con la app agregada a la pantalla de inicio.
 */
const $ = (s, r = document) => r.querySelector(s);
const caja = $('#push-estado');
const dialogo = $('#dialogo-notificaciones');
const TEMAS = [
  ['partidos', '⚽ Partidos: arranque, goles y final'],
  ['resumen', '☀️ Central en 1 minuto (cada mañana)'],
  ['entradas', '🎟️ Cuando salen las entradas'],
  ['pases', '🚦 Pases confirmados'],
  ['noticias', '📰 Cada noticia nueva'],
  ['mensajes', '💬 Mensajes de tus amigos'],
];
const TODOS = Object.fromEntries(TEMAS.map(([id]) => [id, true]));
const soporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const esIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalada = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

let registro = null;
let clave = null;
let ocupado = false;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { scope: './' }).then((r) => { registro = r; }).catch((e) => console.warn('sw', e));
  // Al tocar una notificación con la app abierta.
  navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.ir) location.href = e.data.ir; });
}

const S = () => window.Social;
async function hash(t) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
function aBytes(b64) {
  const p = '='.repeat((4 - (b64.length % 4)) % 4);
  const s = atob((b64 + p).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function listo() {
  if (S()) return S();
  await new Promise((ok) => document.addEventListener('central:listo', ok, { once: true }));
  return S();
}
async function claveVapid() {
  if (clave) return clave;
  const { F, db } = await listo();
  const d = await F.getDoc(F.doc(db, 'config', 'push')).catch(() => null);
  clave = d?.exists() ? d.data().publica : null;
  return clave;
}
async function suscripcion() {
  registro ||= await navigator.serviceWorker.ready;
  return registro.pushManager.getSubscription();
}
function temasGuardados() {
  try { return JSON.parse(localStorage.getItem('central-temas')) || {}; } catch { return {}; }
}
async function guardar(sub, temas) {
  const { F, db, yo } = await listo();
  const j = sub.toJSON();
  await F.setDoc(F.doc(db, 'suscripciones', await hash(sub.endpoint)), {
    endpoint: sub.endpoint,
    p256dh: j.keys?.p256dh || b64(sub.getKey('p256dh')),
    auth: j.keys?.auth || b64(sub.getKey('auth')),
    uid: yo()?.uid || null,
    temas,
    actualizado: F.serverTimestamp(),
  });
  try { localStorage.setItem('central-temas', JSON.stringify(temas)); } catch { /* sin espacio */ }
}

async function pintar() {
  if (!caja) return;
  const campana = $('#btn-notificaciones');
  if (!soporta) {
    caja.innerHTML = esIOS && !instalada ? `
      <p class="push-texto">Para recibir avisos en el iPhone o iPad, primero agregá la app a tu pantalla de inicio:</p>
      <ol class="pasos">
        <li>Tocá <strong>Compartir</strong> <span aria-hidden="true">⬆️</span> abajo (o arriba) en Safari.</li>
        <li>Elegí <strong>Agregar a pantalla de inicio</strong>.</li>
        <li>Abrí la app desde el escudo y volvé a tocar la campanita 🔔.</li>
      </ol>` : '<p class="push-texto">Este navegador no permite notificaciones. Probá con Safari, Chrome o la app instalada.</p>';
    return;
  }
  if (!window.FIREBASE_CONFIG) { caja.innerHTML = ''; return; }
  const sub = await suscripcion().catch(() => null);
  const permiso = Notification.permission;
  campana?.classList.toggle('activa', Boolean(sub) && permiso === 'granted');
  if (permiso === 'denied') {
    caja.innerHTML = `<p class="push-texto">Bloqueaste los avisos de Central al Día. Para activarlos andá a <strong>Configuración → Notificaciones → Central al Día</strong> y permitilos.</p>`;
    return;
  }
  if (!sub || permiso !== 'granted') {
    caja.innerHTML = `
      <p class="push-texto">Enterate al instante de los goles, de cuándo salen las entradas, de los pases confirmados y recibí cada mañana Central en 1 minuto. Sin bajar nada más.</p>
      <button type="button" class="btn primario btn-grande" data-push="activar">🔔 Activar notificaciones</button>`;
    return;
  }
  const temas = temasGuardados();
  caja.innerHTML = `
    <p class="push-texto push-ok">✅ Las notificaciones están activadas en este dispositivo.</p>
    <ul class="push-temas">${TEMAS.map(([id, txt]) => `
      <li><label class="interruptor"><span>${txt}</span>
        <input type="checkbox" data-tema="${id}" ${temas[id] === false ? '' : 'checked'}><i aria-hidden="true"></i></label></li>`).join('')}
    </ul>
    <button type="button" class="btn secundario" data-push="probar">Mandarme una de prueba</button>
    <button type="button" class="link-btn" data-push="apagar">Desactivar todas</button>`;
}

async function activar() {
  const k = await claveVapid();
  if (!k) { window.Central?.avisar('Las notificaciones se están preparando. Probá en un rato.'); return; }
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') { await pintar(); return; }
  registro ||= await navigator.serviceWorker.ready;
  const sub = (await registro.pushManager.getSubscription())
    || await registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: aBytes(k) });
  await guardar(sub, { ...TODOS, ...temasGuardados() });
  window.Central?.avisar('¡Listo! Te vamos a avisar 🔔');
}

caja?.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-push]');
  if (!b || ocupado) return;
  ocupado = true;
  b.disabled = true;
  try {
    if (b.dataset.push === 'activar') await activar();
    if (b.dataset.push === 'probar') {
      registro ||= await navigator.serviceWorker.ready;
      await registro.showNotification('⚽ ¡¡GOOOL DE CENTRAL!! 💙💛', { body: 'Así te van a llegar los avisos.', icon: 'icono-192.png?v=3', tag: 'prueba' });
    }
    if (b.dataset.push === 'apagar') {
      const sub = await suscripcion();
      if (sub) {
        await guardar(sub, Object.fromEntries(TEMAS.map(([id]) => [id, false]))).catch(() => {});
        await sub.unsubscribe();
      }
      window.Central?.avisar('Notificaciones desactivadas');
    }
  } catch (err) {
    console.warn(err);
    window.Central?.avisar('No se pudo. Probá de nuevo.');
  }
  ocupado = false;
  await pintar();
});

caja?.addEventListener('change', async (e) => {
  if (!e.target.matches('[data-tema]')) return;
  const temas = Object.fromEntries(TEMAS.map(([id]) => [id, Boolean($(`[data-tema="${id}"]`, caja)?.checked)]));
  const sub = await suscripcion().catch(() => null);
  if (sub) await guardar(sub, temas).catch(() => window.Central?.avisar('No se pudo guardar'));
});

// Si entra o sale de la cuenta, actualizamos a quién le llegan los mensajes.
document.addEventListener('central:usuario', async () => {
  if (!soporta || Notification.permission !== 'granted') return;
  const sub = await suscripcion().catch(() => null);
  if (sub) guardar(sub, { ...TODOS, ...temasGuardados() }).catch(() => {});
});

new MutationObserver(() => { if (dialogo.open) pintar(); }).observe(dialogo, { attributes: true, attributeFilter: ['open'] });
pintar();

window.CentralPush = { pintar, activar };
