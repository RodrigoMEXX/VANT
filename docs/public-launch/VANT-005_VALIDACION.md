# VANT-005 · Validación de roles, privacidad y salud

## Dictamen de aceptación técnica

VANT-005 quedó técnicamente aceptado para el candidato `31809c52` e integrado solo en `codex/vant-public-launch` mediante el [PR #8](https://github.com/RodrigoMEXX/VANT/pull/8), commit [`8a9ea6a6`](https://github.com/RodrigoMEXX/VANT/commit/8a9ea6a627004f36ce4362ddd2ee10c801159a02). La validación cubrió B-02 (aislamiento y revocación) y la parte técnica de B-05 (exportación, adjuntos, ZIP de cuenta restringida y baja). **B-05 operativo sigue abierto**: VANT-011 bloquea el lanzamiento público hasta configurar `VANT_SUPPORT_EMAIL` con el correo oficial de privacidad y verificar el canal. Sin despliegue a `pilot` ni producción.

La comprobación del ZIP restringido fue una prueba de integración con una cuenta sintética; no una descarga manual de esa variante en Safari iOS.

## Protocolo de validación

Base `a2aa30ba4875f443ab2c8afc1a6eae5c1947c974`. Ejecutar con cuentas y datos sintéticos en una copia local aislada o en Staging. Registrar SHA de web/API, banderas activas sin secretos, dispositivo, resultado y evidencia por paso. El protocolo se conserva como referencia; el dictamen anterior fija el estado actual.

| Datos | Exportación y eliminación | Retención y verificación operativa |
|---|---|---|
| Cuenta, credenciales, derechos, rutinas, historial y compartición | JSON del titular y exportación separada del registro de compartición. La baja revoca sesiones, elimina datos activos y registra el estado de cada almacén. El servidor reintenta los pendientes al arrancar y cada minuto. | Los registros de auditoría y copias tienen sus propios ciclos. Revisar configuración efectiva. El registro de compartición usa 365 días por defecto y el de auditoría 90 días cuando está habilitado. |
| Adjuntos | El JSON lista referencias y disponibilidad en el almacén propio. La copia ZIP de Ajustes incluye adjuntos recuperables vinculados a su copia local y avisa si faltan archivos. | La entrega de binarios a cuentas restringidas, adjuntos sin referencia y copias fuera del servidor activo requieren una vía operativa aceptada. No afirmar que un JSON es un archivo completo. |
| Salud, Readiness y wearables | HealthSync aporta registros retenidos y vínculos, y Readiness sus snapshots exportables. HealthSync distingue desconexión y borrado. La baja elimina la cola y los enlaces de reloj en el servidor. | HealthSync conserva recibos por 45 días, aplica 90 días a muestras frecuentes y 180 días a marcas de borrado. La exportación gestionada no incluye todos esos metadatos internos ni datos de origen ya vencidos. Confirmar configuración, copias del proveedor y alcance del reloj real. |
| Respaldos y atención | Verificar que los respaldos inmediatos de cuentas y organización reflejen la revocación. La atención configurada usa `VANT_SUPPORT_EMAIL`. Escalar una baja pendiente mediante el identificador de cuenta y la traza, sin reenviar datos de salud. | Confirmar propietario, canal efectivo, plazos de atención y ventanas de backups externos. VANT-007 debe ensayar restauración y conciliación de bajas y revocaciones posteriores al respaldo, antes de reabrir acceso. |

## B-02 en iPhone y computadora

1. Abrir la PWA de iPhone con Atleta A y la de escritorio con Coach 1. Repetir con Atleta B y Coach 2 en perfiles separados, con Owner y una ventana anónima. Verificar la separación también en las respuestas del servidor.
2. Owner autoriza y acredita las parejas. A y B leen y aceptan sus consentimientos. Cada coach asigna un programa a su atleta. Los atletas registran una ejecución y verifican su historial. Comprobar que las respuestas del coach se limitan a los datos de entrenamiento consentidos.
3. Con la ficha abierta en escritorio, retirar el consentimiento de A en iPhone. Verificar el corte en la API y el vaciado de la ficha al revalidar. B conserva su acceso. Antes de aceptar un nuevo consentimiento, el coach reasignado no debe ver datos de A. A conserva lo que registró.
4. Retirar un derecho Premium en Owner y comprobar las operaciones nuevas y el historial propio conforme a VANT-002. Repetir en iPhone y computadora tras recargar.

## B-05 en iPhone y computadora

1. Sembrar marcadores distintos de entrenamiento, adjuntos y salud en ambas cuentas. Descargar JSON y ZIP, comprobar la procedencia de cada archivo y registrar ausencias. Usar un reloj de prueba si el canal está habilitado.
2. Desconectar HealthSync y comprobar que el histórico permanece y que cesa el ingreso. Confirmar la eliminación selectiva y luego la baja de A en un segundo ensayo. Revisar la respuesta por almacén, la expiración de sesiones y los enlaces de reloj, y comprobar que B conserva sus registros.
3. Comparar con la regresión local de fallo de almacén y reinicio. Revisar el canal de soporte y la política de retención real con el responsable. Registrar cualquier limitación pendiente de aceptación.
