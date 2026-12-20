# VANT-007 | Segunda copia de recuperación bajo custodia del dueño

Aplica a la llave de **QA**, no a una futura llave de producción. El custodio nunca comparte contraseña, archivo privado ni material de recuperación en GitHub, Railway, Drive, chat o correo. No necesita comprar nada: puede usar un segundo Mac que ya controle y que no sincronice la carpeta receptora, o un medio externo cifrado si luego dispone de uno. Si no existe destino independiente, mantener este requisito abierto.

1. Confirma que la imagen original esté **expulsada**. En Finder, pulsa ⌘⇧G y abre `~/.config/vant007-key-custody`. Copia el archivo cifrado completo `VANT-007-QA-Llave.dmg`, no el archivo `.agekey` dentro del volumen. Envíalo directamente al segundo Mac por AirDrop o cópialo al medio externo. No copies a Escritorio/Documentos si sincronizan a nube.
2. En el equipo alterno comprueba que macOS pide tu contraseña para montar la copia. No selecciones guardarla en el llavero para esta prueba. Conserva la contraseña de desbloqueo en un lugar separado del archivo, bajo tu control.
3. En ese equipo, descarga desde la carpeta privada QA el respaldo sintético del ensayo (`vant007-qa-20261220T065640Z-099ef34a83923b613de5dc3d67d0078d.tar.gz.age`). Comprueba con `shasum -a 256 ARCHIVO.age` que coincide con `21b2d96d9ae55269f4a6d8508bf9817209d0f36668fa5fac6bb003d3fe8a9dc4`.
4. Con age instalado, ejecuta `age -d -i "/Volumes/VANT-007-QA-Llave/vant007-qa.agekey" "ARCHIVO.age" >/dev/null && echo "Descifrado QA correcto"`, cambiando ARCHIVO por la ruta descargada y el volumen si macOS le añadió un sufijo. No abras el archivo privado ni muestres su contenido. Expulsa la imagen y registra únicamente fecha, dispositivo y resultado. No modifiques la imagen original para comprobar independencia.
5. Para producción, usa una identidad distinta. Antes de activar, confirma que la custodia alterna también funciona sin la Mac original y que puedes conseguir un respaldo reciente y reconcilable.

Referencias: [Utilidad de Discos de Apple](https://support.apple.com/es-mx/guide/disk-utility/dskutl11888/mac) y [age](https://github.com/FiloSottile/age).
