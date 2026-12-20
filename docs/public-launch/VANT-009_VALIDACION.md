# VANT-009 · Calidad de uso, rendimiento y marca VANT

**Base auditada:** `codex/vant-public-launch` en `3283efee`. **Estado:** candidato en rama separada. QS-06/B-06 abiertos. Staging y producción no se despliegan como parte de esta entrega.

| Prioridad | Hallazgo / evidencia | Impacto | Cambio propuesto y aplicado · complejidad |
|---|---|---|---|
| P1 obligatorio | Free sintético en Staging, Start → Freestyle → Add exercise → tarjeta: el CTA estaba al final del scroll. El + sí añadía directamente. | Desplazamiento obligatorio antes de registrar el ejercicio. | El único botón primario de ExConfig comparte el anclaje sticky del constructor, no su apariencia. Se conserva el flujo +, la semilla válida, validación y guardado existentes. Media. |
| P1, riesgo móvil | El editor no usaba el ajuste del selector ante el teclado; un CTA fijo podía cubrir la nota. | Campos y foco ocultables en pantallas pequeñas. | Footer dentro de la hoja, safe areas, ajuste al teclado y scroll del campo enfocado por encima del CTA. Media. |
| P1 | El árbol de accesibilidad mostraba el buscador sin nombre y la nota solo tenía placeholder. | Búsqueda y edición menos claras al usar lector de pantalla. | Nombres accesibles traducibles, sin alterar el diseño. Baja. |
| P2 | Inicio mostraba «Your year in openGym»; se encontraron etiquetas y presentaciones heredadas en otros recorridos. | Inconsistencia de marca y confusión con el proyecto de origen. | VANT en la interfaz PWA, recap, notificaciones, tarjetas y documentos, calendario, exportaciones y enlaces nuevos de rutinas. Créditos de origen en Acerca de, NOTICE y LICENSE intactos. Se conservan rutas y formatos heredados al importar. Media. |
| P1, evidencia pendiente | AUD-10 era un diagnóstico histórico. Este candidato no tiene muestra de campo para QS-06. | No hay evidencia de los objetivos de rendimiento y activación. | Comparación de compilaciones locales con la misma versión de Node y dependencias: 67 recursos JS/CSS referenciados por el HTML en ambos; 1,098,325 → 1,098,702 bytes gzip (nivel 6, +377 bytes). No es medición de red, LCP ni INP. No se justifica una refactorización sin perfilado. Media. |

## Evidencia y aceptación pendiente

- Pruebas dirigidas: 614 frontend y 17 API aprobadas; compilación web correcta.

- Demo local: en escritorio claro y oscuro el botón rectangular apareció al abrir. En oscuro se mantuvo al bajar a la nota y permitió editarla. Un toque agregó un único 3/4 Sit-Up con 3×10, sin marcar series. El resumen anual y los nombres accesibles se mostraron con la marca VANT.
- Criterio obligatorio: en Safari PWA iOS y Chrome PWA Android, alternar claro/oscuro. Abrir el editor tocando la tarjeta, no el +. Confirmar CTA único visible antes del primer scroll, mismo tamaño y estilo, tap inmediato agrega un ejercicio con semilla válida. Verificar carga, tiempo/distancia y nota; probar teclado numérico/de texto, safe area, zoom y foco/lector. Cancelar no agrega; doble toque no duplica; el + conserva su acción.
- Free: alta sintética hasta primer guardado confirmado y consulta de historial. Premium: mismo registro y acceso al historial o informe previsto. EDA: partir del programa asignado; comprobar sesión prescrita y sesión complementaria por su entrada existente, sin cambiar la prescripción ni la adherencia. No repetir instalación, caché y conciliación acreditadas por VANT-008/VANT-004 ni volver a verificar permisos de VANT-002 salvo regresión.
- QS-06/B-06: en Staging autorizado, fijar el SHA y registrar perfil, dispositivo, navegador, versión, red, caché, periodo, muestra e intentos incompletos. En laboratorio medir frío/caliente y red normal/limitada (Inicio, Plan, selector, guardado). En campo informar LCP/INP p75, sesiones elegibles y sesiones con errores que afecten su uso, y tiempo del alta al primer guardado. Metas: 2,5 s LCP, 200 ms INP, 99,5 % sin errores y 3 min al primer entrenamiento. Diagnóstico local no sustituye campo. El fallo histórico de Trainer no se da por reproducido: repetir aislado y en lote en el mismo build solo si reaparece.
- Verificación de regresiones: la aserción heredada de baja de cuenta ya fallaba en la base; el test ahora distingue una respuesta no confirmada de una negativa explícita, sin modificar la lógica de baja.
- Alcance: no se reetiquetan sitios externos, nombres de upstream cuando son atribución, identificadores de interoperabilidad ni rutas de archivos existentes. No hay cambio de almacenamiento, permisos, planes, cuotas ni activación. El NOTICE distingue el código de los derechos de los medios de Gym visual; el cambio de marca no sustituye la verificación de licencia para uso comercial.

## Staging y validación posterior (20 dic 2026)

