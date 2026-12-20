# VANT-007 | Segunda copia de recuperación bajo custodia del dueño

**Estado al 20 de diciembre de 2026:** Rodrigo confirma que guardó una segunda copia cifrada de la llave de **QA** en su iPhone. El custodio confirmó que en su Mac actual montó la copia recibida del iPhone **sin usar la imagen original**, el SHA-256 del paquete sintético coincidió y Terminal mostró **«Descifrado QA correcto»**. Custodia secundaria de QA **funcional, validada en el Mac actual**. De custodia, solo queda pendiente repetir la recuperación con el Mac original no disponible, utilizando un equipo de confianza distinto y sin depender de su llavero. Esto no acredita custodia de una futura llave de producción.

## Prueba pendiente: recuperación ante pérdida total del Mac

1. Prepara **otro Mac de confianza**, sin acceso a la imagen original, con `age` instalado y una carpeta local no sincronizada. Deja el Mac original apagado y no uses sus archivos ni su llavero. Debes poder obtener la contraseña de la imagen sin el Mac original y sin guardarla junto con la copia cifrada. Si no tienes un segundo equipo, puedes probar la copia en el Mac actual con el original sin montar y sin seleccionarlo, pero eso no acredita recuperación ante pérdida del equipo.
2. En el iPhone abre **Archivos → Explorar**. Si está en **En mi iPhone**, confirma que aparece con la conexión desactivada; si solo aparece en una ubicación de nube, no cuentes la copia como independiente de esa cuenta. Reactiva Wi-Fi y Bluetooth para AirDrop. Mantén pulsado el archivo cifrado `VANT-007-QA-Llave.dmg`, elige **Compartir → AirDrop** y envíalo al otro Mac. No envíes el archivo privado `.agekey` ni la contraseña.
3. En el otro Mac, mueve la imagen recibida a la carpeta local. Ábrela en Finder en modo normal (no el archivo del Mac original), introduce tú la contraseña y no selecciones guardarla en el llavero. No abras la llave privada ni la copies fuera de la imagen. Si tienes una copia local del paquete sintético cifrado, úsala; si no, descárgalo del Drive privado de QA: `vant007-qa-20261220T065640Z-099ef34a83923b613de5dc3d67d0078d.tar.gz.age`. Si el acceso a Drive requiere el Mac original, registra esa dependencia o usa un ejemplar cifrado verificado que puedas obtener por separado.
4. En Terminal, sustituye las rutas de ejemplo por las reales (puedes arrastrar el archivo cifrado desde Finder para insertar su ruta). Comprueba el hash antes de descifrar. Si no coincide, detente: no es el paquete esperado.

   ```sh
   shasum -a 256 "/ruta/al/paquete.age"
   ```

   Debe coincidir con `21b2d96d9ae55269f4a6d8508bf9817209d0f36668fa5fac6bb003d3fe8a9dc4`. Si coincide, ejecuta:

   ```sh
   age -d -i "/Volumes/VANT-007-QA-Llave/vant007-qa.agekey" "/ruta/al/paquete.age" >/dev/null && echo "Descifrado QA correcto"
   ```

   Ajusta el nombre del volumen si Finder le añadió un sufijo. El comando comprueba que la copia permite descifrar el paquete completo sin guardar el resultado en disco. No es una nueva prueba de restauración de la aplicación.
5. Expulsa la imagen y retira la copia de trabajo cifrada del equipo alterno según corresponda, sin borrar las copias de custodia. Registra solo fecha, equipo alterno, tiempo, coincidencia de hash, resultado de descifrado y confirmación de que no usaste el Mac original. No compartas claves, contraseñas, capturas del volumen ni rutas privadas. Si algo falla, registra el paso, conserva las copias y mantén pendiente la prueba.

Para producción, usa una identidad distinta y valida de nuevo su custodia antes de activar. La llave nunca se comparte por chat, correo, GitHub, Railway ni Drive.

Referencias: [Utilidad de Discos de Apple](https://support.apple.com/es-mx/guide/disk-utility/dskutl11888/mac) y [age](https://github.com/FiloSottile/age).
