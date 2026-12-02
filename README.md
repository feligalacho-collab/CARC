# CARC Noticias

Canal de noticias personalizado: una lista que se ordena sola según tus gustos
y se va actualizando a lo largo del día. Funciona en la compu, el celular y el iPad,
en modo oscuro y todo en español.

👉 **Abrila acá:** https://feligalacho-collab.github.io/CARC/

## Cómo funciona

1. **Encuesta inicial.** La primera vez te pregunta qué temas te gustan (Fútbol, Economía,
   Tecnología, Música, Videojuegos…) y cuánto te interesa cada uno.
2. **"Para vos".** Las noticias se ordenan con un algoritmo:
   `cuánto te gusta el género × qué tan nueva es la noticia`.
   Una noticia pierde la mitad de su puntaje cada 6 horas, y los géneros se mezclan
   para que no sea todo del mismo tema.
3. **"Último momento".** Todas las noticias, de la más nueva a la más vieja.
4. **Aprende con el uso.**
   - Abrir una noticia → ese género sube un poco.
   - 👍 *Más de esto* → sube más.
   - 👎 *No me interesa* → la noticia desaparece y ese género baja.
   - En **Mis gustos** (botón de arriba a la derecha) ves lo que aprendió, rehacés la encuesta
     o empezás de cero.
5. **Se actualiza sola.** Un robot de GitHub busca noticias nuevas **cada 20 minutos** en
   Google Noticias, Olé, Ámbito, BBC Mundo y Xataka. La app se fija cada 3 minutos si hay
   noticias nuevas y te las marca en rojo.

Tus gustos se guardan en tu navegador (`localStorage`). Cada dispositivo aprende por separado.

## Cómo está organizado el código

```
index.html                     La página: cabecera, pestañas, filtros y diálogos
css/estilos.css                Todos los estilos (colores en :root, arriba de todo)
js/config.js                   Ajustes: de dónde leer las noticias, cada cuánto actualizar
js/generos.js                  La lista de géneros (nombre, emoji y color)
js/perfil.js                   Tus gustos y lo que el algoritmo va aprendiendo
js/algoritmo.js                Cómo se ordenan las noticias en "Para vos"
js/vistas.js                   Arma el HTML de la lista de noticias
js/encuesta.js                 La encuesta de gustos
js/app.js                      El "cerebro": descarga noticias, botones y actualizaciones
scripts/actualizar-noticias.mjs El robot que junta las noticias de los diarios
.github/workflows/noticias.yml Le dice a GitHub que corra el robot cada 20 minutos
datos/noticias.json            Las noticias que juntó el robot (se actualiza solo)
```

## Cosas para saber

- **Agregar o cambiar diarios:** se edita la lista `FUENTES` en `scripts/actualizar-noticias.mjs`.
- **Actualizar ya mismo:** en GitHub, pestaña **Actions** → **Actualizar noticias** → **Run workflow**.
- GitHub a veces demora los robots programados unos minutos, sobre todo en horas pico.
- Si el repositorio pasa **60 días sin ningún cambio**, GitHub pausa el robot.
  Se vuelve a activar desde la pestaña **Actions**.
