/*
 * social.js — Usuarios con @nombre, chats privados en tiempo real y mandar noticias a un chat.
 * Usa Firebase (cuentas + base de datos). Si firebase-config.js está vacío, no hace nada
 * y la app sigue funcionando como antes.
 */
const CONF = window.FIREBASE_CONFIG;
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const urlSegura = (u) => (/^https?:\/\//i.test(u || '') ? esc(u) : '#');
const URL_APP = 'https://feligalacho-collab.github.io/CARC/';
const MOTIVOS = ['Spam o publicidad', 'Insultos o acoso', 'Contenido inapropiado', 'Se hace pasar por otra persona', 'Otro'];

let F; let auth; let db;
let yo = null;                // { uid, nombre, usuario }
let chats = [];               // mis chats, el más nuevo primero
const perfiles = new Map();   // uid → { nombre, usuario }
let bloqueados = new Set();
let abierto = null;           // uid de la persona con la que estoy chateando
let paraEnviar = null;        // noticia elegida para mandar
let yaEnviados = new Set();   // a quiénes ya se la mandé
let pendienteUsuario = null;  // @usuario que vino en el link (?u=...)
let pendienteChat = null;     // uid del chat a abrir (al tocar una notificación)
let avisarCambio = () => {};
let cortes = [];              // listeners activos de la cuenta
let corteMensajes = null;
let reservaPendiente = null;  // nombre y @usuario de una cuenta recién creada

const pantalla = $('#social');
const hojaEnviar = $('#enviar');
const btnMensajes = $('#btn-mensajes');
const avisar = (t) => window.Central?.avisar(t);

/* ------------------------------ Utilidades ------------------------------ */
function avatar(p, tam = 44) {
  if (p?.foto && /^data:image\/jpeg;base64,/.test(p.foto)) {
    return `<img class="avatar-usuario" src="${esc(p.foto)}" alt="" style="width:${tam}px;height:${tam}px">`;
  }
  const nombre = p?.nombre || p?.usuario || '?';
  const letras = nombre.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean)
    .slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '?';
  let h = 0;
  for (const c of p?.usuario || nombre) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `<span class="avatar-usuario" style="width:${tam}px;height:${tam}px;font-size:${Math.round(tam * 0.38)}px;background:hsl(${h} 50% 40%)">${esc(letras)}</span>`;
}
/** Insignias chiquitas al lado del nombre. */
const INSIGNIAS = { fundador: ['🏅', 'Hincha fundador'], prode: ['🎯', 'Top 3 del prode'] };
function insignias(p) {
  return (p?.insignias || []).filter((i) => INSIGNIAS[i])
    .map((i) => `<span class="insignia" title="${INSIGNIAS[i][1]}">${INSIGNIAS[i][0]}</span>`).join('');
}
const idChat = (a, b) => [a, b].sort().join('_');
const otroDe = (c) => c.miembros.find((m) => m !== yo.uid);
const ms = (t) => (t?.toMillis ? t.toMillis() : 0);
function cuando(t) {
  const m = ms(t);
  if (!m) return '';
  return typeof Vistas !== 'undefined' ? Vistas.hace(new Date(m).toISOString()) : '';
}
function sinLeer(c) {
  return c.ultimo?.de && c.ultimo.de !== yo.uid && ms(c.leido?.[yo.uid]) < ms(c.actualizado);
}
async function perfil(uid) {
  if (perfiles.has(uid)) return perfiles.get(uid);
  const s = await F.getDoc(F.doc(db, 'usuarios', uid)).catch(() => null);
  const p = s?.exists() ? s.data() : { nombre: 'Usuario eliminado', usuario: '' };
  perfiles.set(uid, p);
  return p;
}
const ERRORES = {
  'auth/email-already-in-use': 'Ya hay una cuenta con ese mail. Probá entrar.',
  'auth/invalid-email': 'Ese mail no es válido.',
  'auth/weak-password': 'La contraseña tiene que tener al menos 6 caracteres.',
  'auth/invalid-credential': 'Mail o contraseña incorrectos.',
  'auth/wrong-password': 'Contraseña incorrecta.',
  'auth/user-not-found': 'No hay ninguna cuenta con ese mail.',
  'auth/too-many-requests': 'Demasiados intentos. Esperá unos minutos.',
  'auth/network-request-failed': 'Sin conexión. Revisá internet.',
  'auth/requires-recent-login': 'Por seguridad, volvé a escribir tu contraseña.',
};
const mensajeError = (e) => ERRORES[e?.code] || 'Algo salió mal. Probá de nuevo.';

