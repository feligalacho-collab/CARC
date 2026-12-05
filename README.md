# Central al Día

Todas las noticias de **Rosario Central** en un solo lugar, en un feed estilo Instagram:
publicaciones grandes con foto, titular, resumen y el link a la nota en azul.

👉 **Abrila acá:** https://feligalacho-collab.github.io/CARC/

## Cómo funciona

- **Robot de noticias:** cada 5 minutos, GitHub corre `scripts/actualizar-noticias.mjs`, que:
  1. Busca noticias de Central en Olé, ESPN, TyC Sports, La Capital, Rosario3, el sitio del club
     y muchos medios más (a través de Google Noticias y Bing Noticias, y de los RSS de algunos diarios).
  2. Se queda solo con las que son de Central (descarta "Central Córdoba", "Banco Central", etc.).
  3. Abre cada nota nueva para conseguir el link real y la foto.
  4. Les pone una etiqueta según el torneo: Libertadores, Sudamericana, Copa Argentina,
     Liga Profesional, Clásico, Mercado de pases, Femenino, Inferiores.
  5. Guarda todo en `datos/noticias.json` y **manda una notificación** por cada noticia nueva.
- **La app** revisa cada minuto si hay noticias nuevas. Arriba, los círculos (como las historias
  de Instagram) sirven para ver solo las noticias de un medio.
- **Buscador:** a la izquierda (en el celu, con la lupa) se busca por palabra, sin importar
  tildes. Guarda las últimas 8 búsquedas en el dispositivo. A la derecha se filtra por torneo.

## Notificaciones

Usa la app gratis **ntfy** (App Store y Google Play). En la app de noticias tocá la campanita
y seguí los pasos: te suscribís al canal `carc-central-bffd6cd220ad` y listo.

## Usuarios y chat

Cada persona puede crear su cuenta con un **@usuario** (su name tag), buscar a otros,
chatear en tiempo real y mandar noticias a un chat con el botón ✈️ de cada publicación.
Se puede bloquear y denunciar. Funciona con **Firebase** (gratis):

- `js/firebase-config.js`: los datos del proyecto de Firebase (si está en `null`, no aparece el chat).
- `firestore.rules`: las reglas de seguridad. Se pegan en Firebase → Firestore → Reglas.
- Las denuncias se ven en Firebase → Firestore → colección `denuncias`.

## Cómo está organizado el código

```
index.html                      La página
css/estilos.css                 Estilos (colores en :root)
escudo.png / icono-*.png        El escudo y los íconos de la app
js/config.js                    Ajustes: repositorio, canal de notificaciones, etiquetas
js/vistas.js                    Arma el HTML de las publicaciones y las "historias"
js/app.js                       Descarga noticias, revisa cada minuto, botones
js/social.js                    Cuentas, chats y enviar noticias (Firebase)
firestore.rules                 Reglas de seguridad del chat
scripts/actualizar-noticias.mjs El robot que junta las noticias y manda las notificaciones
.github/workflows/noticias.yml  Le dice a GitHub que corra el robot cada 5 minutos
datos/noticias.json             Las noticias (se actualiza solo)
```

## Cosas para saber

- **Instagram no se puede leer** con un robot: pide iniciar sesión y bloquea los programas.
  Por eso las noticias salen de las páginas web de los medios.
- GitHub a veces atrasa los robots programados unos minutos, sobre todo en horas pico.
- **Agregar medios:** se edita la lista `FUENTES` en `scripts/actualizar-noticias.mjs`.
- **Actualizar ya mismo:** en GitHub, pestaña **Actions** → **Actualizar noticias** → **Run workflow**.
- Si el repositorio pasa 60 días sin cambios, GitHub pausa el robot. Se reactiva desde **Actions**.
- El escudo (`escudo.png` y los `icono-*.png`) es el de Wikipedia, de dominio público por ser geometría simple.
  La app es de hinchas: no es la app oficial del club.
- **Al cambiar la app:** poner el mismo número nuevo en `version.txt`, en `version` de `js/config.js`
  y en los `?v=` de `index.html`. Así la app instalada en el inicio se actualiza sola.

## Partidos, prode, Tribuna y notificaciones

- **Barra de abajo**: Inicio · Partidos · Tribuna · Mensajes · Perfil.
- **Partidos** (`js/partidos.js`): próximo partido con cuenta regresiva o resultado en vivo con los goles, prode (3 puntos por resultado exacto, 1 por acertar ganador o empate), ranking global y de amigos, encuesta "¿Quién fue la figura?", fixture, últimos resultados y tabla. Los datos los trae `scripts/partidos.mjs` de ESPN cada 5 minutos (`datos/partidos.json`).
- **Comunidad** (`js/comunidad.js`): 💙 y comentarios en cada noticia, La Tribuna (chat de toda la hinchada) y el perfil con foto, número de hincha e insignias.
- **Notificaciones al celu** (`js/push.js` + `sw.js`): noticias, partidos (arranque, goles, final) y mensajes. En iPhone/iPad hace falta tener la app agregada a la pantalla de inicio.
- **Robot** (`scripts/robot.mjs`): manda las notificaciones, calcula el prode, abre la encuesta y reparte las insignias. Necesita el secreto `ROBOT_CLAVE` en GitHub (Settings → Secrets and variables → Actions).
- Si cambiás `firestore.rules`, hay que pegarlas de nuevo en Firebase → Firestore → Reglas → Publicar.

## Lo que el hincha necesita (versión "hincha")

- **Barra de abajo**: Inicio · Partido · Pases · Historia · Tribuna. Arriba: buscar, avisos, mensajes y tu perfil.
- **¿A qué hora y dónde lo veo?** `scripts/tv.mjs` lee las notas de "hora y TV" de los diarios y detecta el canal. Se muestra en la franja de Inicio y en Partido ("Según Olé…"). El admin lo puede confirmar a mano.
- **Fixture en el calendario del celu**: `datos/central.ics` (se suscribe una vez y se actualiza solo, con aviso 1 hora antes).
- **Entradas**: detecta notas de venta de entradas y avisa (tema "entradas"). El admin carga estado (pronto / a la venta / agotadas), detalle y link.
- **Cómo llego**: botones a Google Maps (colectivo / auto), Waze y Uber; el admin carga los sectores del Gigante con su acceso y consejos.
- **Central en 1 minuto** (`js/resumen.js`): historias con lo más importante del día (agrupa las notas por tema), el próximo partido y la efeméride. Aviso cada mañana a las 9.
- **Pases** (`js/pases.js`): semáforo 🟢🟡🔴 que carga el admin, cantidad de notas automática y votos de los hinchas. Aviso cuando uno pasa a 🟢.
- **Historia** (`js/historia.js` + `datos/historia.json`): un día como hoy, datos curiosos y calendario canalla. El admin puede sumar más.
- **Tarjetas para compartir** (`js/tarjetas.js`): imagen tamaño historia para WhatsApp / Instagram (próximo partido, resultado, mi prode, datos, pases).
- **Admin**: los uid de `config/admins` (los carga el robot) ven botones ✏️ para cargar TV, entradas, sectores, pases e historia desde la app.
