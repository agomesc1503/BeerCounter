<p align="center">
  <img src="public/icons/icon-192.png" width="120" alt="Logo de BeerCounter: una chapa dorada con un +">
</p>

# BeerCounter

Contador de cervezas para grupos de amigos. Entráis en una sala, cada uno pulsa **+** con cada cerveza y el marcador os enseña a todos cómo va la noche.

**Web:** https://beercounter.pages.dev

## Qué hace

- **Salas con nombre y contraseña.** Sin correo ni registro. Cualquiera puede crear una, de 2 a 30 personas.
- **Suma por cantidad.** 200, 330, 500 o 1000 ml, o la medida que escribas (de 50 a 3000 ml).
- **Marcador del grupo** con cervezas y ml de cada persona.
- **Periodos:** noche, semana, mes, año y siempre. La noche va de 12:00 a 12:00, así que una cerveza a las 2 de la mañana cuenta para la noche anterior.
- **Deshacer:** puedes quitar tu última cerveza de la noche.
- **Recuperar tu sitio:** si cambias de móvil, entra en la sala y elige tu nombre, aunque esté completa. El móvil antiguo queda fuera y el grupo ve un aviso.
- **Se instala como app** y se actualiza sola al volver a ella.

## Ponerla en el móvil

- **iPhone (Safari):** Compartir → «Añadir a pantalla de inicio».
- **Android (Chrome):** menú ⋮ → «Añadir a pantalla de inicio» o «Instalar aplicación».

### Botón rápido

Suma una cerveza desde la pantalla de inicio. Las instrucciones completas están en la app: toca «X de X» y después «Botón rápido».

- **iPhone:** un atajo de la app Atajos con tu enlace personal. No compartas ese enlace: quien lo tenga puede sumarte cervezas.
- **Android:** mantén pulsado el icono de BeerCounter y elige la cantidad.

## Cómo está hecho

HTML, CSS y JavaScript sin frameworks ni compilación. Todo está en Cloudflare: la web en Pages, el servidor en Pages Functions y los datos en D1 (SQLite).

| Archivo | Qué es |
| --- | --- |
| `public/index.html` | Toda la interfaz |
| `public/manifest.webmanifest`, `public/icons/` | Instalación como app, atajos de Android e iconos |
| `functions/api/[accion].js` | Servidor: crear sala, entrar, sumar, quitar, marcador… |
| `functions/r/[clave].js` | Botón rápido: `POST /r/<clave>?ml=330` |
| `schema.sql` | Tablas de la base de datos |

### Publicar cambios

Cada push a `main` se publica solo en Cloudflare Pages. Si cambia `schema.sql`, hay que ejecutar el cambio a mano en la consola de D1.

### Montar tu propia copia

1. En Cloudflare, crea una base de datos D1 y ejecuta `schema.sql` en su consola.
2. Crea un proyecto de Pages conectado al repositorio, sin comando de compilación y con `public` como carpeta de salida.
3. En los ajustes del proyecto, añade un enlace (*binding*) de D1 llamado `DB` que apunte a esa base de datos.
4. Vuelve a desplegar para que el enlace se aplique.

## Privacidad

- La contraseña no se envía ni se guarda. El navegador calcula con ella y el nombre de la sala una huella (PBKDF2), y esa huella identifica la sala.
- Se guardan los nombres que escribe cada uno, la cantidad y la hora de cada cerveza, y una clave aleatoria por dispositivo.
- Quien sepa el nombre y la contraseña de la sala puede entrar y ocupar el sitio de otra persona, así que compartidlos solo con el grupo.
- La contraseña no se puede recuperar: si la olvidáis, no hay forma de volver a entrar desde un móvil nuevo.

## Licencia

[MIT](LICENSE). Puedes usar, modificar y compartir el código si mantienes el aviso de copyright.
