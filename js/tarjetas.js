/*
 * tarjetas.js — Tarjetas lindas (imagen 1080×1920, tamaño historia de Instagram) para compartir
 * en WhatsApp o Instagram: próximo partido, resultado, mi prode, un dato de la historia y pases.
 */
const $ = (s, r = document) => r.querySelector(s);
const dlg = $('#tarjeta');
const ANCHO = 1080;
const ALTO = 1920;
const AZUL = '#1554b8';
const AMARILLO = '#ffcc00';
const LETRA = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const URL_APP = 'feligalacho-collab.github.io/CARC';
const ZONA = 'America/Argentina/Buenos_Aires';
const CENTRAL = '17';

function imagen(src, cors = false) {
  return new Promise((ok) => {
    const i = new Image();
    if (cors) i.crossOrigin = 'anonymous';
    i.onload = () => ok(i);
    i.onerror = () => ok(null);
    i.src = src;
    setTimeout(() => ok(null), 4000);
  });
}
function renglones(ctx, texto, ancho) {
  const palabras = String(texto || '').split(/\s+/);
  const lineas = [];
  let linea = '';
  for (const p of palabras) {
    const prueba = linea ? `${linea} ${p}` : p;
    if (ctx.measureText(prueba).width > ancho && linea) { lineas.push(linea); linea = p; } else linea = prueba;
  }
  if (linea) lineas.push(linea);
  return lineas;
}
function escribir(ctx, texto, x, y, { tam = 60, peso = 700, color = '#fff', ancho = 900, alto = 1.2, max = 8, alinear = 'center' } = {}) {
  ctx.font = `${peso} ${tam}px ${LETRA}`;
  ctx.fillStyle = color;
  ctx.textAlign = alinear;
  ctx.textBaseline = 'top';
  let lineas = renglones(ctx, texto, ancho);
  if (lineas.length > max) { lineas = lineas.slice(0, max); lineas[max - 1] = `${lineas[max - 1].replace(/\s+\S*$/, '')}…`; }
  lineas.forEach((l, i) => ctx.fillText(l, x, y + i * tam * alto));
  return y + lineas.length * tam * alto;
}
function pildora(ctx, texto, x, y, { fondo = AMARILLO, color = '#0b2a5b', tam = 40 } = {}) {
  ctx.font = `800 ${tam}px ${LETRA}`;
  const w = ctx.measureText(texto).width + tam * 1.3;
  const h = tam * 1.8;
  ctx.fillStyle = fondo;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(texto, x, y + h / 2 + 2);
  return y + h;
}
async function escudoEquipo(ctx, e, cx, cy, tam) {
  const img = e?.id === CENTRAL ? await imagen('escudo.png') : (e?.logo ? await imagen(e.logo, true) : null);
  if (img) {
    const r = Math.min(tam / img.width, tam / img.height);
    ctx.drawImage(img, cx - (img.width * r) / 2, cy - (img.height * r) / 2, img.width * r, img.height * r);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,.15)';
    ctx.beginPath(); ctx.arc(cx, cy, tam / 2.2, 0, Math.PI * 2); ctx.fill();
    ctx.font = `800 ${tam / 2.4}px ${LETRA}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText((e?.nombre || '?')[0], cx, cy + 4);
  }
}

async function base(titulo) {
  const c = document.createElement('canvas');
  c.width = ANCHO; c.height = ALTO;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, ANCHO * 0.4, ALTO);
  g.addColorStop(0, '#1a5fd0'); g.addColorStop(0.55, '#0b2a5b'); g.addColorStop(1, '#050f24');
  ctx.fillStyle = g; ctx.fillRect(0, 0, ANCHO, ALTO);
  // Brillo amarillo y franjas suaves
  const b = ctx.createRadialGradient(ANCHO * 0.9, ALTO * 0.95, 0, ANCHO * 0.9, ALTO * 0.95, 900);
  b.addColorStop(0, 'rgba(255,204,0,.28)'); b.addColorStop(1, 'rgba(255,204,0,0)');
  ctx.fillStyle = b; ctx.fillRect(0, 0, ANCHO, ALTO);
  ctx.fillStyle = 'rgba(255,255,255,.035)';
  for (let x = -ALTO; x < ANCHO; x += 120) { ctx.beginPath(); ctx.moveTo(x, ALTO); ctx.lineTo(x + ALTO * 0.6, 0); ctx.lineTo(x + ALTO * 0.6 + 50, 0); ctx.lineTo(x + 50, ALTO); ctx.fill(); }
  // Marca arriba
  const esc = await imagen('escudo.png');
  if (esc) ctx.drawImage(esc, 90, 120, 62, 115);
  ctx.font = `800 52px ${LETRA}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('Central al Día', 180, 160);
  ctx.font = `600 32px ${LETRA}`; ctx.fillStyle = 'rgba(255,255,255,.7)';
  ctx.fillText('La app de los hinchas canallas', 180, 210);
  ctx.fillStyle = AMARILLO; ctx.fillRect(90, 290, 140, 10);
  ctx.font = `800 46px ${LETRA}`; ctx.fillStyle = AMARILLO; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillText(titulo.toUpperCase(), 90, 330);
  // Pie
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, ALTO - 210, ANCHO, 210);
  ctx.font = `700 40px ${LETRA}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('💙💛 Bajate la app gratis', ANCHO / 2, ALTO - 135);
  ctx.font = `600 36px ${LETRA}`; ctx.fillStyle = AMARILLO;
  ctx.fillText(URL_APP, ANCHO / 2, ALTO - 75);
  return { c, ctx };
}

const fechaLarga = (iso) => new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: ZONA }).format(new Date(iso));
const horaAR = (iso) => new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONA }).format(new Date(iso));

async function enfrentamiento(ctx, p, y, conGoles) {
  await escudoEquipo(ctx, p.local, 270, y + 130, 230);
  await escudoEquipo(ctx, p.visitante, ANCHO - 270, y + 130, 230);
  escribir(ctx, p.local.nombre, 270, y + 280, { tam: 48, ancho: 380, max: 2 });
  escribir(ctx, p.visitante.nombre, ANCHO - 270, y + 280, { tam: 48, ancho: 380, max: 2 });
  if (conGoles) {
    escribir(ctx, `${p.local.goles ?? 0} - ${p.visitante.goles ?? 0}`, ANCHO / 2, y + 70, { tam: 130, peso: 900 });
  } else {
    escribir(ctx, 'vs', ANCHO / 2, y + 95, { tam: 70, peso: 800, color: 'rgba(255,255,255,.6)' });
  }
}

const DIBUJOS = {
  async partido({ p, tv }) {
    const { c, ctx } = await base('Próximo partido');
    let y = escribir(ctx, `${p.torneo}${p.fase ? ` · ${p.fase}` : ''}`, ANCHO / 2, 470, { tam: 40, peso: 600, color: 'rgba(255,255,255,.8)' });
    await enfrentamiento(ctx, p, y + 60, false);
    y += 520;
    y = escribir(ctx, fechaLarga(p.fecha).replace(/^./, (x) => x.toUpperCase()), ANCHO / 2, y, { tam: 58, peso: 800 });
    y = escribir(ctx, `${horaAR(p.fecha)} hs`, ANCHO / 2, y + 10, { tam: 150, peso: 900, color: AMARILLO });
    if (tv) y = pildora(ctx, `📺 ${tv}`, ANCHO / 2, y + 40, { tam: 44 });
    if (p.estadio) escribir(ctx, `📍 ${p.estadio}`, ANCHO / 2, y + 50, { tam: 40, peso: 600, color: 'rgba(255,255,255,.8)' });
    escribir(ctx, '¡Vamos Central! 🔵🟡', ANCHO / 2, ALTO - 360, { tam: 56, peso: 800 });
    return c;
  },
  async resultado({ p }) {
    const { c, ctx } = await base(p.estado === 'en_vivo' ? 'En vivo' : 'Final del partido');
    let y = escribir(ctx, `${p.torneo}${p.fase ? ` · ${p.fase}` : ''}`, ANCHO / 2, 470, { tam: 40, peso: 600, color: 'rgba(255,255,255,.8)' });
    await enfrentamiento(ctx, p, y + 60, true);
    y += 560;
    const goles = (p.goles || []).slice(0, 8);
    goles.forEach((g, i) => {
      const deLocal = g.equipo === p.local.id;
      escribir(ctx, `⚽ ${g.jugador} ${g.minuto}`, deLocal ? 90 : ANCHO - 90, y + i * 62, { tam: 40, peso: 600, alinear: deLocal ? 'left' : 'right', ancho: 600, max: 1 });
    });
    const c1 = p.local.id === CENTRAL ? p.local.goles : p.visitante.goles;
    const c2 = p.local.id === CENTRAL ? p.visitante.goles : p.local.goles;
    const frase = p.estado !== 'final' ? '¡Vamos Central!' : c1 > c2 ? '¡GANÓ CENTRAL! 💙💛' : c1 === c2 ? 'Empate' : 'Seguimos alentando 💙💛';
    escribir(ctx, frase, ANCHO / 2, ALTO - 380, { tam: 64, peso: 900, color: c1 > c2 ? AMARILLO : '#fff' });
    return c;
  },
  async prode({ p, local, visitante, usuario }) {
    const { c, ctx } = await base('Mi prode');
    let y = escribir(ctx, `${p.torneo}${p.fase ? ` · ${p.fase}` : ''}`, ANCHO / 2, 470, { tam: 40, peso: 600, color: 'rgba(255,255,255,.8)' });
    await enfrentamiento(ctx, { ...p, local: { ...p.local, goles: local }, visitante: { ...p.visitante, goles: visitante } }, y + 60, true);
    y += 560;
    escribir(ctx, usuario ? `@${usuario} dice que sale así` : 'Yo digo que sale así', ANCHO / 2, y, { tam: 50, peso: 700 });
    escribir(ctx, '¿Y vos? Jugá al prode 🎯', ANCHO / 2, ALTO - 380, { tam: 62, peso: 900, color: AMARILLO });
    return c;
  },
  async dato({ titulo, texto, anio, hoy }) {
    const { c, ctx } = await base(hoy ? 'Un día como hoy' : '¿Sabías que…?');
    let y = 500;
    if (anio) y = escribir(ctx, String(anio), ANCHO / 2, y, { tam: 190, peso: 900, color: AMARILLO });
    y = escribir(ctx, titulo, ANCHO / 2, y + 30, { tam: 76, peso: 900, ancho: 920, max: 4 });
    escribir(ctx, texto, ANCHO / 2, y + 50, { tam: 46, peso: 500, color: 'rgba(255,255,255,.88)', ancho: 900, alto: 1.35, max: 12 });
    return c;
  },
  async pase({ jugador, club, tipo, estado }) {
    const { c, ctx } = await base('Mercado de pases');
    const colores = { verde: ['#34c759', '🟢 CONFIRMADO'], amarillo: [AMARILLO, '🟡 EN NEGOCIACIÓN'], rojo: ['#ff3b30', '🔴 HUMO'] };
    const [col, txt] = colores[estado] || colores.amarillo;
    let y = pildora(ctx, txt, ANCHO / 2, 520, { fondo: col, color: estado === 'amarillo' ? '#0b2a5b' : '#fff', tam: 46 });
    y = escribir(ctx, jugador, ANCHO / 2, y + 90, { tam: 110, peso: 900, ancho: 960, max: 3 });
    escribir(ctx, tipo === 'se_va' ? `Se va de Central${club ? ` a ${club}` : ''}` : `Llega a Central${club ? ` desde ${club}` : ''}`, ANCHO / 2, y + 40, { tam: 54, peso: 600, color: 'rgba(255,255,255,.85)' });
    escribir(ctx, '¿Lo querés? Votá en la app 👍👎', ANCHO / 2, ALTO - 380, { tam: 54, peso: 800, color: AMARILLO });
    return c;
  },
};

async function compartir(tipo, datos) {
  dlg.innerHTML = '<div class="hoja tarjeta-hoja"><p class="cargando-mini">Armando la tarjeta…</p></div>';
  if (!dlg.open) dlg.showModal();
  let canvas;
  try { canvas = await DIBUJOS[tipo](datos); } catch (e) { console.warn(e); dlg.close(); window.Central?.avisar('No se pudo armar la tarjeta'); return; }
  const blob = await new Promise((ok) => canvas.toBlob(ok, 'image/png'));
  const archivo = new File([blob], `central-al-dia-${tipo}.png`, { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  const puede = navigator.canShare?.({ files: [archivo] });
  dlg.innerHTML = `
    <div class="hoja tarjeta-hoja">
      <img class="tarjeta-vista" src="${url}" alt="Tarjeta para compartir">
      ${puede ? '<button type="button" class="btn primario btn-grande" data-tj="compartir">Compartir en WhatsApp, Instagram…</button>'
    : `<a class="btn primario btn-grande" href="${url}" download="${archivo.name}">Descargar imagen</a>
         <p class="tarjeta-ayuda">También podés mantener apretada la imagen para guardarla.</p>`}
      <button type="button" class="btn secundario" data-tj="cerrar">Cerrar</button>
    </div>`;
  dlg.onclick = async (e) => {
    const b = e.target.closest('[data-tj]');
    if (e.target === dlg || b?.dataset.tj === 'cerrar') { dlg.close(); return; }
    if (b?.dataset.tj === 'compartir') {
      try { await navigator.share({ files: [archivo], text: `💙💛 Central al Día — https://${URL_APP}/` }); } catch { /* canceló */ }
    }
  };
  dlg.onclose = () => URL.revokeObjectURL(url);
}

window.Tarjetas = { compartir };
