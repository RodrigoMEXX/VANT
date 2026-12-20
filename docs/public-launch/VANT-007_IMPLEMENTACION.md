# VANT-007 · Implementación y validación
## Alcance del candidato
Solo datos sintéticos. No conectar producción ni guardar secretos o paquetes en GitHub.
1. Corte fuera de línea: el proceso de captura y el de entrega son separados. El exportador solo puede leer un paquete age ya sellado; la cuenta de entrega nunca monta el volumen de la API. No se presenta un corte en vivo como consistente.
2. Operaciones: Actions manual, Staging únicamente y horario de 12h documentado pero inactivo. Subir cifrado a un directorio privado de QA y volver a leer el objeto antes de publicar el recibo; no subir artefactos de GitHub.
3. Monitor: ejecución independiente, permiso de solo lectura, validación de recibos y estados 18 h / 24 h. Retención a 7 días dirigida por recibos verificados; planificación separada, no purga general.
4. Recuperación: el restaurador existente verifica integridad y permanece en cuarentena. El simulacro previo se reutiliza; solo probar las nuevas piezas.

## Evidencia nueva
- Cinco pruebas dirigidas del nuevo código: exportación con credencial y rechazo sin ella, ruta y destino restringidos a QA, avisos a 18/24 h, dos cortes distintos protegidos por retención y verificación de identidad/padre antes de mover un objeto. Sin repetir la suite aprobada.
- Ensayo local aislado: partiendo de la fixture aprobada, el exportador selló 9,184 B, el cliente verificó el SHA-256 anunciado y el restaurador recuperó 14 archivos en cuarentena. 1.20 s, incluido arranque local. No es una medición de Railway ni del RTO completo.
- La prueba anterior de Drive sigue siendo la evidencia de ida y vuelta del conector. El nuevo cliente rclone y sus recibos aún no están homologados con OAuth de QA real.
- Railway Staging: health 200; ruta de exportación 404 sin token; **no se instaló ni se validó ahí el nuevo exportador**. No hay ruta con credenciales ni despliegue validado.
- El exportador de este PR no concede acceso de Railway, no corre comandos enviados por el cliente ni monta el volumen activo. Enlaza solo a loopback, acepta una copia sintética y entrega un solo objeto sellado con una credencial expirable. La conexión HTTPS requiere una ruta aislada de Staging que dirija el path exacto a `/export`, no a producción. Construir y publicar esa ruta exige demostrar separación de red, límites de ejecución, evitar cache/registro de credencial y verificar costo disponible. No hay captura automática de un volumen activo: debe diseñarse y revisarse una barrera completa de escrituras o un mecanismo equivalente antes de una eventual habilitación real.
- El workflow en operaciones tiene solo `workflow_dispatch`, en la rama por defecto, y el job se salta sin `QA_BACKUP_ENABLED=true`. El cron propuesto sigue comentado. No usa artifacts ni cache. La comprobación SHA del ciphertext no sustituye la verificación del manifiesto y la autenticación de age durante restauración.
- El monitor separado usa inventario privado, recibos corroborados por nombre/tamaño, alertas por cambio de estado y un archivo de estado persistente. No prueba que el medio no se corrompa a futuro; se necesita un muestreo de readback/restauración independiente. Ejecutarlo cada 15 min en un ejecutor independiente y vigilar también su propio estado; todavía no hay infraestructura ni webhook activo. No publicar IDs, tamaños ni objetos en alertas.
- Retención: `monitor_drive.py retention-plan` lista únicamente IDs de copias verificadas de más de 7 días, con al menos dos cortes distintos protegidos y un corte menor de 18 h. El comando opcional `retention_drive.py` vuelve a calcular elegibilidad, coteja ID, carpeta, nombre y tipo y exige una actualización condicional para mover un solo objeto a la papelera. Si Drive no ofrece ETag o no se ha validado ese comportamiento, usar el plan y revisar el ID en la interfaz de Drive; no se validó el borrado remoto. No hay borrado automático, ni vaciado global, ni permiso de eliminación en el monitor. Contabilizar la papelera hasta liberar espacio conforme a la política aprobada.

