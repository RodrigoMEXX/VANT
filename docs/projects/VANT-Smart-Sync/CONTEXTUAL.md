# Modal contextual de VANT Smart Sync

## Alcance

La rama `codex/vant-smart-sync-contextual` parte de `8cbeaddb`, la revisión local de `origin/pilot` que ya invoca el wrapper v2.1. La prueba física reportada cubrió la apertura de Atajos y la solicitud de permisos. El candidato conserva la URL `shortcuts://run-shortcut?name=VANT-AutoSync-wrapper-v21`. La instalación inicial del motor y del wrapper conserva el flujo existente. El candidato no requiere automatizaciones personales, archivos configurados por el atleta ni edición de atajos.

- La primera apertura útil entre las 06:00 y las 12:00 en la zona de Readiness comprueba Apple Salud desde cualquier pantalla elegible. Para sueño o recuperación, usa las métricas observadas en los 14 días consultados como evidencia de que el dispositivo normalmente las entrega. Si hay sueño manual para el día, comprueba recuperación cuando corresponda. Una consulta incompleta o fallida no abre el aviso.
- Al guardar en vivo, VANT da 10 segundos a la recepción antes de ofrecer la sincronización. El objetivo se conserva al cerrar el resumen durante esa comprobación. Un resultado de otro entrenamiento no satisface el objetivo. Si existe un vínculo sin estadísticas adicionales, se ofrece sincronizar cuando hay evidencia reciente de que el origen entrega esas estadísticas en sesiones comparables. Las coincidencias ambiguas se dejan para Historial.
- El modal usa el diálogo nativo con fondo inerte, bloqueo del gesto de retroceso de VANT y dos acciones. El rechazo se guarda localmente por cuenta, servidor y fecha o ID de entrenamiento. También se guarda la decisión de sincronizar para que el mismo contexto no reabra el aviso después del retorno. La acción manual sigue disponible en VANT.
- Cada toque válido abre el wrapper una vez. El intervalo de 30 segundos se conserva al navegar o remontar el componente en la sesión de navegación. Las comprobaciones se reanudan al volver a VANT y distinguen el registro esperado de cualquier otro lote recibido.
- `VANT_SMART_SYNC=1` requiere exactamente un ID en `VANT_SMART_SYNC_OWNERS`. Las variables de producción se conservan. La rama previa con cambios de ingestión queda fuera de esta revisión basada en el wrapper validado.

## Retorno a iOS

Apple permite que Atajos abra una URL mediante `x-callback-url`, con destinos distintos al finalizar, cancelar o fallar. El resultado de la acción puede agregarse como parámetro de URL. Un callback HTTPS requiere comprobar físicamente cuál superficie abre iOS, en especial Safari frente a VANT instalada en Inicio. El cierre del atajo tampoco confirma que el registro llegó al servidor. El candidato conserva el enlace que pasó la prueba física y verifica recepción mediante visibilidad, foco y restauración de página al volver. [Guía oficial de Atajos](https://support.apple.com/guide/shortcuts/apdcd7f20a6f/ios)

Queda pendiente probar el modal nuevo en la PWA instalada y Safari con el wrapper existente. Comprueba el retorno luego de aceptar, cancelar o perder red, qué solicitudes de permiso vuelven a aparecer y si llega la métrica esperada. Incluye dos entrenamientos el mismo día, sueño ya recibido, recuperación parcial y cierre del resumen durante el periodo de comprobación. Mantén el piloto en una sola cuenta y conserva la referencia a la revisión anterior para reversión.

## Verificación local

- 31 pruebas focalizadas de Smart Sync y navegación por gesto. La regresión de doble toque comprueba que el segundo toque no cancela la verificación del primero.
- 113 pruebas de frontend en 16 suites. Cobertura de Readiness, onboarding, integración Apple Salud, navegación, guardado, compartir y conciliación de entrenamientos.
- 11 pruebas de API con `node --test test/{healthsync,server-readiness,openapi-routes}.test.js`. La cuenta incluida recibe Smart Sync y las demás conservan su acceso normal al servicio.
- Build de Vite completo, con advertencias de imports dinámicos y tamaño de chunks. El despliegue y la prueba física del modal nuevo quedan pendientes.
