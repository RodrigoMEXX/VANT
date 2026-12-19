# VANT-004 · Auditoría del P0 de persistencia

Corte 19 de diciembre de 2026. Base de lanzamiento `5b8c18aec`; prueba sintética conservada en `frontend/src/store/useStore.quota.test.jsx`. No se han escrito cuentas ni datos de producción o staging.

## Causa y ciclo

- Cada edición pasa por `update` y `persist`: se intenta escribir el estado completo en `gym_state_v1`. Si la escritura falla, se conserva el estado nuevo en memoria, se invalida el marcador y se muestra un toast temporal que afirma que, autenticado, llegará al servidor. Esa afirmación no es válida para la sesión activa: `commitState` elimina `active` antes de escribir. Cerrar la PWA descarta los cambios que solo estaban en memoria.
- La finalización transforma el borrador en entrenamiento terminado y luego muestra un resumen de éxito sin comprobar que la escritura local haya tenido éxito. `autoBackupNow` no protege la PWA web. En la ruta de eventos de reloj, `drainWatchEvents` hace `ack` después de `saveNow`, que en web resuelve incondicionalmente; hay riesgo de confirmar eventos sin copia persistida. Es una conclusión del código; esta ruta no se reprodujo físicamente.
- Al iniciar, `loadState` recupera localStorage. En red, el cliente conserva su `active` local al adoptar o combinar el estado remoto. Entrenamientos terminados usan revisión condicional, 409 y unión, y VANT-002 conserva el rechazo 422 y la copia recuperable ante ciertas pérdidas en conciliación. La actualización del service worker aplaza la recarga visible si hay sesión, pero no convierte memoria en almacenamiento duradero.
- Una excepción en localStorage no prueba necesariamente falta de espacio; también puede ser denegación o indisponibilidad. Tampoco es posible garantizar conservación si todos los almacenes persistentes fallan y el proceso se termina: debe advertirse sin afirmar que se guardó.

## Comprobación de producción de solo lectura

El 19 de diciembre, el HTML público de `https://app.trainvant.com/` referenciaba `assets/useStore-aQdk5T4I.js`, SHA-256 `758770e059b489b6e5ac65438c00030f9d4f5b10efe70fdb879b0b18ff8adde1`. El paquete descargado contiene el mismo mensaje y conserva el estado en memoria tras la excepción. El último SHA de web/API documentado para producción, `79d93488f271ac6f79ee772e819c5e6c5df0c46f` al 17 de diciembre, contiene esa ruta y elimina `active` en API. En el corte inicial faltaba confirmar la revisión de API. La verificación posterior de Railway figura más abajo. Por tanto hay evidencia directa del defecto en el cliente público y evidencia histórica del comportamiento del servidor, no una prueba de pérdida en datos reales ni una identificación actual de toda la pareja de despliegues.

## Alternativas y propuesta de hotfix independiente

1. Reintentar localStorage y mantener un estado de fallo explícito mientras no se confirme la escritura. Es compatible con el almacenamiento actual, pero no resuelve un bloqueo persistente o una cuota agotada.
2. Un respaldo transaccional en IndexedDB podría conservar un borrador pequeño cuando falla la escritura del perfil completo; ya existe soporte IndexedDB para medios. Es asíncrono, puede estar bloqueado, compartir cuota o ser desalojado, y requiere identidad de cuenta, secuenciación entre pestañas, verificación de transacción y recuperación sin sobrescrituras. No debe contarse como guardado hasta confirmar el commit, ni sustituir automáticamente un estado más reciente.
3. Enviar borradores al servidor supondría cambiar el contrato de datos y los conflictos entre dispositivos; requiere diseño y validación propios. No resuelve trabajo offline ni almacenamiento inaccesible, por lo que no constituye por sí solo un hotfix suficiente.

Hotfix propuesto sobre una rama independiente desde el SHA de producción verificado en el momento de ejecutarlo: informar de forma persistente cuando exista estado solo en memoria; permitir reintento y exportación explícita de la copia en memoria; impedir mostrar éxito de finalización o confirmar eventos de reloj mientras no se haya confirmado una copia recuperable; conservar identidad, versión y datos anteriores y comprobar la recuperación tras reinicio. Un respaldo IndexedDB se incorporaría solo tras demostrar atomicidad y límites en iOS y dos pestañas. No borrar ni sustituir datos de usuario al liberar espacio. No desplegar sin autorización expresa.

