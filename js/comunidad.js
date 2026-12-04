/*
 * comunidad.js — Lo social de la app fuera de los chats privados:
 *   • 💙 y comentarios en cada noticia.
 *   • La Tribuna: el chat de toda la hinchada.
 *   • Tu perfil: foto, nombre, número de hincha, insignias y estadísticas del prode.
 */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const S = () => window.Social;
const avisar = (t) => window.Central?.avisar(t);
const MOTIVOS = ['Spam o publicidad', 'Insultos o acoso', 'Contenido inapropiado', 'Otro'];
const ms = (t) => (t?.toMillis ? t.toMillis() : 0);
const cuando = (t) => (ms(t) ? Vistas.hace(new Date(ms(t)).toISOString()) : 'ahora');

/* ============================== Utilidades ============================== */
async function listo() {
  if (S()) return S();
  await new Promise((ok) => document.addEventListener('central:listo', ok, { once: true }));
  return S();
}
function pedirCuenta(motivo) {
  if (!S()) { avisar('Esperá un segundito y probá de nuevo'); return; }
  S().crearCuenta(motivo);
}
/** Menú de opciones abajo (como el de Instagram). Devuelve la opción elegida o null. */
function menu(dentroDe, opciones) {
  return new Promise((ok) => {
    const m = document.createElement('div');
    m.className = 'menu-flotante fijo';
    m.innerHTML = `<div class="menu-opciones">${opciones.map(([id, txt, clase]) => `<button type="button" data-op="${id}" class="${clase || ''}">${txt}</button>`).join('')}
      <button type="button" data-op="">Cancelar</button></div>`;
    m.addEventListener('click', (e) => {
      if (e.target !== m && !e.target.closest('[data-op]')) return;
      m.remove();
      ok(e.target.closest('[data-op]')?.dataset.op || null);
    });
    dentroDe.append(m);
  });
}
async function denunciarA(dentroDe, uid, tipo, ref) {
  const motivo = await menu(dentroDe, MOTIVOS.map((x) => [x, x]));
  if (!motivo) return;
  try {
    await S().denunciar(uid, tipo, ref, motivo);
    avisar('Gracias. Vamos a revisar la denuncia.');
  } catch { avisar('No se pudo mandar la denuncia'); }
}
const bloqueado = (uid) => S()?.bloqueados()?.has(uid);
async function cabezaAutor(m, tam = 32) {
  const p = S().yo() ? ((await S().perfil(m.de).catch(() => null)) || {}) : {};
  return { avatar: S().avatar({ ...p, nombre: m.nombre, usuario: m.usuario }, tam), insignias: S().insignias(p) };
}

/* ======================= 💙 Reacciones en el feed ======================= */
const cuentas = new Map(); // id → { r, c, mia, t }
const observador = 'IntersectionObserver' in window ? new IntersectionObserver((entradas) => {
  entradas.forEach((e) => {
    if (!e.isIntersecting) return;
    observador.unobserve(e.target);
    cargarCuentas(e.target);
  });
}, { rootMargin: '300px 0px' }) : null;

