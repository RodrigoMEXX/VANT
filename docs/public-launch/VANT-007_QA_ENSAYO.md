# VANT-007 | Ensayo manual de QA
Fecha: 20 de diciembre de 2026. PR #14. Solo Staging y datos sintéticos.

## Evidencia
- Railway: entorno `vant-002-staging`, Web y API con último despliegue SUCCESS. Web y `GET /api/health` devolvieron 200 tras un 502 transitorio; `GET /api/ops/vant007/export` devolvió 404 sin credencial. No hay un despliegue autorizado del exportador identificado en la revisión de los dos servicios. Un 404 anónimo no demuestra que la ruta exista ni acredita sus permisos.
- Drive: preflight real aprobado. Cliente OAuth dedicado, alcance activo exactamente `drive.file`, carpeta QA privada y accesible solo a su propietario; Google denegó el control externo sintético. No se publicó un respaldo nuevo.
- Monitor: lectura real del recibo con la identidad exclusiva; recibo vacío = crítico. Simulación sin envíos: 17:59:59 normal, 18:00 aviso, 23:59:59 aviso y 24:00 crítico. Se reutiliza evidencia anterior de GitHub: identidad de solo lectura para el repositorio de recibos, sin acceso a operaciones y sin OAuth Drive, credenciales Railway o del exportador. Negativa end-to-end contra el exportador de Staging pendiente.
- La llave QA reside en la imagen local cifrada; cifrado y descifrado de prueba aprobados, volumen expulsado. Se reutiliza también la restauración local anterior de 14 archivos. No se pidió desbloquear la imagen todavía.

## Dictamen
**QA integrado abierto.** No se midieron tiempo de recuperación total, CPU, RAM ni tráfico del exportador en Railway. No sustituirlos con los resultados locales. Para continuar, publicar el exportador autenticado solo en Staging, en un contexto sin montajes de datos ni credenciales de producción, y comprobar rollback, destino TLS exacto y costo antes de la primera transferencia. El exportador actual liga loopback y la operación de Drive fija la URL de Staging; no apuntar a un host distinto ni aflojar las validaciones para simular éxito. Probar rutas, token correcto, ausente y vencido, ausencia de cache y el acceso del monitor; luego verificar respaldo, recuentos y cuarentena.

**Cierre operativo abierto.** No se activó programación, no se habilitaron correos, no se usaron datos reales, no se modificó producción y no se fusionó. RPO/RTO y costo con volumen representativo no demostrados. Falta canal de alertas confirmado y custodia independiente de la Mac antes de operar con datos reales.