/* ------------------------------- Arranque ------------------------------- */
async function iniciar() {
  F = await import('./firebase.js');
  const app = F.initializeApp(CONF);
  auth = F.getAuth(app);
  db = F.getFirestore(app);
  if (CONF.emulador) {
    F.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    F.connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }

  const params = new URLSearchParams(location.search);
  if (params.get('u')) {
    pendienteUsuario = params.get('u').replace(/^@/, '').toLowerCase();
    params.delete('u');
  }
  if (params.get('chat')) {
    pendienteChat = params.get('chat');
    params.delete('chat');
  }
  history.replaceState(null, '', location.pathname + (params.toString() ? `?${params}` : '') + location.hash);

  btnMensajes.hidden = false;
  btnMensajes.addEventListener('click', () => abrir());
  pantalla.addEventListener('click', clicPantalla);
  pantalla.addEventListener('submit', enviarFormulario);
  pantalla.addEventListener('input', escribiendo);
  pantalla.addEventListener('close', () => { abierto = null; motivoCuenta = ''; cortarMensajes(); });
  hojaEnviar.addEventListener('click', clicEnviar);
  hojaEnviar.addEventListener('input', (e) => { if (e.target.matches('[data-buscar-usuario]')) buscarParaEnviar(e.target.value); });

  window.Social = {
    F, auth, db,
    enviarNoticia,
    crearCuenta: (motivo) => { abrir(); if (!yo) mostrarEntrar('crear', motivo); },
    entrar: () => { abrir(); if (!yo) mostrarEntrar('entrar'); },
    abrirMensajes: () => abrir(),
    abrirChat: (uid) => abrirChatCon(uid, true),
    salir: () => F.signOut(auth),
    yo: () => (yo?.usuario ? yo : null),
    perfil, avatar, insignias, esc,
    contactos: () => chats.map(otroDe),
    bloqueados: () => bloqueados,
    accion: (a) => { if (!pantalla.open) pantalla.showModal(); mostrarBandeja(); clicPantalla({ target: Object.assign(document.createElement('button'), { dataset: { accion: a } }) }); },
    denunciar: async (contra, tipo, ref, motivo) => F.addDoc(F.collection(db, 'denuncias'), {
      de: yo.uid, contra, chat: '', motivo, tipo, ref, creado: F.serverTimestamp(),
    }),
    actualizarPerfil: async (cambios) => {
      await F.updateDoc(F.doc(db, 'usuarios', yo.uid), cambios);
      Object.assign(yo, cambios);
      perfiles.set(yo.uid, { ...perfiles.get(yo.uid), ...cambios });
      avisarCambio();
    },
  };
  avisarCambio = () => document.dispatchEvent(new CustomEvent('central:usuario', { detail: window.Social.yo() }));
  F.onAuthStateChanged(auth, cambioDeCuenta);
  document.dispatchEvent(new CustomEvent('central:listo'));
}

async function cambioDeCuenta(usuario) {
  // Si la cuenta se acaba de crear, primero reservamos el @usuario elegido.
  if (usuario && reservaPendiente) {
    const r = reservaPendiente;
    reservaPendiente = null;
    try { await reservarUsuario(usuario.uid, r.nombre, r.usuario); } catch (e) { console.warn(e); }
  }
  cortes.forEach((c) => c());
  cortes = [];
  cortarMensajes();
  chats = [];
  yo = null;
  if (!usuario) {
    avisarCambio();
    pintarGlobo();
    if (pantalla.open) mostrarEntrar();
    else if (pendienteUsuario) abrir();
    else window.Central?.bienvenida(true); // primera vez: misión + crear cuenta
    return;
  }
  window.Central?.bienvenida(false); // ya tiene cuenta: no hace falta la bienvenida
  const s = await F.getDoc(F.doc(db, 'usuarios', usuario.uid)).catch(() => null);
  if (!s?.exists()) {
    // Creó la cuenta pero no llegó a elegir su @usuario.
    yo = { uid: usuario.uid };
    abrir();
    mostrarElegirUsuario();
    return;
  }
  yo = { uid: usuario.uid, ...s.data() };
  perfiles.set(yo.uid, s.data());
  escucharCuenta();
  avisarCambio();
  if (pendienteChat) {
    const u = pendienteChat;
    pendienteChat = null;
    abrirChatCon(u, true);
  } else if (pendienteUsuario) {
    const u = pendienteUsuario;
    pendienteUsuario = null;
    abrirChatCon(u);
  } else if (paraEnviar) {
    pantalla.close();
    mostrarEnviar();
  } else if (pantalla.open) {
    mostrarBandeja();
  }
}

function escucharCuenta() {
  // Mi perfil en vivo (el robot me pone el número de hincha y las insignias).
  cortes.push(F.onSnapshot(F.doc(db, 'usuarios', yo.uid), (d) => {
    if (!d.exists() || !yo) return;
    const antes = JSON.stringify([yo.nombre, yo.foto, yo.numero, yo.insignias]);
    Object.assign(yo, d.data());
    perfiles.set(yo.uid, d.data());
    if (JSON.stringify([yo.nombre, yo.foto, yo.numero, yo.insignias]) !== antes) avisarCambio();
  }, () => {}));
  const q = F.query(F.collection(db, 'chats'), F.where('miembros', 'array-contains', yo.uid));
  cortes.push(F.onSnapshot(q, { includeMetadataChanges: false }, async (snap) => {
    chats = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))
      .sort((a, b) => ms(b.actualizado) - ms(a.actualizado));
    await Promise.all(chats.map((c) => perfil(otroDe(c))));
    pintarGlobo();
    if (pantalla.open && pantalla.dataset.vista === 'bandeja') pintarListaChats();
    if (hojaEnviar.open) pintarDestinos();
    if (abierto) marcarLeido();
  }, (e) => console.warn('chats', e)));
  cortes.push(F.onSnapshot(F.collection(db, 'usuarios', yo.uid, 'bloqueados'), (snap) => {
    bloqueados = new Set(snap.docs.map((d) => d.id));
    if (pantalla.open && pantalla.dataset.vista === 'bandeja') pintarListaChats();
    if (pantalla.open && pantalla.dataset.vista === 'chat') pintarPieChat();
  }));
}