## Proyecciones para 100 atletas
Supuesto conservador: tamaño final del archivo cercano al de datos de los atletas, sin deducir compresión, sin base fija, reintentos ni papelera. GB decimales; 60–62 cortes al mes y 14 en siete días. El tráfico considerado es una descarga desde Railway por corte, no subida ni readback de Drive.

| MB por atleta | Por corte | Drive: 14 copias | Drive: +1 en tránsito | Egreso Railway/mes | Uso Railway a USD 0.05/GB |
|--:|--:|--:|--:|--:|--:|
|5|0.50 GB|7 GB|7.5 GB|30–31 GB|USD 1.50–1.55|
|10|1.00 GB|14 GB|15 GB|60–62 GB|USD 3.00–3.10|
|20|2.00 GB|28 GB|30 GB|120–124 GB|USD 6.00–6.20|

Son estimaciones, no cargos observados. Drive comparte su capacidad con Gmail y Fotos; 10 MB/atleta no deja margen incluso con 15 GB libres, y 20 MB/atleta no cabe. Para 5 MB/atleta comprobar espacio adicional para datos fijos, papelera y reintentos; si no cabe o se agota el crédito, no activar. El runtime y el almacenamiento temporal de Railway también se miden antes de aprobar. El límite intencional de este candidato es 25 MB sintéticos; no se puede extrapolar su velocidad ni usarlo tal cual para los escenarios reales. Con plazos estimados de 5–10 min/corte serían 300–620 min de Actions; debe comprobarse el remanente y establecer el límite de gasto antes de cualquier agenda. Fuentes: [Railway](https://docs.railway.com/pricing/plans), [GitHub](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [Drive](https://support.google.com/googleone/answer/9312312).

## Lo que falta antes de activar
1. Completar y verificar acceso HTTPS solo Staging para el exportador QA, sin usar el volumen real. Configurar un token QA, efímero y específico; instalarlo únicamente en Staging y como `QA_EXPORT_TOKEN` en el repositorio de operaciones.
2. Consentir el cliente OAuth de escritura `drive.file` para una carpeta QA privada creada/seleccionada por esa misma aplicación. Guardar configuración de rclone en `QA_DRIVE_RCLONE_CONFIG` y el ID de carpeta en `QA_DRIVE_FOLDER_ID`. Monitor con otra credencial de lectura; `drive.readonly` es de alcance amplio en toda la cuenta Google: **no autorizarlo en la cuenta personal del operador**. Usar una identidad QA de lectura sin documentos ajenos, con autorización de acceso solo a dicha carpeta, o cambiar el adaptador por una API OAuth restringida. La credencial del webhook y su destinatario deben quedar fuera del repositorio. No compartir secretos en chat.
3. Custodiar la identidad privada age y, cuando corresponda, la clave operativa HealthSync fuera de GitHub, Drive y Railway. Solo la clave pública de cifrado va al exportador. La custodia QA no sustituye la real.
4. Rehearsal en Staging: corte sintético, ejecución manual, fallo de transferencia/no recibo, alertas 18/24 h, retención por ID sin eliminar la copia válida, descarga desde equipo distinto, verificación del SHA, restauración aislada y bloqueo de accesos sin estado posterior demostrado. Volver a verificar el presupuesto y el cron; la activación definitiva requiere otro OK.
5. Los objetivos de 24 h/4 h no están demostrados. Sobre 45 min de descarga, 0.5/1/2 GB requieren al menos 1.5/3.0/6.0 Mbps sostenidos sin sobrecarga. Medir acceso al segundo equipo, transferencia, restauración completa y reconciliación. Si no se puede comprobar una revocación o preservar datos posteriores, no reabrir; mantener el backup posterior o los registros de reconciliación como fuente independiente.

El runbook de emergencia sigue en [Respaldo Drive](VANT-007_RESPALDO_DRIVE.md). El repositorio privado de operaciones es `RodrigoMEXX/vant-ops`.

Configuración QA actual: [OAuth, custodia y monitor sin Drive](VANT-007_QA_OAUTH.md).