function pintarCuentas(post) {
  const c = cuentas.get(post.dataset.id);
  if (!c) return;
  const b = $('[data-reaccionar]', post);
  b.setAttribute('aria-pressed', String(Boolean(c.mia)));
  b.classList.toggle('activo', Boolean(c.mia));
  $('[data-cuenta-reacciones]', post).textContent = c.r > 0 ? c.r : '';
  $('[data-cuenta-comentarios]', post).textContent = c.c > 0 ? c.c : '';
}
async function cargarCuentas(post, forzar = false) {
  const id = post.dataset.id;
  const viejo = cuentas.get(id);
  if (viejo && !forzar && Date.now() - viejo.t < 120000) { pintarCuentas(post); return; }
  const s = await listo();
  if (!s) return;
  const { F, db } = s;
  try {
    const [r, c, mia] = await Promise.all([
      F.getCountFromServer(F.collection(db, 'noticias', id, 'reacciones')),
      F.getCountFromServer(F.collection(db, 'noticias', id, 'comentarios')),
      s.yo() ? F.getDoc(F.doc(db, 'noticias', id, 'reacciones', s.yo().uid)).then((d) => d.exists()) : false,
    ]);
    cuentas.set(id, { r: r.data().count, c: c.data().count, mia, t: Date.now() });
    document.querySelectorAll(`.post[data-id="${CSS.escape(id)}"]`).forEach(pintarCuentas);
  } catch (e) { console.warn('cuentas', e); }
}
function observarFeed() {
  if (!window.FIREBASE_CONFIG) return;
  document.querySelectorAll('#contenido .post[data-id]').forEach((p) => {
    if (cuentas.has(p.dataset.id)) pintarCuentas(p);
    if (observador) observador.observe(p); else cargarCuentas(p);
  });
}
async function reaccionar(post) {
  const s = S();
  if (!s?.yo()) { pedirCuenta('Creá tu cuenta para darle 💙 a las noticias'); return; }
  const id = post.dataset.id;
  const c = cuentas.get(id) || { r: 0, c: 0, mia: false, t: 0 };
  const poner = !c.mia;
  cuentas.set(id, { ...c, mia: poner, r: Math.max(0, c.r + (poner ? 1 : -1)) });
  pintarCuentas(post);
  if (poner) {
    const g = $('.corazon-grande', post);
    g?.classList.remove('late');
    void g?.offsetWidth;
    g?.classList.add('late');
  }
  const ref = s.F.doc(s.db, 'noticias', id, 'reacciones', s.yo().uid);
  try {
    if (poner) await s.F.setDoc(ref, { creado: s.F.serverTimestamp() });
    else await s.F.deleteDoc(ref);
  } catch (e) {
    console.warn(e);
    cuentas.set(id, c);
    pintarCuentas(post);
    avisar('No se pudo. Revisá tu conexión.');
  }
}

document.addEventListener('central:feed', observarFeed);
document.addEventListener('central:usuario', () => {
  cuentas.forEach((c) => { c.t = 0; });
  document.querySelectorAll('#contenido .post[data-id]').forEach((p) => cargarCuentas(p, true));
});
$('#contenido')?.addEventListener('click', (e) => {
  const r = e.target.closest('[data-reaccionar]');
  if (r) { reaccionar(r.closest('.post')); return; }
  const c = e.target.closest('[data-comentar]');
  if (c) abrirComentarios(c.closest('.post').dataset.id);
});

/* ============================== Comentarios ============================== */
const dlg = $('#comentarios');
let corteComentarios = null;
let noticiaAbierta = null;