function pintarGlobo() {
  const n = yo?.usuario ? chats.filter((c) => sinLeer(c) && !bloqueados.has(otroDe(c))).length : 0;
  const globo = $('.globo', btnMensajes);
  globo.textContent = n > 9 ? '9+' : n;
  globo.hidden = !n;
}

/* ------------------------------- Pantallas ------------------------------- */
function abrir() {
  if (!pantalla.open) pantalla.showModal();
  if (!yo) mostrarEntrar();
  else if (!yo.usuario) mostrarElegirUsuario();
  else mostrarBandeja();
}

function barra(titulo, { atras = false, menu = false, sub = '' } = {}) {
  return `
    <header class="social-barra">
      <button type="button" class="icono-btn" data-accion="${atras ? 'atras' : 'cerrar'}" aria-label="${atras ? 'Volver' : 'Cerrar'}">
        <svg viewBox="0 0 24 24" aria-hidden="true">${atras ? '<path d="M15 5l-7 7 7 7"/>' : '<path d="M6 6l12 12M18 6 6 18"/>'}</svg>
      </button>
      <div class="social-titulo"><h2>${titulo}</h2>${sub ? `<span>${sub}</span>` : ''}</div>
      ${menu ? `<button type="button" class="icono-btn" data-accion="${menu}" aria-label="Opciones">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>
      </button>` : '<span class="icono-btn"></span>'}
    </header>`;
}

let motivoCuenta = '';
function mostrarEntrar(modo = 'entrar', motivo) {
  pantalla.dataset.vista = 'entrar';
  if (motivo !== undefined) motivoCuenta = motivo;
  const crear = modo === 'crear';
  pantalla.innerHTML = `
    ${barra('Tu cuenta')}
    <div class="social-cuerpo social-form">
      <img src="escudo.png" alt="" width="44" height="82" class="social-logo">
      <h3>${crear ? 'Creá tu cuenta canalla' : 'Entrá a tu cuenta'}</h3>
      <p class="social-ayuda">${motivoCuenta ? esc(motivoCuenta) : pendienteUsuario
        ? `Entrá o creá tu cuenta para chatear con <strong>@${esc(pendienteUsuario)}</strong>.`
        : paraEnviar ? 'Entrá para mandarle la noticia a un amigo.'
        : 'Tené tu @usuario, chateá con otros hinchas y mandales noticias.'}</p>
      <div class="pestanas" role="tablist">
        <button type="button" role="tab" data-modo="entrar" aria-selected="${!crear}">Entrar</button>
        <button type="button" role="tab" data-modo="crear" aria-selected="${crear}">Crear cuenta</button>
      </div>
      <form data-form="${crear ? 'crear' : 'entrar'}" novalidate>
        ${crear ? `
          <label>Tu nombre<input name="nombre" maxlength="40" autocomplete="name" required placeholder="Ej: Juan Pérez"></label>
          <label>Nombre de usuario
            <span class="campo-usuario"><span>@</span><input name="usuario" maxlength="20" autocapitalize="none" autocorrect="off" spellcheck="false" required placeholder="canalla_juan"></span>
            <small data-estado-usuario>Letras, números, punto o guion bajo. De 3 a 20.</small>
          </label>` : ''}
        <label>Mail<input name="mail" type="email" autocomplete="email" autocapitalize="none" required></label>
        <label>Contraseña<input name="clave" type="password" minlength="6" autocomplete="${crear ? 'new-password' : 'current-password'}" required></label>
        ${crear ? `
          <label class="tilde"><input type="checkbox" name="acepto" required>
            <span>Tengo 13 años o más y acepto las <button type="button" class="link-btn" data-accion="reglas">reglas de convivencia</button>.</span></label>` : ''}
        <p class="social-error" data-error hidden></p>
        <button class="btn primario" type="submit">${crear ? 'Crear cuenta' : 'Entrar'}</button>
        ${crear ? '' : '<button type="button" class="link-btn" data-accion="olvide">Me olvidé la contraseña</button>'}
      </form>
    </div>`;
}

