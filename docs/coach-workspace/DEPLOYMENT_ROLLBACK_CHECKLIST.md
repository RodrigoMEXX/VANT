# VANT · Checklist de despliegue y rollback del piloto

Procedimiento para una intervención autorizada posterior. Ejecutar primero en un entorno separado con perfiles sintéticos. Confirmar la decisión con el responsable del piloto antes de abrir el acceso.

## Preparación y respaldo

- [ ] Registrar las referencias exactas de las imágenes o despliegues web y API que están activos y elegir un par compatible para volver a 2D. Confirmar que Railway aún conserva ambos despliegues dentro de su retención. [Acciones de despliegue de Railway](https://docs.railway.com/deployments/deployment-actions)
- [ ] Confirmar proyecto, entorno, región, servicio API, ruta del volumen, `DATA_DIR`, permisos de escritura, espacio disponible y referencias de configuración. Verificar `PORT`, backend de nginx, host/origen y RP ID a partir de la configuración autorizada. Registrar nombres de variables y referencias, sin copiar secretos al ZIP.
- [ ] Acordar ventana y responsables. Coordinar una pausa de escrituras durante la instantánea de referencia si hay actividad, apuntar hora y delimitar los datos que se incorporarían después.
- [ ] Crear un respaldo manual del volumen API del piloto, comprobar que figure como disponible, registrar hora y referencia y comprobar límites de capacidad y retención. Railway restaura respaldos en el mismo proyecto y entorno de origen. Probar primero con el volumen sintético creado en el entorno de ensayo. [Respaldos de Railway](https://docs.railway.com/volumes/backups)
- [ ] Si se requiere una copia independiente, generar un respaldo completo y protegido de `DATA_DIR` de forma consistente, incluidos estado, usuarios, claves y archivos del servicio. Verificar integridad y lectura, y guardar bajo control de acceso. Ensayar la extracción en un directorio vacío y arrancar la API contra esa copia. La copia de respaldo real queda separada del ZIP de revisión. [Procedimiento del repositorio](../SELF_HOSTING.md#6-backups)

## Comprobaciones del candidato

- [ ] Construir las imágenes con los contextos del repositorio y la configuración de Railway del piloto. Ejecutar las pruebas en el runtime de las imágenes y revisar los logs de arranque, la ruta `/api/health` y la respuesta del proxy.
- [ ] Mantener el modo y alcance de entrenadores vigentes. Verificar que los perfiles de ensayo sólo acceden a los atletas y categorías autorizados.
- [ ] Con dos perfiles sintéticos, asignar una sesión, completar series, confirmar y luego corregir un RPE global, comprobar que se guarda una sola ejecución, revisar calendario, adherencia y dosis, y verificar 30 min × 6 = 180 UA. Probar cero, omisión, historial anterior, reintento offline, dos sesiones el mismo día y pérdida de grants.
- [ ] Comprobar los dispositivos previstos y el contraste en ambos temas. Verificar el selector por serie y el selector global por separado.
- [ ] Después de un despliegue autorizado, comparar salud y sincronización con el punto de partida. Detener el piloto ante fallos de arranque, duplicados de sesiones, escrituras perdidas, acceso cruzado o indisponibilidad del flujo principal.

## Rollback

1. Ante un fallo de interfaz, recuperar el despliegue web de 2D conservando API, configuración y volumen. Si el fallo también afecta a la API, recuperar el par web/API de referencia, sin cambiar el montaje. Tras el arranque comprobar salud, historial, identificadores de ocurrencia y valoraciones ya registradas. [Rollback de Railway](https://docs.railway.com/deployments/deployment-actions)
2. Si el volumen está dañado o se montó uno incorrecto, detener escrituras y preservar el volumen actual. Confirmar la referencia y el alcance temporal antes de restaurar. En Railway la recuperación de un respaldo monta un volumen nuevo y conserva el anterior desmontado. Revisar el cambio antes de aplicarlo. Las escrituras entre la instantánea y el incidente requieren reconciliación antes de reabrir. [Restauración de Railway](https://docs.railway.com/volumes/backups)
3. Validar acceso, continuidad del historial y métricas con los perfiles piloto, revisar la hora de la última escritura conservada y registrar el resultado. Reabrir sólo cuando el responsable confirme que el servicio y los datos esperados están disponibles.