function abrirComentarios(id) {
  const n = window.Central.noticia(id);
  noticiaAbierta = id;
  dlg.innerHTML = `
    <div class="hoja hoja-comentarios">
      <div class="hoja-manija" aria-hidden="true"></div>
      <header class="com-cabeza">
        <h2>Comentarios</h2>
        <button type="button" class="icono-btn" data-cerrar-com aria-label="Cerrar">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </header>
      ${n ? `<p class="com-noticia">${esc(n.titulo)}</p>` : ''}
      <ul class="com-lista"><li class="cargando-mini">Cargando…</li></ul>
      <div class="com-pie"></div>
    </div>`;
  pintarPieComentarios();
  dlg.showModal();
  escucharComentarios(id);
}
function pintarPieComentarios() {
  const pie = $('.com-pie', dlg);
  if (!pie) return;
  const yo = S()?.yo();
  pie.innerHTML = yo ? `
    <form class="com-form">
      ${S().avatar(yo, 32)}
      <textarea name="texto" rows="1" maxlength="500" placeholder="Comentá como @${esc(yo.usuario)}…" required></textarea>
      <button type="submit" class="link-btn">Publicar</button>
    </form>` : `<button type="button" class="btn primario" data-com-cuenta>Creá tu cuenta para comentar</button>`;
}
async function escucharComentarios(id) {
  corteComentarios?.();
  const s = await listo();
  if (!s || noticiaAbierta !== id) return;
  const { F, db } = s;
  const q = F.query(F.collection(db, 'noticias', id, 'comentarios'), F.orderBy('creado'), F.limitToLast(100));
  corteComentarios = F.onSnapshot(q, async (snap) => {
    const lista = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })).filter((m) => !bloqueado(m.de));
    const ul = $('.com-lista', dlg);
    if (!ul) return;
    if (!lista.length) { ul.innerHTML = '<li class="com-vacio"><strong>Todavía no hay comentarios.</strong><br>¡Sé el primero en opinar!</li>'; }
    else {
      const caras = await Promise.all(lista.map((m) => cabezaAutor(m)));
      const yo = s.yo();
      ul.innerHTML = lista.map((m, i) => `
        <li class="com" data-com="${esc(m.id)}" data-de="${esc(m.de)}">
          ${caras[i].avatar}
          <div class="com-cuerpo">
            <p><b>${esc(m.usuario)}</b>${caras[i].insignias} ${esc(m.texto)}</p>
            <small>${cuando(m.creado)}</small>
          </div>
          <button type="button" class="icono-btn mini" data-com-menu aria-label="Opciones">⋯</button>
        </li>`).join('');
      if (yo) ul.querySelectorAll(`[data-de="${CSS.escape(yo.uid)}"]`).forEach((li) => li.classList.add('mio'));
    }
    const c = cuentas.get(id);
    if (c) {
      c.c = lista.length;
      document.querySelectorAll(`.post[data-id="${CSS.escape(id)}"]`).forEach(pintarCuentas);
    }
    ul.scrollTop = ul.scrollHeight;
  }, (e) => console.warn('comentarios', e));
}
dlg.addEventListener('close', () => { corteComentarios?.(); corteComentarios = null; noticiaAbierta = null; });
dlg.addEventListener('click', async (e) => {
  if (e.target === dlg || e.target.closest('[data-cerrar-com]')) { dlg.close(); return; }
  if (e.target.closest('[data-com-cuenta]')) { dlg.close(); pedirCuenta('Creá tu cuenta para comentar'); return; }
  const b = e.target.closest('[data-com-menu]');
  if (!b) return;
  const li = b.closest('.com');
  const s = S();
  const mio = li.dataset.de === s?.yo()?.uid;
  const op = await menu($('.hoja', dlg), mio ? [['borrar', 'Borrar comentario', 'peligro']]
    : [['chat', 'Mandarle un mensaje'], ['denunciar', 'Denunciar', 'peligro']]);
  if (op === 'borrar') {
    await s.F.deleteDoc(s.F.doc(s.db, 'noticias', noticiaAbierta, 'comentarios', li.dataset.com)).catch(() => avisar('No se pudo borrar'));
  } else if (op === 'denunciar') {
    if (!s?.yo()) { pedirCuenta('Creá tu cuenta para denunciar'); return; }
    denunciarA($('.hoja', dlg), li.dataset.de, 'comentario', `noticias/${noticiaAbierta}/comentarios/${li.dataset.com}`);
  } else if (op === 'chat') {
    dlg.close();
    if (!s?.yo()) pedirCuenta('Creá tu cuenta para mandar mensajes'); else s.abrirChat(li.dataset.de);
  }
});
dlg.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const texto = f.texto.value.trim();
  const s = S();
  const yo = s?.yo();
  if (!texto || !yo) return;
  f.querySelector('button').disabled = true;
  try {
    await s.F.addDoc(s.F.collection(s.db, 'noticias', noticiaAbierta, 'comentarios'), {
      de: yo.uid, nombre: yo.nombre, usuario: yo.usuario, texto: texto.slice(0, 500), creado: s.F.serverTimestamp(),
    });
    f.reset();
  } catch (err) {
    console.warn(err);
    avisar('No se pudo publicar el comentario');
  }
  f.querySelector('button').disabled = false;
});
dlg.addEventListener('input', (e) => {
  if (e.target.name !== 'texto') return;
  e.target.style.height = 'auto';
  e.target.style.height = `${Math.min(120, e.target.scrollHeight)}px`;
});
dlg.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey && e.target.name === 'texto' && matchMedia('(hover: hover)').matches) {
    e.preventDefault();
    e.target.form.requestSubmit();
  }
});

/* ============================== La Tribuna ============================== */
const tribuna = $('#vista-tribuna');
let corteTribuna = null;
let ultimoEnvio = 0;
let pegadoAbajo = true;