function mostrarElegirUsuario() {
  pantalla.dataset.vista = 'elegir';
  pantalla.innerHTML = `
    ${barra('Tu @usuario')}
    <div class="social-cuerpo social-form">
      <h3>Elegí tu nombre de usuario</h3>
      <p class="social-ayuda">Es tu name tag: con él te encuentran tus amigos.</p>
      <form data-form="elegir" novalidate>
        <label>Tu nombre<input name="nombre" maxlength="40" required></label>
        <label>Nombre de usuario
          <span class="campo-usuario"><span>@</span><input name="usuario" maxlength="20" autocapitalize="none" autocorrect="off" spellcheck="false" required></span>
          <small data-estado-usuario>Letras, números, punto o guion bajo. De 3 a 20.</small>
        </label>
        <p class="social-error" data-error hidden></p>
        <button class="btn primario" type="submit">Listo</button>
        <button type="button" class="link-btn" data-accion="salir">Cerrar sesión</button>
      </form>
    </div>`;
}

function mostrarBandeja() {
  cortarMensajes();
  abierto = null;
  pantalla.dataset.vista = 'bandeja';
  pantalla.innerHTML = `
    ${barra('Mensajes', { menu: 'menu-cuenta', sub: `@${esc(yo.usuario)}` })}
    <div class="social-cuerpo">
      <div class="buscador buscador-usuarios">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input type="search" data-buscar-usuario placeholder="Buscar @usuario para chatear" autocapitalize="none" autocorrect="off" spellcheck="false">
      </div>
      <ul class="lista-usuarios" data-resultados hidden></ul>
      <button type="button" class="tarjeta-nametag" data-accion="mi-nametag">
        ${avatar(yo, 48)}
        <span><strong>Tu name tag: @${esc(yo.usuario)}</strong><small>Compartilo para que tus amigos te agreguen</small></span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 3 11 14M22 3l-7 19-4-8-8-4z"/></svg>
      </button>
      <h3 class="social-subtitulo">Chats</h3>
      <ul class="lista-chats" data-chats></ul>
    </div>`;
  pintarListaChats();
}

function pintarListaChats() {
  const lista = $('[data-chats]', pantalla);
  if (!lista) return;
  const visibles = chats.filter((c) => !bloqueados.has(otroDe(c)));
  lista.innerHTML = visibles.length ? visibles.map((c) => {
    const p = perfiles.get(otroDe(c)) || {};
    const nuevo = sinLeer(c);
    const vista = c.ultimo ? `${c.ultimo.de === yo.uid ? 'Vos: ' : ''}${c.ultimo.texto || ''}` : '';
    return `
      <li><button type="button" class="fila-chat${nuevo ? ' sin-leer' : ''}" data-abrir-chat="${esc(otroDe(c))}">
        ${avatar(p, 52)}
        <span class="fila-texto"><strong>${esc(p.nombre)}${insignias(p)}</strong><span>${esc(vista)}${c.actualizado ? ` · ${cuando(c.actualizado)}` : ''}</span></span>
        ${nuevo ? '<span class="punto-azul" aria-label="Sin leer"></span>' : ''}
      </button></li>`;
  }).join('') : `
    <li class="vacio-chats">
      <p><strong>Todavía no tenés chats.</strong></p>
      <p>Buscá a un amigo por su @usuario o mandale tu name tag para que te escriba.</p>
    </li>`;
}

async function abrirChatCon(usuarioOuid, esUid = false) {
  let uid = usuarioOuid;
  if (!esUid) {
    const s = await F.getDoc(F.doc(db, 'nombres', usuarioOuid)).catch(() => null);
    if (!s?.exists()) {
      if (!pantalla.open) pantalla.showModal();
      mostrarBandeja();
      avisar(`No existe el usuario @${usuarioOuid}`);
      return;
    }
    uid = s.data().uid;
  }
  if (uid === yo.uid) {
    if (!pantalla.open) pantalla.showModal();
    mostrarBandeja();
    return;
  }
  const p = await perfil(uid);
  if (!pantalla.open) pantalla.showModal();
  abierto = uid;
  pantalla.dataset.vista = 'chat';
  pantalla.innerHTML = `
    ${barra(esc(p.nombre), { atras: true, menu: 'menu-chat', sub: p.usuario ? `@${esc(p.usuario)}` : '' })}
    <div class="social-cuerpo mensajes" data-mensajes>
      <div class="chat-presentacion">${avatar(p, 72)}<strong>${esc(p.nombre)}</strong><span>${p.usuario ? `@${esc(p.usuario)} · ` : ''}Central al Día</span></div>
    </div>
    <div data-pie></div>`;
  pintarPieChat();
  escucharMensajes(uid);
}

function pintarPieChat() {
  const pie = $('[data-pie]', pantalla);
  if (!pie || !abierto) return;
  if (bloqueados.has(abierto)) {
    pie.innerHTML = `<div class="chat-bloqueado">Bloqueaste a este usuario. <button type="button" class="link-btn" data-accion="desbloquear">Desbloquear</button></div>`;
    return;
  }
  if ($('form', pie)) return; // ya está, no borrar lo que se está escribiendo
  pie.innerHTML = `
    <form class="escribir" data-form="mensaje">
      <input name="texto" maxlength="1000" autocomplete="off" placeholder="Mensaje…" enterkeyhint="send" aria-label="Escribir mensaje">
      <button type="submit" class="btn-enviar" aria-label="Enviar">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 3 11 14M22 3l-7 19-4-8-8-4z"/></svg>
      </button>
    </form>`;
}

