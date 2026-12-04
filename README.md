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
icono.svg / icono.png           El escudo (ícono de la app)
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
- El escudo es un diseño propio con los colores del club. Para usar el escudo oficial,
  reemplazá `icono.svg` y `icono.png` por la imagen del escudo con esos mismos nombres.
- **Al cambiar la app:** poner el mismo número nuevo en `version.txt`, en `version` de `js/config.js`
  y en los `?v=` de `index.html`. Así la app instalada en el inicio se actualiza sola.