function pintarTribuna() {
  const s = S();
  const yo = s?.yo();
  corteTribuna?.();
  corteTribuna = null;
  if (!window.FIREBASE_CONFIG) { tribuna.innerHTML = ''; return; }
  if (!yo) {
    tribuna.innerHTML = `
      <div class="tribuna-promo">
        <div class="tribuna-icono" aria-hidden="true">🏟️</div>
        <h2>La Tribuna</h2>
        <p>El chat de toda la hinchada canalla. Comentá los partidos en vivo, las noticias y el mercado de pases con hinchas de todo el país.</p>
        <button type="button" class="btn primario btn-grande" data-tribuna="crear">Crear cuenta y entrar</button>
        <button type="button" class="link-btn" data-tribuna="entrar">Ya tengo cuenta</button>
      </div>`;
    return;
  }
  tribuna.innerHTML = `
    <div class="tribuna">
      <header class="tribuna-cabeza">
        <div><h2>🏟️ La Tribuna</h2><p>El chat de toda la hinchada · Respeto ante todo</p></div>
        <button type="button" class="link-btn mini" data-tribuna="reglas">Reglas</button>
      </header>
      <ul class="tribuna-lista" aria-live="polite"><li class="cargando-mini">Entrando a la cancha…</li></ul>
      <form class="tribuna-form">
        <input name="texto" maxlength="300" autocomplete="off" enterkeyhint="send" placeholder="Escribile a la hinchada…" required>
        <button type="submit" aria-label="Mandar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M22 3 11 14M22 3l-7 19-4-8-8-4z"/></svg></button>
      </form>
    </div>`;
  ajustarTribuna();
  const { F, db } = s;
  const q = F.query(F.collection(db, 'salas', 'tribuna', 'mensajes'), F.orderBy('creado'), F.limitToLast(80));
  corteTribuna = F.onSnapshot(q, async (snap) => {
    const ul = $('.tribuna-lista', tribuna);
    if (!ul) return;
    const lista = snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })).filter((m) => !bloqueado(m.de));
    if (!lista.length) { ul.innerHTML = '<li class="com-vacio"><strong>La tribuna está vacía.</strong><br>¡Arrancá el aguante! 💙💛</li>'; return; }
    const caras = await Promise.all(lista.map((m) => cabezaAutor(m, 30)));
    const yoUid = S()?.yo()?.uid;
    ul.innerHTML = lista.map((m, i) => {
      const mio = m.de === yoUid;
      const seguido = i > 0 && lista[i - 1].de === m.de && ms(m.creado) - ms(lista[i - 1].creado) < 300000;
      return `
        <li class="tm${mio ? ' mio' : ''}${seguido ? ' seguido' : ''}" data-msj="${esc(m.id)}" data-de="${esc(m.de)}">
          ${mio || seguido ? '<span class="tm-hueco"></span>' : `<button type="button" class="tm-cara" data-tm-menu>${caras[i].avatar}</button>`}
          <div class="tm-burbuja" data-tm-menu>
            ${mio || seguido ? '' : `<b class="tm-nombre">${esc(m.nombre)} <small>@${esc(m.usuario)}</small>${caras[i].insignias}</b>`}
            <span>${esc(m.texto)}</span>
            <small class="tm-hora">${cuando(m.creado)}</small>
          </div>
        </li>`;
    }).join('');
    if (pegadoAbajo) ul.scrollTop = ul.scrollHeight;
  }, (e) => {
    console.warn('tribuna', e);
    const ul = $('.tribuna-lista', tribuna);
    if (ul) ul.innerHTML = '<li class="com-vacio">No se pudo entrar a la tribuna. Revisá tu conexión.</li>';
  });
  $('.tribuna-lista', tribuna).addEventListener('scroll', (e) => {
    const ul = e.target;
    pegadoAbajo = ul.scrollHeight - ul.scrollTop - ul.clientHeight < 80;
  });
}
/** La tribuna ocupa justo el lugar entre la barra de arriba y la de abajo. */
function ajustarTribuna() {
  const t = $('.tribuna', tribuna);
  if (!t) return;
  window.scrollTo(0, 0);
  const abajo = $('.tabbar')?.offsetHeight || 0;
  t.style.height = `${Math.max(300, window.innerHeight - t.getBoundingClientRect().top - abajo)}px`;
}
window.addEventListener('resize', () => { if (window.Central?.vista() === 'tribuna') ajustarTribuna(); });
window.visualViewport?.addEventListener('resize', () => { if (window.Central?.vista() === 'tribuna') ajustarTribuna(); });