function escucharMensajes(uid) {
  cortarMensajes();
  const id = idChat(yo.uid, uid);
  const q = F.query(F.collection(db, 'chats', id, 'mensajes'), F.orderBy('creado'), F.limitToLast(150));
  corteMensajes = F.onSnapshot(q, (snap) => {
    const caja = $('[data-mensajes]', pantalla);
    if (!caja || abierto !== uid) return;
    const abajo = caja.scrollHeight - caja.scrollTop - caja.clientHeight < 80;
    const msgs = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
    caja.querySelectorAll('.burbuja, .dia').forEach((e) => e.remove());
    caja.insertAdjacentHTML('beforeend', msgs.map(burbuja).join(''));
    if (abajo || snap.docChanges().some((c) => c.doc.data().de === yo.uid)) caja.scrollTop = caja.scrollHeight;
    marcarLeido();
  }, (e) => console.warn('mensajes', e));
}

function burbuja(m) {
  const mio = m.de === yo.uid;
  const hora = ms(m.creado) ? new Date(ms(m.creado)).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }) : '';
  if (m.noticia) {
    const n = m.noticia;
    return `
      <div class="burbuja noticia-burbuja${mio ? ' mia' : ''}" data-mensaje="${esc(m.id)}">
        <a href="${urlSegura(n.link)}" target="_blank" rel="noopener noreferrer">
          ${n.imagen ? `<img src="${urlSegura(n.imagen)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : '<span class="noticia-sin-foto">Central al Día</span>'}
          <span class="noticia-texto"><small>${esc(n.fuente || '')}</small><strong>${esc(n.titulo)}</strong></span>
        </a>
        <time>${hora}</time>
      </div>`;
  }
  return `<div class="burbuja${mio ? ' mia' : ''}" data-mensaje="${esc(m.id)}"><span>${esc(m.texto)}</span><time>${hora}</time></div>`;
}

function cortarMensajes() {
  if (corteMensajes) corteMensajes();
  corteMensajes = null;
}

function marcarLeido() {
  if (!abierto || !yo || document.hidden) return;
  const c = chats.find((x) => x.id === idChat(yo.uid, abierto));
  if (c && sinLeer(c)) {
    F.updateDoc(F.doc(db, 'chats', c.id), { [`leido.${yo.uid}`]: F.serverTimestamp() }).catch(() => {});
  }
}

/* ------------------------------- Enviar ------------------------------- */
async function mandar(uid, contenido) {
  const id = idChat(yo.uid, uid);
  const chat = F.doc(db, 'chats', id);
  const lote = F.writeBatch(db);
  lote.set(F.doc(F.collection(chat, 'mensajes')), { de: yo.uid, ...contenido, creado: F.serverTimestamp() });
  lote.set(chat, {
    miembros: [yo.uid, uid].sort(),
    actualizado: F.serverTimestamp(),
    ultimo: { de: yo.uid, texto: contenido.texto ? contenido.texto.slice(0, 80) : `📰 ${contenido.noticia.titulo.slice(0, 70)}` },
    leido: { [yo.uid]: F.serverTimestamp() },
  }, { merge: true });
  await lote.commit();
}

function noticiaParaChat(n) {
  const x = { titulo: String(n.titulo).slice(0, 300), link: n.link, fuente: n.fuente || '' };
  if (n.imagen) x.imagen = n.imagen;
  return x;
}

/** Botón "enviar" de cada noticia del feed. */
function enviarNoticia(n) {
  paraEnviar = n;
  yaEnviados = new Set();
  mostrarEnviar(); // sin cuenta, ofrece entrar o compartir afuera
}

function mostrarEnviar() {
  const n = paraEnviar;
  $('.hoja', hojaEnviar).innerHTML = `
    <div class="hoja-manija" aria-hidden="true"></div>
    <h2 tabindex="-1" autofocus>Enviar noticia</h2>
    <p class="enviar-titulo">${esc(n.titulo)}</p>
    ${yo?.usuario ? `
      <div class="buscador buscador-usuarios">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <input type="search" data-buscar-usuario placeholder="Buscar @usuario" autocapitalize="none" autocorrect="off" spellcheck="false">
      </div>
      <ul class="destinos" data-destinos></ul>`
    : `<button type="button" class="btn primario" data-accion="entrar-para-enviar">Entrar para mandarla a un amigo</button>`}
    <button type="button" class="btn secundario" data-accion="compartir-afuera">Compartir por WhatsApp u otra app</button>`;
  if (!hojaEnviar.open) hojaEnviar.showModal();
  if (yo?.usuario) pintarDestinos();
}

function pintarDestinos(lista) {
  const ul = $('[data-destinos]', hojaEnviar);
  if (!ul) return;
  const personas = lista || chats.map(otroDe).filter((u) => !bloqueados.has(u)).slice(0, 12);
  ul.innerHTML = personas.length ? personas.map((uid) => {
    const p = perfiles.get(uid) || {};
    const listo = yaEnviados.has(uid);
    return `<li><button type="button" class="destino${listo ? ' enviado' : ''}" data-enviar-a="${esc(uid)}"${listo ? ' disabled' : ''}>${avatar(p, 56)}<span>${listo ? 'Enviado ✓' : esc(p.nombre)}</span></button></li>`;
  }).join('') : '<li class="vacio-chats">Buscá a un amigo por su @usuario.</li>';
}

let esperaBusquedaEnviar = null;
function buscarParaEnviar(texto) {
  clearTimeout(esperaBusquedaEnviar);
  esperaBusquedaEnviar = setTimeout(async () => {
    const t = texto.trim();
    if (!t) { pintarDestinos(); return; }
    const encontrados = await buscarUsuarios(t);
    pintarDestinos(encontrados.map((u) => u.uid));
  }, 250);
}

async function clicEnviar(e) {
  if (e.target === hojaEnviar) { hojaEnviar.close(); return; }
  const accion = e.target.closest('[data-accion]')?.dataset.accion;
  if (accion === 'compartir-afuera') {
    const n = paraEnviar;
    hojaEnviar.close();
    try {
      if (navigator.share) await navigator.share({ title: n.titulo, url: n.link });
      else { await navigator.clipboard.writeText(n.link); avisar('Link copiado'); }
    } catch { /* cancelado */ }
    return;
  }
  if (accion === 'entrar-para-enviar') {
    hojaEnviar.close();
    abrir();
    return;
  }
  const destino = e.target.closest('[data-enviar-a]');
  if (destino && !destino.disabled) {
    destino.disabled = true;
    try {
      await mandar(destino.dataset.enviarA, { noticia: noticiaParaChat(paraEnviar) });
      yaEnviados.add(destino.dataset.enviarA);
      destino.classList.add('enviado');
      $('span', destino).textContent = 'Enviado ✓';
    } catch (err) {
      console.warn(err);
      destino.disabled = false;
      avisar('No se pudo enviar. ¿Te bloqueó o no hay conexión?');
    }
  }
}

/* ------------------------------ Búsquedas ------------------------------ */
async function buscarUsuarios(texto) {
  const t = texto.trim().replace(/^@/, '').toLowerCase();
  if (!t) return [];
  const q = F.query(F.collection(db, 'usuarios'), F.where('usuario', '>=', t), F.where('usuario', '<=', `${t}`), F.limit(10));
  const snap = await F.getDocs(q).catch(() => null);
  if (!snap) return [];
  return snap.docs.filter((d) => d.id !== yo.uid).map((d) => {
    perfiles.set(d.id, d.data());
    return { uid: d.id, ...d.data() };
  });
}

let esperaBusqueda = null;
async function escribiendo(e) {
  if (e.target.matches('[data-buscar-usuario]')) {
    clearTimeout(esperaBusqueda);
    const ul = $('[data-resultados]', pantalla);
    const t = e.target.value;
    esperaBusqueda = setTimeout(async () => {
      if (!t.trim()) { ul.hidden = true; return; }
      const lista = await buscarUsuarios(t);
      ul.hidden = false;
      ul.innerHTML = lista.length ? lista.map((u) => `
        <li><button type="button" class="fila-chat" data-abrir-chat="${esc(u.uid)}">
          ${avatar(u, 44)}<span class="fila-texto"><strong>${esc(u.nombre)}</strong><span>@${esc(u.usuario)}</span></span>
        </button></li>`).join('') : '<li class="vacio-chats">No hay nadie con ese @usuario.</li>';
    }, 250);
  }
  if (e.target.name === 'usuario') {
    const limpio = e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, '');
    if (limpio !== e.target.value) e.target.value = limpio;
    revisarUsuarioLibre(e.target);
  }
}

let esperaUsuario = null;
function revisarUsuarioLibre(campo) {
  clearTimeout(esperaUsuario);
  const estado = $('[data-estado-usuario]', campo.closest('form'));
  const u = campo.value;
  if (u.length < 3) { estado.textContent = 'Letras, números, punto o guion bajo. De 3 a 20.'; estado.className = ''; return; }
  esperaUsuario = setTimeout(async () => {
    const s = await F.getDoc(F.doc(db, 'nombres', u)).catch(() => null);
    if (campo.value !== u) return;
    const libre = s && !s.exists();
    estado.textContent = libre ? `@${u} está libre ✓` : `@${u} ya está usado`;
    estado.className = libre ? 'ok' : 'mal';
  }, 300);
}

/* ------------------------------ Formularios ------------------------------ */
async function enviarFormulario(e) {
  e.preventDefault();
  const form = e.target;
  const tipo = form.dataset.form;
  const datos = Object.fromEntries(new FormData(form));

  if (tipo === 'mensaje') {
    const texto = (datos.texto || '').trim();
    if (!texto || !abierto) return;
    form.reset();
    try { await mandar(abierto, { texto }); } catch (err) {
      console.warn(err);
      form.texto.value = texto;
      avisar('No se pudo enviar el mensaje.');
    }
    return;
  }

  const error = $('[data-error]', form);
  const boton = $('button[type=submit]', form);
  const mostrarError = (t) => { error.textContent = t; error.hidden = !t; };
  mostrarError('');

  if (tipo === 'reporte') {
    const motivo = datos.motivo;
    if (!motivo) { mostrarError('Elegí un motivo.'); return; }
    boton.disabled = true;
    try {
      await F.addDoc(F.collection(db, 'denuncias'), {
        de: yo.uid, contra: abierto, chat: idChat(yo.uid, abierto), motivo, creado: F.serverTimestamp(),
      });
      avisar('Gracias. Recibimos tu denuncia.');
      abrirChatCon(abierto, true);
    } catch { mostrarError('No se pudo mandar la denuncia.'); boton.disabled = false; }
    return;
  }

  if (tipo === 'borrar') {
    boton.disabled = true;
    try {
      const u = auth.currentUser;
      await F.reauthenticateWithCredential(u, F.EmailAuthProvider.credential(u.email, datos.clave));
      const lote = F.writeBatch(db);
      lote.delete(F.doc(db, 'nombres', yo.usuario));
      lote.delete(F.doc(db, 'usuarios', yo.uid));
      await lote.commit();
      await F.deleteUser(u);
      pantalla.close();
      avisar('Tu cuenta fue borrada.');
    } catch (err) { mostrarError(mensajeError(err)); boton.disabled = false; }
    return;
  }

  const nombre = (datos.nombre || '').trim();
  const usuario = (datos.usuario || '').trim().toLowerCase();
  if (tipo === 'crear' || tipo === 'elegir') {
    if (!nombre) return mostrarError('Poné tu nombre.');
    if (!/^[a-z0-9_.]{3,20}$/.test(usuario)) return mostrarError('El @usuario tiene que tener de 3 a 20 letras, números, punto o guion bajo.');
  }
  if (tipo === 'crear' && !datos.acepto) return mostrarError('Tenés que aceptar las reglas de convivencia.');

  boton.disabled = true;
  try {
    if (tipo === 'entrar') {
      await F.signInWithEmailAndPassword(auth, datos.mail.trim(), datos.clave);
      return;
    }
    const libre = await F.getDoc(F.doc(db, 'nombres', usuario));
    if (libre.exists()) { mostrarError(`@${usuario} ya está usado. Probá otro.`); boton.disabled = false; return; }
    if (tipo === 'crear') {
      // El @usuario se reserva apenas exista la cuenta (en cambioDeCuenta).
      reservaPendiente = { nombre, usuario };
      await F.createUserWithEmailAndPassword(auth, datos.mail.trim(), datos.clave);
      return;
    }
    await reservarUsuario(yo.uid, nombre, usuario);
    await cambioDeCuenta(auth.currentUser);
  } catch (err) {
    console.warn(err);
    reservaPendiente = null;
    mostrarError(err?.code?.startsWith('auth/') ? mensajeError(err) : 'Ese @usuario ya está usado o no hay conexión. Probá otro.');
    boton.disabled = false;
  }
}

async function reservarUsuario(uid, nombre, usuario) {
  const lote = F.writeBatch(db);
  lote.set(F.doc(db, 'usuarios', uid), { nombre, usuario, creado: F.serverTimestamp() });
  lote.set(F.doc(db, 'nombres', usuario), { uid });
  await lote.commit();
}

/* -------------------------------- Clics -------------------------------- */
async function clicPantalla(e) {
  const modo = e.target.closest('[data-modo]');
  if (modo) { mostrarEntrar(modo.dataset.modo); return; }
  const chat = e.target.closest('[data-abrir-chat]');
  if (chat) { abrirChatCon(chat.dataset.abrirChat, true); return; }
  const accion = e.target.closest('[data-accion]')?.dataset.accion;
  if (!accion) return;

  switch (accion) {
    case 'cerrar': pantalla.close(); break;
    case 'atras': mostrarBandeja(); break;
    case 'olvide': {
      const mail = $('input[name=mail]', pantalla).value.trim();
      if (!mail) { avisar('Escribí tu mail arriba y tocá de nuevo.'); break; }
      try { await F.sendPasswordResetEmail(auth, mail); avisar('Te mandamos un mail para cambiar la contraseña.'); } catch (err) { avisar(mensajeError(err)); }
      break;
    }
    case 'reglas': mostrarReglas(); break;
    case 'salir': await F.signOut(auth); break;
    case 'mi-nametag': compartirNametag(); break;
    case 'menu-cuenta': mostrarMenu([
      ['mi-nametag', 'Compartir mi name tag'],
      ['reglas', 'Reglas de convivencia'],
      ['salir', 'Cerrar sesión'],
      ['borrar-cuenta', 'Borrar mi cuenta', true],
    ]); break;
    case 'menu-chat': mostrarMenu([
      [bloqueados.has(abierto) ? 'desbloquear' : 'bloquear', bloqueados.has(abierto) ? 'Desbloquear' : 'Bloquear', !bloqueados.has(abierto)],
      ['denunciar', 'Denunciar', true],
    ]); break;
    case 'cerrar-menu': $('.menu-flotante', pantalla)?.remove(); break;
    case 'bloquear':
      await F.setDoc(F.doc(db, 'usuarios', yo.uid, 'bloqueados', abierto), { creado: F.serverTimestamp() });
      avisar('Bloqueado. Ya no te puede escribir.');
      $('.menu-flotante', pantalla)?.remove();
      pintarPieChat();
      break;
    case 'desbloquear':
      await F.deleteDoc(F.doc(db, 'usuarios', yo.uid, 'bloqueados', abierto));
      $('.menu-flotante', pantalla)?.remove();
      $('[data-pie]', pantalla).innerHTML = '';
      pintarPieChat();
      break;
    case 'denunciar': mostrarDenuncia(); break;
    case 'borrar-cuenta': mostrarBorrarCuenta(); break;
    case 'volver-chat': abrirChatCon(abierto, true); break;
    default: break;
  }
}

function mostrarMenu(opciones) {
  $('.menu-flotante', pantalla)?.remove();
  pantalla.insertAdjacentHTML('beforeend', `
    <div class="menu-flotante" data-accion="cerrar-menu">
      <div class="menu-opciones">
        ${opciones.map(([a, t, peligro]) => `<button type="button" data-accion="${a}"${peligro ? ' class="peligro"' : ''}>${t}</button>`).join('')}
        <button type="button" data-accion="cerrar-menu">Cancelar</button>
      </div>
    </div>`);
}

function mostrarReglas() {
  $('.menu-flotante', pantalla)?.remove();
  pantalla.insertAdjacentHTML('beforeend', `
    <div class="menu-flotante" data-accion="cerrar-menu">
      <div class="menu-opciones reglas">
        <h3>Reglas de convivencia</h3>
        <ul>
          <li>Hinchas de Central y de cualquier club: respeto siempre.</li>
          <li>Nada de insultos, amenazas, discriminación ni acoso.</li>
          <li>Nada de spam, estafas ni contenido para adultos.</li>
          <li>Podés bloquear y denunciar a quien no respete. Las cuentas denunciadas se revisan y se pueden borrar.</li>
          <li>Tu mail no se muestra a nadie. Solo se ven tu nombre y tu @usuario.</li>
        </ul>
        <button type="button" data-accion="cerrar-menu">Entendido</button>
      </div>
    </div>`);
}

function mostrarDenuncia() {
  pantalla.dataset.vista = 'denuncia';
  const p = perfiles.get(abierto) || {};
  pantalla.innerHTML = `
    ${barra('Denunciar')}
    <div class="social-cuerpo social-form">
      <h3>¿Por qué denunciás a ${esc(p.nombre)}?</h3>
      <form data-form="reporte">
        ${MOTIVOS.map((m) => `<label class="tilde"><input type="radio" name="motivo" value="${esc(m)}"><span>${esc(m)}</span></label>`).join('')}
        <p class="social-error" data-error hidden></p>
        <button class="btn primario" type="submit">Mandar denuncia</button>
        <button type="button" class="link-btn" data-accion="volver-chat">Cancelar</button>
      </form>
      <p class="social-ayuda">Si te está molestando, también podés bloquearlo desde el chat.</p>
    </div>`;
}

function mostrarBorrarCuenta() {
  pantalla.dataset.vista = 'borrar';
  pantalla.innerHTML = `
    ${barra('Borrar cuenta')}
    <div class="social-cuerpo social-form">
      <h3>¿Seguro que querés borrar tu cuenta?</h3>
      <p class="social-ayuda">Se borran tu nombre y tu @usuario. No se puede deshacer.</p>
      <form data-form="borrar">
        <label>Escribí tu contraseña para confirmar<input name="clave" type="password" autocomplete="current-password" required></label>
        <p class="social-error" data-error hidden></p>
        <button class="btn peligro" type="submit">Borrar mi cuenta</button>
        <button type="button" class="link-btn" data-accion="atras">Cancelar</button>
      </form>
    </div>`;
}

async function compartirNametag() {
  $('.menu-flotante', pantalla)?.remove();
  const url = `${URL_APP}?u=${encodeURIComponent(yo.usuario)}`;
  const texto = `Agregame en Central al Día: soy @${yo.usuario} 💙💛`;
  try {
    if (navigator.share) await navigator.share({ title: 'Central al Día', text: texto, url });
    else { await navigator.clipboard.writeText(`${texto} ${url}`); avisar('Link de tu name tag copiado'); }
  } catch { /* cancelado */ }
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) marcarLeido(); });

if (CONF) iniciar().catch((e) => console.warn('No se pudo iniciar el chat', e));