- Web y API de Staging: **`1be7496bf1dc7a244864d1807a59de329b7596bc`**, en estado SUCCESS. Verificados HTTPS, health, config, shell, manifest y service worker; API config y Acerca de convergen en el mismo SHA. Rollback disponible a `ea9363eb` para ambos servicios. Producción mantiene `ca655285`. No se provisionó infraestructura ni se cambiaron límites; se comprobó margen de USD 4,00 en créditos de prueba de Railway antes y después (la medición de consumo puede actualizarse con retraso).
- Auditoría de marca en Chrome con Free sintético: Inicio («Tu año en VANT»), Plan, Ejercicios, Ajustes y manifest sin marca comercial heredada. En Acerca de solo se observó la atribución a openGym y el aviso de medios. Se preservaron los enlaces de fuente/licencia y los formatos heredados.

### QS-06 · laboratorio, no aceptación de campo

Chrome 159 en macOS, vista de 390 × 844 y perfil Free sintético existente. Ocho aperturas válidas, dos por condición, entre el 14:28 y el 14:30 CDMX. Red limitada: 1,6 Mbps descarga, 0,76 Mbps subida, 150 ms de latencia añadida y CPU a 2× de ralentización. Frío: caché desactivada y service worker omitido; caliente: ambos activos. LCP del navegador y duración de la interacción Inicio → Plan medida con Event Timing, no INP de toda la sesión.

| Condición | LCP observado | Interacción Inicio → Plan |
|---|---:|---:|
| Normal, frío | 1,74–2,10 s | 64–72 ms |
| Normal, caliente | 1,05–2,38 s | 72–88 ms |
| Limitada, frío | 9,10–9,22 s | 48–104 ms |
| Limitada, caliente | 3,30–3,37 s | 160–296 ms |

No extrapolar p75 de campo ni 99,5 % de sesiones confiables. En las ocho aperturas se observaron eventos genéricos en la instrumentación; no hubo excepciones capturadas por CDP y Plan abrió en las ocho. La primera corrida piloto (dos aperturas y una iteración de navegación descartada al competir recarga y cambio de ruta) no se incluye en la tabla. Meta de mejora: perfilar la carga inicial en red limitada y separar las dependencias no necesarias para Inicio antes de optimizar. No hay aceptación global de QS-06.

Prueba de activación funcional en la misma revisión: se dio de alta un Free sintético, se confirmó un solo CTA visible al estabilizar la hoja (500 × 813, margen inferior de 20 px) y la API devolvió exactamente un primer entrenamiento con un ejercicio tras completar duración y RPE. La automatización tuvo que retomar ese mismo perfil entre pasos: no quedó un tiempo continuo válido del alta al primer guardado y no se acredita la meta de 3 min.

### Arranque en frío

Parche separado `f913a9c0`, no desplegado. Al montar, la pantalla de acceso se mostraba durante la consulta de confirmación cuando se retiraba la portada inicial demasiado pronto. Ahora se conserva una sola portada VANT hasta la resolución; no se monta la interfaz protegida anticipadamente y se siguen mostrando los errores y bloqueos reales. No se altera el control de acceso, el modo offline ni sus permisos. Pasaron 18 pruebas dirigidas y la compilación local.

### iPhone · prueba dirigida

1. Abre la PWA de **VANT Staging**, en el iPhone, con un atleta sintético. Cierra la app anterior desde el selector de apps y vuelve a abrirla con conexión para cargar el candidato.
2. **Empezar → Freestyle → Añadir ejercicio**. Toca el nombre de la tarjeta, no el «+». Debe aparecer abajo **Añadir a este entrenamiento**, rectangular, visible sin deslizar. Púlsalo una vez sin editar: debe aparecer un solo ejercicio con sus valores iniciales.
3. Abre otro ejercicio. Toca **Reps** o **Peso**, luego desplázate a **Nota del ejercicio** y escribe. El teclado no debe cubrir el campo ni impedir confirmar; al cerrarlo el botón conserva su posición. Repite la apertura en tema claro y en tema oscuro.
4. Comprueba el icono/nombre VANT y «Tu año en VANT» si aparece. En Ajustes → Acerca de, la mención al proyecto de origen es el crédito legal. No marques como aprobado el arreglo de arranque en esta revisión: Staging todavía sirve `1be7496b`.

### Freestyle · seguimiento visual en iPhone

La revisión física del candidato `1be7496b` confirmó el botón disponible al abrir, pero su fondo opaco se percibía como pie de pantalla y ocultaba que había más opciones. El candidato de seguimiento mantiene un solo botón rectangular con los mismos estilos; el botón flota sobre el contenido, sin fondo de barra, y deja libre el desplazamiento. **Ajustes del ejercicio** (debajo del nombre, antes de la demostración) lleva a Reps/Tiempo/Distancia sin agregar el ejercicio. El modo de edición de rutinas no cambia.

En Chrome local, con el editor real en una vista móvil de 390 × 730, el botón conservó la posición 20 px sobre el borde de la hoja al desplazar la configuración en ambos temas. La nota quedó visible al simular un área disponible de 390 × 430 y un toque confirmó la carga predeterminada una sola vez. Esto no sustituye el teclado real de iOS/Android. Se reutilizan las 631 verificaciones anteriores. Pendiente desplegar el nuevo SHA en Staging con autorización y validar en dispositivos físicos: botón sin barra desde la apertura, desplazamiento debajo del botón, acceso por el atajo a los ajustes, texto de la nota con teclado abierto y confirmación única. Hasta ese despliegue, Staging sigue en `1be7496b`; QS-06 no cambia de estado.
