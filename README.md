# CARC · Calendario de tareas

App web para organizar las tareas del día a día. Funciona en la compu, el celular y el iPad,
en modo oscuro y todo en español. No necesita instalar nada: es HTML, CSS y JavaScript puro.

## Qué se puede hacer

- Ver el calendario **por día, por semana o por mes**.
- **Agregar, editar y borrar** tareas con título, fecha, hora, duración, prioridad (alta, media, baja), categoría y notas.
- **Marcar tareas como hechas** (tocando el círculo), con una pequeña animación.
- **Arrastrar tareas** para cambiarlas de hora (vista día) o de día (vistas semana y mes).
  - En la compu: hacé clic y arrastrá.
  - En el celular o iPad: **mantené apretada la tarea medio segundo** y después arrastrala.
- **Categorías con colores** (Colegio, Deporte, Personal, Hogar, Amigos). Se editan con el botón de la etiqueta 🏷.
- En la vista día: **cuántas tareas te quedan** y una **barra de progreso**.
- Al borrar o mover una tarea aparece un botón **Deshacer**.
- Todo se guarda en el navegador (`localStorage`), así que no se pierde al cerrar la página.

Atajos de teclado (en la compu): `←` `→` moverse, `T` hoy, `D` / `S` / `M` cambiar de vista, `N` nueva tarea.

## Cómo está organizado el código

```
index.html          La página: cabecera, botón +, y los formularios (diálogos)
icono.svg           Ícono de la pestaña
css/estilos.css     Todos los estilos (colores en :root, arriba de todo)
js/fechas.js        Ayudas para fechas y horas (formato en español, sumar días, etc.)
js/almacen.js       Los datos: tareas y categorías, y cómo se guardan en localStorage
js/vistas.js        Arma el HTML de las vistas Día, Semana y Mes
js/arrastre.js      Arrastrar y soltar con mouse o con el dedo
js/formulario.js    Formulario de tareas y editor de categorías
js/app.js           El "cerebro": qué vista y fecha se muestran, botones, clics y teclas
```

La idea es simple: **los datos viven en `almacen.js`**. Cada vez que algo cambia,
`app.js` llama a `render()`, que le pide a `vistas.js` el HTML de la vista actual y lo pone
en la página. Los archivos se cargan en orden en `index.html` porque cada uno usa los anteriores.

## Probarla en la compu

Abrí `index.html` con doble clic en el navegador. Listo.

## Publicarla gratis con GitHub Pages

1. Entrá al repositorio en GitHub → **Settings** → **Pages** (menú de la izquierda).
2. En **Build and deployment → Source** elegí **Deploy from a branch**.
3. En **Branch** elegí la rama (por ejemplo `main`) y la carpeta **`/ (root)`**. Tocá **Save**.
4. Esperá uno o dos minutos. Arriba aparece la dirección, algo como
   `https://TU-USUARIO.github.io/CARC/`.

En el celular abrí esa dirección. Para tenerla como una app:
- **iPhone / iPad (Safari):** botón Compartir → **Agregar a pantalla de inicio**.
- **Android (Chrome):** menú ⋮ → **Agregar a la pantalla principal**.

> Las tareas se guardan en cada navegador por separado: las del celular no se ven en la compu.
