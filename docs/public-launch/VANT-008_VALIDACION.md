# VANT-008 | PWA física y compatibilidad

**20 dic 2026. Pruebas físicas aprobadas según el reporte de Rodrigo; QS-05 pendiente de las comprobaciones restantes.** Alcance: Staging, una cuenta sintética para pruebas autenticadas, sin producción ni repetición de evidencia aprobada. [Backlog](03_BACKLOG.md) · [QS-05](04_QUALITY_STANDARD.md) · [B-03/B-04](05_BETA_TESTING.md).

## Avance verificado

- Railway Staging: Web y API en SUCCESS, ambas con `31809c52b81021b262b78d7d071b09cb87173a7f` (VANT-005). GitHub confirma que `codex/vant-public-launch` en `ea9363ebf74c206c427eef31dc8fe96a08c2f79c` contiene ese commit, así como la integración de PR #5 (`089ab6c7`) y PR #11 (`89da5ab8`). La base de lanzamiento no está desplegada en Staging: no se acepta el candidato final a partir de un SHA anterior.
- Smoke sin autenticación en Chrome 159, macOS, perfil nuevo y modo headless: manifiesto VANT Staging con `standalone`; sin errores de instalabilidad reportados por Chrome; worker activado y controlando la página; interfaz inicial renderizada tras recargar con red desactivada. No acredita instalación real, una sesión autenticada ni uso en teléfono. HTTP: raíz, manifiesto, worker y configuración respondieron 200; salud devolvió 502 en la primera lectura y luego `ok: true`. No se atribuye causa ni se dio por estable a partir de esta muestra.
- Se reutilizan [VANT-004](VANT-004_P0_AUDITORIA.md), la conciliación iPhone → Chrome, las ediciones simultáneas, la persistencia y el cambio de worker durante sesión en el candidato ya aceptado. No repetir toda la suite. No se modificó infraestructura ni se desplegó.

## Siguiente ejecución, solo en Staging

1. Fijar un candidato desde la rama de lanzamiento, separado de PR #14. Antes de cambiar Staging, autorizar el despliegue por separado, registrar los SHA e IDs Web/API previos, confirmar una vía de regreso y el aislamiento de los datos. Después, verificar pareja de despliegues y lectura saludable. Si los SHA divergen o la salud no se estabiliza, no iniciar pruebas físicas.
2. **Escritorio:** con el candidato fijado, entrar con el perfil sintético de atleta; abrir biblioteca y un ejercicio con demostración conocida, comprobar carga y animación, seleccionar el ejercicio y verificar que se mantiene ligado al catálogo. Comprobar instalación/arranque de PWA, rutas de entrenador y atleta y retorno a la app. Solo repetir persistencia si el candidato cambia una ruta cubierta o aparece una regresión.
3. **iPhone físico:** abrir candidato en Safari, añadir a pantalla de inicio si no está instalado y lanzarlo desde su icono; confirmar el modo app y que el GIF de muestra se reproduce. Ir un momento a segundo plano y volver; probar reapertura sin red tras una apertura con red, sin usar producción. Conservar la evidencia previa de B-03 y añadir solo resultados que faltan para el candidato.
4. **Android físico:** con Chrome, instalar desde el menú, abrir desde el icono, verificar el GIF, pasar a segundo plano, reabrir sin red y volver a conectar. En una sesión sintética sin cobertura previa de Android, guardar series, salir y reabrir; al reconectar verificar una sola sesión y las mismas series, pesos y totales desde escritorio. No sustituir aceptación física con emulación.
5. Para cada caso guardar fecha, dispositivo, versión de SO y navegador, SHA Web/API y resultado observado. No incluir credenciales ni datos reales. Si hay pérdida o duplicados, conservar evidencia y detener aceptación; no borrar borradores. La reversión de la pareja requiere autorización y conservación de datos.

**Estado:** prueba preliminar de escritorio realizada sobre `31809c52`; faltan la pareja candidata de lanzamiento, las comprobaciones autenticadas no cubiertas y la matriz física pendiente. VANT-007 queda diferido y no se incluye ni se fusiona por este trabajo.

## Candidato de lanzamiento en Staging