tribuna.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-tribuna]');
  if (b?.dataset.tribuna === 'crear') pedirCuenta('Creá tu cuenta para entrar a La Tribuna');
  if (b?.dataset.tribuna === 'entrar') S()?.entrar();
  if (b?.dataset.tribuna === 'reglas') S()?.accion('reglas');
  const m = e.target.closest('[data-tm-menu]');
  if (!m) return;
  const li = m.closest('.tm');
  const s = S();
  const mio = li.dataset.de === s.yo()?.uid;
  const op = await menu(tribuna, mio ? [['borrar', 'Borrar mensaje', 'peligro']]
    : [['chat', 'Mandarle un mensaje privado'], ['denunciar', 'Denunciar', 'peligro']]);
  if (op === 'borrar') await s.F.deleteDoc(s.F.doc(s.db, 'salas', 'tribuna', 'mensajes', li.dataset.msj)).catch(() => avisar('No se pudo borrar'));
  if (op === 'chat') s.abrirChat(li.dataset.de);
  if (op === 'denunciar') denunciarA(tribuna, li.dataset.de, 'tribuna', `salas/tribuna/mensajes/${li.dataset.msj}`);
});
tribuna.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const s = S();
  const yo = s?.yo();
  const texto = f.texto.value.trim();
  if (!texto || !yo) return;
  if (Date.now() - ultimoEnvio < 2500) { avisar('Más despacio 😅'); return; }
  ultimoEnvio = Date.now();
  f.texto.value = '';
  pegadoAbajo = true;
  try {
    await s.F.addDoc(s.F.collection(s.db, 'salas', 'tribuna', 'mensajes'), {
      de: yo.uid, nombre: yo.nombre, usuario: yo.usuario, texto: texto.slice(0, 300), creado: s.F.serverTimestamp(),
    });
  } catch (err) {
    console.warn(err);
    f.texto.value = texto;
    avisar('No se pudo mandar');
  }
});

