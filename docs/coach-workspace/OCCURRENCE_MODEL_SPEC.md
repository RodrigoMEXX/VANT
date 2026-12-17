# VANT · Modelo de ocurrencias 1.0.0

## Punto de partida de 2B

Los programas se compilaban a rutinas y semanas instaladas. Una variante podía editar la rutina instalada y una solicitud aprobada cambiaba las listas de una fecha. El registro guardaba ID de rutina, fechas disponibles, series y la marca parcial de las sesiones supervisadas. El flujo de pausa usaba el borrador local. La API de sincronización protegía el plan supervisado y podía reconocer ciertas prescripciones anteriores, pero carecía de una clave por ocurrencia. La coincidencia de rutina y fecha del calendario 1C sigue siendo una entrada contextual para consultar algunos registros antiguos.

## Identidad y prescripción

- Cada instalación aceptada tiene `programme.occurrenceRun`. El servidor crea una ocurrencia opaca por instalación, día original y rutina, dentro del documento del atleta. Turnos distintos del mismo día tienen claves propias. Las sugerencias abiertas siguen en el flujo de aceptación y no crean ocurrencias.
- El registro aditivo `trainingOccurrences` guarda las ocurrencias, el inicio de cobertura por entrenador y una colección de prescripciones deduplicadas. Cada prescripción preserva el programa, versión, semana, rutina instalada, ejercicios y unidad de almacenamiento que correspondían al emitirla. Cada revisión tiene fecha, intervalo de vigencia y sello de rutina instalado.
- Cuando una reprogramación aprobada cambia el día, mueve la misma ocurrencia. Conserva la fecha original y abre una revisión con la nueva fecha. Una revisión de programa o edición individual conserva las prescripciones emitidas y crea revisiones nuevas para el trabajo vigente. Las ocurrencias retiradas sin ejecución se excluyen del plan vigente. Si posteriormente llega una ejecución válida que empezó durante su vigencia, su prescripción permanece recuperable.
- La app adjunta `{ id, revision }` al iniciar un turno explícito desde el plan instalado. Se conserva en el borrador al pausar y reanudar, en el registro final y en el transporte offline. La coincidencia de la fecha por sí sola no precarga una referencia. Si al iniciar el dispositivo no conoce la revisión instalada o no puede aislar una rutina, la vinculación queda sin verificar.
- Para aceptar un vínculo el servidor comprueba el documento del atleta, ambas claves, la fecha declarada, el intervalo en que se inició, el horario admisible, la rutina y los IDs de ejercicios o alternativas aprobados. No vuelve a vincular registros que ya existían. Las sesiones libres explícitas se registran separadas después de activar seguimiento.

## Transiciones y casos límite

| Estado | Evidencia |
|---|---|
| Pendiente | Ocurrencia sin resultado ni resolución explícita, dentro de su plazo. |
| En progreso | Presencia reciente del dispositivo y referencia de una revisión conocida. La señal de presencia es temporal y puede faltar si el atleta está offline. |
| Completada | Registro final vinculado que cubre las series de trabajo prescritas y observables. |
| Parcial | Registro final vinculado con marca parcial, una omisión explícita o menos series de trabajo realizadas que las prescritas. |
| No realizada | Decisión explícita por un entrenador autorizado una vez vencido el plazo, con ausencia de resultado vinculado y de presencia activa para esa ocurrencia. |
| Justificada | Decisión explícita del entrenador autorizado, sin deducir razones de notas personales. Puede retirarse. |
| Reprogramada | Ocurrencia con fecha vigente distinta de la original que sigue pendiente de resolución. La fecha original también se conserva para una ocurrencia ya realizada. |
| Entreno adicional | Sesión futura declarada libre por el flujo compatible, o un intento distinto cuya ocurrencia ya tenía un registro canónico. Cuenta como actividad registrada. |
| Vinculación desconocida | Registro legado sin evidencia estable, sesión vencida sin resolución, candidato que no pasa la verificación o prescripción cuyo cumplimiento no puede evaluarse con las series disponibles. |

Cada ocurrencia guarda una zona IANA al generarse, con UTC si falta una zona válida. La ejecución puede iniciarse hasta siete días civiles antes o después de la fecha de su revisión. El plazo vence al terminar el séptimo día posterior a la fecha vigente de la ocurrencia. La confirmación en el calendario se decide en esa zona, aunque el entrenador consulte desde otra. Una sincronización tardía de una ejecución que empezó durante la ventana válida puede aclarar una resolución previa. El registro verificado prevalece.

Una ocurrencia tiene un registro canónico. La repetición del mismo ID es idempotente. Una repetición del mismo intento con otro ID se descarta si fecha, inicio y serie de observaciones coinciden. Se conserva un intento distinto como adicional. El servidor protege el registro de ocurrencias y su revisión en cada escritura. Los clientes antiguos pueden seguir sincronizando entrenamientos y no reciben vínculos inventados.