20 dic 2026. Rodrigo autorizó únicamente Web/API de Staging. Se verificaron el volumen propio de Staging, distinto del de producción, la referencia privada al API de QA y opciones de retorno para la pareja anterior. Se usó [el despliegue por SHA de Railway](https://docs.railway.com/integrations/api/manage-services#deploy-a-service) para fijar `ea9363ebf74c206c427eef31dc8fe96a08c2f79c` sin mover ramas ni cambiar orígenes, variables o volúmenes.

| Servicio | Despliegue activo SUCCESS | Retorno a `31809c52` disponible |
|---|---|---|
| Web Staging | `522745c8-83b8-4428-9541-74aa94a19acc` | `abafc4e0-5730-4a54-bf98-e9b10c26ff28` |
| API Staging | `58dae3f5-7a3f-4790-adf1-18c72add8390` | `f2d1161e-4249-493a-8316-44196e8c4853` |

- Producción conservó los mismos IDs de Web y API y el mismo SHA `ca655285`. Sin fusión ni cambios a PR #14. No se ejecutó rollback.
- En el candidato, raíz, `/api/health` (OK y almacén escribible), `/api/config`, manifiesto y service worker respondieron 200. Un fragmento de la demostración incluida `clip/0001.mp4` respondió 206 y entregó bytes de video; eso no acredita la reproducción en la biblioteca.
- Chrome con perfil limpio: sin errores de instalabilidad, worker activado y pantalla inicial recargada sin red. Esta comprobación de escritorio no acredita instalación real ni prueba autenticada.

## Aceptación física del protocolo breve

20 dic 2026. Rodrigo confirmó que los cuatro pasos del protocolo breve pasaron en iPhone y Android, sobre el candidato de Staging indicado arriba. Se conserva como evidencia reportada por el usuario, no como prueba ejecutada por Alex.

| Paso | iPhone (Safari / PWA) | Android (Chrome / PWA) |
|---|---|---|
| Instalar o abrir desde el icono con la cuenta de prueba | Aprobado | Aprobado |
| Reproducir una demostración en el catálogo | Aprobado | Aprobado |
| Pasar a segundo plano y regresar | Aprobado | Aprobado |
| Cerrar y reabrir sin red después de una apertura en línea; reconectar | Aprobado | Aprobado |

No se registraron versiones del sistema ni del navegador en el reporte físico. No se solicitó guardar otra sesión en móvil en ese protocolo. Quedan sin acreditar aquí la persistencia y conciliación específicas de Android descritas en el paso 4 de la matriz completa, y las comprobaciones autenticadas de escritorio del paso 2. Se conserva la evidencia aceptada de VANT-004; no se marca QS-05 como cerrado.

## Comprobaciones autenticadas de escritorio

20 dic 2026, Chrome 159 en macOS, perfil aislado. Railway confirmó Web y API de Staging en SUCCESS con `ea9363ebf74c206c427eef31dc8fe96a08c2f79c`.

- Atleta EDA sintético: inició sesión con contraseña, abrió Inicio con calendario y navegó a Ejercicios. Abrió **3/4 Sit-Up** desde el catálogo: la demostración entregó video de 180 px, listo para reproducir, y avanzó de 2.706 a 3.000 s. No se modificaron rutinas existentes.
- Coach sintético: inició sesión y abrió Inicio de entrenador y Programas. La lista de programas renderizó; no se modificó ninguna asignación.
- Estos resultados acreditan acceso y reproducción en escritorio, no instalación de escritorio ni persistencia de un ejercicio agregado a una rutina. La conciliación de una sesión finalizada sin red en Android con el historial de escritorio sigue pendiente de prueba física; no se sustituye con emulación. QS-05 permanece abierto. No hubo despliegue, fusión ni cambios en producción.

## Conciliación Android → escritorio

20 dic 2026. Tras la prueba física de Rodrigo en Android, un perfil aislado de Chrome en macOS inició sesión en la misma cuenta EDA sintética de Staging. El calendario contabilizó **una sola sesión** el 20 de diciembre. En Estadísticas, el detalle de **Freestyle** mostró **Barbell Bench Press** con **20 kg × 5, 25 kg × 7 y 25 kg × 7**, tres series y **450 kg** de volumen. Las dos series prescritas están presentes; la tercera coincide con el recuento reportado por Rodrigo. Se verificó la lectura desde otro dispositivo, no se creó ni modificó una sesión desde escritorio. No se repitieron las demás pruebas físicas.

## Reapertura de rutina y estado de instalación en Mac

20 dic 2026. En Chrome de escritorio, el atleta EDA sintético creó una rutina nueva desde el botón del catálogo de **3/4 Sit-Up**. Tras iniciar sesión desde un segundo perfil de Chrome limpio, se reabrió la misma rutina: conservó el ejercicio y su miniatura de catálogo `exercise-media/still/0001.webp`, correspondiente a la demostración `0001.mp4` comprobada antes. No se modificaron rutinas existentes. En el primer perfil, una recarga mostró un aviso de que el servidor ya no aceptaba ese navegador; ese intento no acredita continuidad de autenticación y no se atribuye una causa sin más evidencia.

El manifiesto ofrece modo `standalone` y Chrome no reportó errores de instalabilidad en la comprobación anterior. No se pudo operar el control nativo de instalación de Chrome en esta sesión; no se acredita ni se declara un fallo de la PWA instalada. Queda por instalarla y abrirla desde su icono en Mac. QS-05 y VANT-008 quedan abiertos; PR #15 no se fusionó.