/* ================================ Perfil ================================ */
const perfilVista = $('#vista-perfil');
const INSIGNIAS = [
  ['fundador', '🏅', 'Hincha fundador', 'Uno de los primeros 100 en sumarse a la app'],
  ['prode', '🎯', 'Top 3 del prode', 'Estar entre los 3 mejores del ranking'],
];
async function pintarPerfil() {
  const s = S();
  const yo = s?.yo();
  const botonesComunes = `
    <button type="button" class="fila-opcion" data-perfil="notificaciones">🔔 <span>Notificaciones</span></button>
    <button type="button" class="fila-opcion" data-perfil="invitar">📲 <span>Invitar a un amigo</span></button>`;
  if (!yo) {
    perfilVista.innerHTML = `
      <div class="perfil">
        <div class="perfil-promo">
          <img src="escudo.png" alt="" width="60" height="110">
          <h2>Sumate a la hinchada</h2>
          <p>Con tu cuenta tenés tu @usuario, chateás con amigos, comentás, jugás al prode y entrás a La Tribuna.</p>
          ${window.FIREBASE_CONFIG ? `<button type="button" class="btn primario btn-grande" data-perfil="crear">Crear cuenta</button>
          <button type="button" class="link-btn" data-perfil="entrar">Ya tengo cuenta</button>` : ''}
        </div>
        <div class="opciones-perfil">${botonesComunes}</div>
      </div>`;
    return;
  }
  const tiene = new Set(yo.insignias || []);
  perfilVista.innerHTML = `
    <div class="perfil">
      <div class="perfil-cabeza">
        <button type="button" class="perfil-foto" data-perfil="foto" aria-label="Cambiar foto">
          ${s.avatar(yo, 92)}<span class="perfil-camara" aria-hidden="true">📷</span>
        </button>
        <div class="perfil-datos">
          <h2>${esc(yo.nombre)} ${s.insignias(yo)}</h2>
          <p>@${esc(yo.usuario)}</p>
          ${yo.numero ? `<p class="numero-hincha">Hincha #${yo.numero}</p>` : ''}
        </div>
      </div>
      <input type="file" accept="image/*" id="perfil-archivo" hidden>
      <div class="perfil-stats" id="perfil-stats">
        <div><b>–</b><span>Puntos</span></div><div><b>–</b><span>Jugados</span></div><div><b>–</b><span>Exactos</span></div>
      </div>
      <h3 class="seccion-titulo">Insignias</h3>
      <ul class="insignias-lista">${INSIGNIAS.map(([id, ic, nom, desc]) => `
        <li class="${tiene.has(id) ? 'tiene' : 'bloqueada'}"><span class="ins-icono">${ic}</span><span><b>${nom}</b><small>${desc}</small></span></li>`).join('')}
      </ul>
      <div class="opciones-perfil">
        <button type="button" class="fila-opcion" data-perfil="nombre">✏️ <span>Cambiar nombre</span></button>
        <button type="button" class="fila-opcion" data-perfil="nametag">🏷️ <span>Compartir mi name tag</span></button>
        <button type="button" class="fila-opcion" data-perfil="mensajes">💬 <span>Mis mensajes</span></button>
        ${botonesComunes}
        <button type="button" class="fila-opcion" data-perfil="reglas">📜 <span>Reglas de convivencia</span></button>
        <button type="button" class="fila-opcion" data-perfil="salir">🚪 <span>Cerrar sesión</span></button>
        <button type="button" class="fila-opcion peligro" data-perfil="borrar">🗑️ <span>Borrar mi cuenta</span></button>
      </div>
    </div>`;
  try {
    const r = await s.F.getDoc(s.F.doc(s.db, 'ranking', yo.uid));
    const d = r.exists() ? r.data() : {};
    const st = $('#perfil-stats', perfilVista);
    if (st) st.innerHTML = `<div><b>${d.puntos || 0}</b><span>Puntos</span></div><div><b>${d.jugados || 0}</b><span>Jugados</span></div><div><b>${d.exactos || 0}</b><span>Exactos</span></div>`;
  } catch { /* nada */ }
}

/** Achica la foto a 160×160 (recortada al centro) para que entre en el perfil. */
function achicarFoto(archivo) {
  return new Promise((ok, mal) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => {
      const lado = Math.min(img.naturalWidth, img.naturalHeight);
      const c = document.createElement('canvas');
      c.width = 160; c.height = 160;
      c.getContext('2d').drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 160, 160);
      URL.revokeObjectURL(url);
      let q = 0.85;
      let data = c.toDataURL('image/jpeg', q);
      while (data.length > 58000 && q > 0.3) { q -= 0.15; data = c.toDataURL('image/jpeg', q); }
      ok(data);
    };
    img.onerror = () => { URL.revokeObjectURL(url); mal(new Error('imagen')); };
    img.src = url;
  });
}

perfilVista.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-perfil]');
  if (!b) return;
  const s = S();
  switch (b.dataset.perfil) {
    case 'crear': pedirCuenta(); break;
    case 'entrar': s?.entrar(); break;
    case 'notificaciones': $('#dialogo-notificaciones').showModal(); break;
    case 'invitar': $('#btn-invitar')?.click(); break;
    case 'foto': $('#perfil-archivo').click(); break;
    case 'nametag': s.accion('mi-nametag'); break;
    case 'mensajes': s.abrirMensajes(); break;
    case 'reglas': s.accion('reglas'); break;
    case 'borrar': s.accion('borrar-cuenta'); break;
    case 'salir': await s.salir(); avisar('Cerraste sesión'); break;
    case 'nombre': {
      const nuevo = prompt('Tu nombre (como te ven los demás):', s.yo().nombre);
      if (nuevo == null) break;
      const limpio = nuevo.trim().slice(0, 40);
      if (!limpio) { avisar('El nombre no puede quedar vacío'); break; }
      try { await s.actualizarPerfil({ nombre: limpio }); avisar('Nombre cambiado'); } catch { avisar('No se pudo cambiar'); }
      break;
    }
    default:
  }
});
perfilVista.addEventListener('change', async (e) => {
  if (e.target.id !== 'perfil-archivo' || !e.target.files[0]) return;
  try {
    const foto = await achicarFoto(e.target.files[0]);
    await S().actualizarPerfil({ foto });
    avisar('¡Foto actualizada! 📷');
  } catch (err) {
    console.warn(err);
    avisar('No se pudo subir la foto. Probá con otra.');
  }
});

/* ============================ Barra de abajo ============================ */
const tabAvatar = $('#tab-avatar');
const iconoPerfil = tabAvatar?.innerHTML;
function pintarTabAvatar() {
  const yo = S()?.yo();
  if (!tabAvatar) return;
  tabAvatar.innerHTML = yo ? S().avatar(yo, 26) : iconoPerfil;
  tabAvatar.classList.toggle('con-foto', Boolean(yo));
}

function alCambiarVista(v) {
  if (v === 'tribuna') pintarTribuna();
  else { corteTribuna?.(); corteTribuna = null; }
  if (v === 'perfil') pintarPerfil();
}
document.addEventListener('central:vista', (e) => alCambiarVista(e.detail));
document.addEventListener('central:usuario', () => {
  pintarTabAvatar();
  pintarPieComentarios();
  alCambiarVista(window.Central.vista());
});
alCambiarVista(window.Central.vista());
observarFeed();
