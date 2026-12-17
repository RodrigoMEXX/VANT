# VANT Adaptive Readiness v1.1

Home muestra la estimación de las 06:00 a los atletas con sesión iniciada. Entre las 06:00 y las 12:00 locales, el servidor concede a un dispositivo el derecho a mostrar la pregunta opcional una vez por fecha. El detalle permite responder o corregir la respuesta hasta el fin del día. El historial muestra las fuentes por fecha y calcula el promedio sobre las fechas con puntuación.

## Datos que usa este checkout

| Dato | Disponibilidad |
|---|---|
| Entrenamientos | El historial tiene hora de inicio y de fin, identidad y rutina cuando corresponde. Se registró un campo opcional de RPE global en el resumen y el detalle del entrenamiento. Las series con RPE o RIR conservan su semántica. |
| Prescripción y cobertura | El motor acepta duración y RPE prescritos cuando quedan registrados en la sesión completada. Los planes actuales carecen de esos campos globales. La mediana requiere tres sesiones previas comparables por plantilla o deporte. Usa las notas explícitas de descanso y el calendario disponible. Una cola flotante carece de asignaciones históricas para los días sin una fecha fijada. |
| Actividades | Se consideran las actividades guardadas. Una actividad con hora de inicio y duración tiene una hora de fin estimada. Sin RPE o historial comparable se mantiene como carga desconocida. Los entrenamientos consultados solo en la vista temporal de Strava quedan fuera. |
| VFC y FC en reposo | Apple Health y Health Connect guardan agregados en el teléfono. VFC distingue SDNN y RMSSD, pero los agregados carecen de identidad de serie, protocolo y procedencia verificable para el servidor. El adaptador queda inactivo en esta versión. |
| Sueño | Las fuentes actuales ofrecen minutos de sueño. Este checkout carece de un Sleep Score nativo de VANT con noche principal y cobertura verificables. El componente S queda ausente. |
| VANT Status | Este checkout carecía de anillos de Sleep/Readiness/Demand y de un cálculo equivalente en unidades duración × RPE global. Home reutiliza la tarjeta, los botones, la paleta y el sistema tipográfico existentes. |

El adaptador fisiológico acepta candidatos de un lector interno que filtra por autorización y revocación. La persistencia conserva la serie, el baseline y las referencias de las observaciones, con revisiones cuando cambian los datos. El API del atleta devuelve la fuente y los resultados. El permiso existente de métricas del entrenador cubre solo la proyección de entrenamiento, por lo que su vista presenta la predicción y su fecha. Las respuestas y la fisiología siguen siendo privadas.

La primera consulta de una semana fija K. Si faltan diez días activos en la ventana de calibración, conserva la última referencia calibrada disponible o reconstruible. Las correcciones se aplican al volver a consultar el snapshot con su corte y K originales. Para fechas con viajes, cada snapshot conserva la zona con la que se creó.

## Persistencia y staging

La migración es aditiva. El servidor crea un archivo privado `readiness-<hash del ID>.json` por cuenta en `DATA_DIR`, con el escritor duradero que ya usa la API. La eliminación de una cuenta incluye el archivo de Readiness. La garantía de un reclamo por día utiliza el proceso único configurado en Helm y Kubernetes. Un despliegue con varios procesos escritores requerirá una operación atómica compartida. La reversión de código puede conservar estos archivos para un despliegue posterior.

Para validar en staging después de la aprobación:

1. Usar una copia de datos o cuentas de prueba. En una cuenta, registrar duración y RPE global de una sesión anterior a las 06:00 de la fecha evaluada. En otra, dejar el historial vacío.
2. Entrar con la primera cuenta desde dos dispositivos entre 06:00 y 12:00 en su zona. Verificar la tarjeta en un solo dispositivo, cerrarla y recargar ambos. Abrir el detalle, responder y cambiar la respuesta. Verificar el score tras reiniciar la API.
3. Consultar antes de las 06:00, a partir de las 12:00 y durante un entrenamiento activo. Verificar el estado de calibración de la cuenta vacía. Revisar la navegación por teclado, la lectura de la tarjeta con un lector de pantalla y el espacio disponible en teléfono y escritorio.
4. Corregir una sesión anterior y refrescar el historial. Comprobar que el corte, la referencia y la respuesta quedan registrados. Con un entrenador vinculado que tenga el permiso de métricas, comprobar la lectura de la predicción y el alcance privado del feedback.
5. Validar entradas fisiológicas reales cuando exista un lector con fecha de medición, serie, protocolo y consentimiento verificables. Hasta entonces, las pruebas del adaptador usan exclusivamente datos de aceptación.