Pruebas requeridas: fallo al escribir cada clave y transacción, fallo conjunto de ambos almacenes, interrupción antes y después de confirmación, cierre/reapertura, actualización, cuentas y pestañas distintas, reintento e idempotencia de cola de reloj, finalización, reconexión 409/422 y sesiones concurrentes; repetir físicamente en iPhone y Mac con cuentas sintéticas. Registrar SHA, volumen, estado del worker, cuentas sintéticas y pareja web/API de staging antes de cualquier despliegue. Riesgos: retraso de UI y señales de estado; reintentos duplicados; selección incorrecta de copia; interrupción de relojes y rollback que no entienda registros nuevos. Rollback: preservar primero el estado de ambos dispositivos y servidor, verificar compatibilidad y volver a la pareja web/API previa identificada; nunca restaurar un respaldo antiguo sobre escrituras posteriores sin conciliación.

## Corrección y validación

Railway confirmó web `07ddfdb4-8e37-447b-8798-e5e922f47d35` y API `24bbf833-faf4-4689-8bca-515216cd4c12` activos en `79d93488f271ac6f79ee772e819c5e6c5df0c46f`. El hotfix web `990041e40` parte de ese SHA. VANT-004 recibió el parche en `fc7c7b99c`, con las validaciones de VANT-002 intactas. [PR05](https://github.com/RodrigoMEXX/VANT/pull/5)

La prueba original recuperó las 8 repeticiones a 42 kg después de reabrir. El escenario de fallo total conservó la sesión en memoria, deshabilitó la finalización efectiva y mantuvo los eventos sin confirmar hasta recuperar la escritura. Pasaron 120 pruebas dirigidas del hotfix, cuatro de API y 143 en VANT-004. Chrome real recuperó la transacción de IndexedDB tras recargar y preservó la copia anterior al abortar otra. Se usa un respaldo de tamaño acotado y se espera el cierre de la transacción de IndexedDB cuando se necesita. iOS puede denegar o desalojar ambos almacenes y suspender el proceso antes de que la transacción termine. [Política de almacenamiento de WebKit](https://webkit.org/blog/14403/updates-to-storage-policy/)

Staging web recibió `990041e40` en `0da33412-165c-4c87-97a2-ebaed068e79e`. Su API conserva el despliegue sintético `d6d8a8d8-f7fa-4c74-9394-a92effc0abd5` y el volumen existente. La remediación fue aceptada posteriormente en iPhone en el diagnóstico de Staging. El resultado posterior de producción figura en el cierre de este informe.

## Estado de aceptación física

Rodrigo confirmó que las pruebas de acceso offline en iPhone pasaron. El P1 de acceso queda cerrado en el backlog. Rodrigo también confirmó la comprobación de Alex en Chrome con Atleta EDA, una sesión Freestyle, 8 × 42 kg y 6 × 35 kg, 14 repeticiones y 546 kg, conservados tras recargar. Rodrigo confirmó que la prueba 2 de fallo total terminó satisfactoriamente, con la sesión en el historial. Rodrigo confirmó que también pasó la prueba de fallo del almacenamiento principal. La remediación del P0 está aceptada en Staging. Rodrigo aprobó después todas las pruebas físicas pendientes de VANT-004, incluidas la actualización durante sesión y la conciliación de ediciones simultáneas. La corrección de producción se verificó después del despliegue de PR06.

## Protocolo físico

Solo en [Railway Staging](https://vant-stg-web-vant-002-staging.up.railway.app/), con una cuenta sintética y el mismo usuario en iPhone y Mac.

1. Abre VANT en el iPhone desde la pantalla de inicio. Inicia una sesión, desconecta la red y registra una serie de 8 × 42 kg y otra de 6 × 35 kg. Cierra la PWA y vuelve a abrirla sin red. Comprueba las dos series.
2. Mantén la sesión activa al comprobar la actualización de la PWA. Al volver a primer plano, verifica que el entrenamiento sigue activo. Finaliza estando sin conexión. Reconecta y verifica en Mac un solo entrenamiento, 14 repeticiones y 546 kg de volumen para un ejercicio estándar sin multiplicadores. Repite la sincronización y vuelve a comparar.
3. Con ambos dispositivos sin red, termina una sesión distinta en cada uno. Reconecta el Mac primero y luego el iPhone. Las dos sesiones deben aparecer una vez. Con un reloj de prueba, repite un evento de serie tras reconectar y verifica que el historial permanece igual.
4. En una sesión sintética bajo el inspector de Safari, simula primero el rechazo de la clave `gym_state_v1`. Tras confirmar el respaldo, reabre y coteja las series. Luego fuerza también el rechazo de `gym_workout_recovery:*` e IndexedDB. El aviso debe persistir, Finalizar debe dejar la sesión abierta y Exportar debe ofrecer el borrador. Restablece el almacenamiento, usa Reintentar y verifica una única finalización. Si perdiste el estado en memoria, importa el JSON por Ajustes con la misma cuenta y sin un entrenamiento activo.

## Despliegue y reversión

Tras autorización de producción, vuelve a cotejar los IDs activos y los SHA. Construye el PR aprobado y despliega solo la web sobre la API verificada. Comprueba el SHA servido, el inicio de sesión, la recuperación offline y los totales antes de aceptar. Para revertir, exporta primero cualquier borrador que dependa del respaldo y comprueba que la escritura principal funciona. Vuelve al despliegue web `07ddfdb4-8e37-447b-8798-e5e922f47d35` o a una compilación de su SHA exacto. Mantén la API y su volumen. En Staging, la referencia web anterior es `b5a4530b-3a2c-47bc-91ad-205ae8b4bc00` y la rama anterior es `codex/vant-003`.

## Diagnóstico temporal en Staging

La rama separada `codex/vant-004-staging-diagnostics` añade [VANT Diagnóstico](https://vant-stg-web-vant-002-staging.up.railway.app/vant-qa/) con un perfil demo, claves de almacenamiento propias y alcance de service worker limitado a esa ruta. Los botones simulan el rechazo de la escritura principal y del respaldo. La prueba de actualización cambia el service worker de A a B bajo demanda. Ambos workers cargan el mismo código de producto, lo que permite aislar el cambio de controlador durante una sesión. Al terminar la validación se restaura la fuente web ordinaria de Staging y se retira la ruta de diagnóstico. Ninguno de los PR incluye la herramienta.

Pasaron 52 comprobaciones dirigidas de PR05, incluidas conciliación, carreras con eventos del reloj y lectura de caché. La comprobación del diagnóstico confirmó el aislamiento de claves, los dos modos de fallo y la restauración de escrituras. La experiencia de guardado y exportación en WebKit y el cambio de controlador de una PWA instalada conservan su prueba física.

### Prueba 2 aceptada en iPhone

Rodrigo informó que el único paso que falló en la prueba de fallo total fue encontrar la sesión en el historial tras «Restablecer y reintentar». Ese control vuelve a guardar el borrador activo. El historial se actualiza con una confirmación posterior en «Finalizar». Rodrigo confirmó después que el paso pendiente salió bien. La prueba 2 de fallo total, reintento, finalización e historial queda aceptada en iPhone. La prueba automatizada del flujo de finalización confirmó que, al restablecer la escritura y finalizar otra vez, la sesión y las series se guardan una sola vez. La remediación del P0 queda aceptada en Staging; el hotfix se verificó posteriormente en producción.

### Coordinación con Alex

Usar la web habitual de Staging, en la raíz, y la cuenta de prueba Atleta EDA. La ruta de diagnóstico tiene un perfil local independiente. La sincronización iPhone → Chrome del 19 de diciembre queda aceptada.

1. Alex anota el recuento inicial de historial y espera a que el iPhone tenga la misma revisión. Ambos quedan sin red. Alex registra una sesión sintética en Chrome y el iPhone registra otra con una marca y un peso distintos.
2. Alex reconecta Chrome y confirma su sesión. El iPhone reconecta después. Alex comprueba ambas identidades, series y totales. Tras una recarga deben seguir apareciendo exactamente una vez.
3. La conciliación de revisiones y el tratamiento de eventos duplicados del reloj ya tienen pruebas automatizadas. El ensayo de enlace de un reloj real solo acredita el transporte físico y su cola tras desconectar y reconectar. Es aplicable cuando el canal del reloj forma parte de la aceptación, con reloj y enlace de prueba disponibles.

### Compatibilidad independiente de PR06

Producción conserva los IDs activos `07ddfdb4-8e37-447b-8798-e5e922f47d35` (web) y `24bbf833-faf4-4689-8bca-515216cd4c12` (API), asociados a la base `79d93488`. En el candidato `990041e40` se verificó la compilación. Su diferencia con la base se limita al frontend. Seis comprobaciones de revisión e historial aprobaron con la API de esa base y datos sintéticos, complementando las 120 pruebas dirigidas registradas. La aceptación de acceso y sincronización de PR05 se conserva en su propio candidato. La compatibilidad automatizada de PR06 queda comprobada para esa pareja. La aceptación física sigue pendiente.


## Revisión final

Con la validación física aprobada, la auditoría reprodujo un caso adicional en el flujo de reloj. Si hay un conflicto de recuperación, el reloj podía marcar una serie como aplicada aunque la escritura siguiera fallando. El mismo parche de ambas ramas conserva el evento en cola hasta resolver el conflicto, y la regresión comprueba que la serie se guarda al reanudar. La auditoría no dejó un P0/P1 reproducido abierto en los candidatos revisados. Pasaron 67 pruebas dirigidas de PR05, 63 de PR06 y cinco con la API de la base de producción. Ambos builds pasaron sin la ruta de diagnóstico, sus controles ni el segundo worker. La exposición original en producción se dio por resuelta tras la verificación de PR06.

Secuencia sujeta a autorización expresa:

1. Revalidar las revisiones activas, los checks y el alcance de los disparadores de Railway. La pareja comprobada de producción usa el SHA base de PR06, `79d93488f271ac6f79ee772e819c5e6c5df0c46f`.
2. Integrar PR06 hacia `pilot` y desplegar el hotfix web sobre la API activa. Confirmar el artefacto servido, el acceso y las comprobaciones operativas del hotfix. Mantener identificada la web anterior para rollback y preservar cualquier borrador antes de revertir.
3. Integrar PR05 hacia `codex/vant-public-launch`. Lleva el mismo ajuste de persistencia y conserva VF-006. Restablecer en Staging la fuente web del candidato ordinario y verificar que ya no se sirve la herramienta temporal. El lanzamiento público requiere su propia autorización.


## Cierre del P0 en producción

PR06 se integró en `pilot` con `b8227bde503cc8d476d7bad36bea5545888f8c20`. Railway confirmó web `2552bc61-13a8-4b70-be2b-b9aa77a8650f` y API `e94cc53b-c8bb-4664-8145-c150f1fed2ff` activos en ese SHA. La fusión reconstruyó ambos servicios. La comparación con `79d93488` acredita que el código de API y empaquetado web quedó intacto.

Rodrigo confirmó que pudo registrar y guardar un entrenamiento en producción tras el despliegue. En HTTPS, la portada, el service worker y `/api/config` dieron 200. Las rutas privadas `/api/me` y `/api/data/rev` dieron 401 sin sesión. Los paquetes públicos de almacenamiento y reloj contienen el hotfix. En esas comprobaciones y en la prueba funcional no se observaron regresiones críticas.

La consulta original con Python `urllib` volvió a recibir 403 con código Cloudflare 1010. Cloudflare rechazó la firma de ese cliente automatizado. Las comprobaciones habituales del dominio respondieron correctamente. [Cloudflare, error 1010](https://developers.cloudflare.com/support/troubleshooting/http-status-codes/cloudflare-1xxx-errors/error-1010/)

El P0 queda cerrado en producción. Rodrigo autorizó la fusión y el cierre formal. PR05 se integró en 089ab6c7d8552e82fe0a74f671aaec056ca3f4af. VANT-004 queda cerrado. [Alcance de VANT-005](03_BACKLOG.md#alcance-preparado-de-vant-005)
