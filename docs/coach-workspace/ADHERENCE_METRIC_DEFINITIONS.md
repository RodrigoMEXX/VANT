# VANT · Métricas de adherencia y dosis 1.0.0

Los indicadores de actividad de Analytics Core conservan la fecha guardada del registro. La adherencia usa la fecha vigente de la ocurrencia. Un atleta puede registrar hoy una sesión prevista para otra fecha dentro de la ventana admitida. La comparación de ejecución conserva ambas fechas.

| Indicador | Numerador o muestra | Denominador o exclusiones |
|---|---|---|
| Planificadas | Ocurrencias identificadas en el rango de fechas vigentes. | Excluye sugerencias abiertas y cancelaciones sin ejecución. Un movimiento cuenta una vez. El total es nulo si falta seguimiento para el rango y no hay ocurrencias identificadas. |
| Completadas, parciales, vencidas confirmadas, pendientes, justificadas, en progreso, reprogramadas y desconocidas | Una ocurrencia por estado. | El resultado verificado tiene precedencia sobre decisiones y presencia. Una ausencia de sincronización queda desconocida. |
| Adicionales | Registros de actividad en el rango marcados por un cliente compatible o intentos vinculados distintos que no ocupan la referencia canónica. | Los registros anteriores sin vínculo se muestran por separado. |
| Cobertura de resultados | Ocurrencias vencidas elegibles con resultado completo, parcial o no realizado confirmado. | Ocurrencias vencidas que no están justificadas. El DTO indica también los registros canónicos enlazados y los entrenos sin vínculo. |
| Adherencia verificable | Completadas entre las ocurrencias vencidas elegibles × 100. | Excluye justificadas, sesiones adicionales y ocurrencias con plazo abierto. Las parciales y las no realizadas confirmadas entran al denominador sin sumar al numerador. |

El porcentaje se publica con denominador positivo, cobertura iniciada en toda la ventana solicitada, ningún registro sin vínculo verificado en esa ventana y todas las ocurrencias vencidas elegibles resueltas. Un cero publicado significa cero completadas dentro de un denominador conocido. Un guion señala que falta base verificable. La ausencia de una ejecución sincronizada no acredita incumplimiento.

## Dosis por ocurrencia

Se usa la revisión conservada que el atleta inició. La muestra se limita a pares identificados de ejercicios y resultados. Las series observables pueden compararse aunque se haya usado una alternativa aprobada. Para comparar repeticiones, carga, duración de trabajo o distancia, el modo y el ejercicio real tienen que ser compatibles. Las entradas repetidas de forma ambigua, registros sin medición y lados cuya dosis no está desglosada se omiten en esa dimensión.

- **Series** cuenta filas bilaterales o lados de trabajo completados. Se excluye calentamiento. Una fila registrada y marcada incompleta puede aportar cero series.
- **Repeticiones y volumen** cuentan repeticiones registradas y carga externa × repeticiones. Se mantienen separados cardio, tiempo y distancia. Se incluyen descensos registrados y el total de un bloque de rest-pause se toma una vez.
- **Carga** compara por ejercicio la mayor carga observada con la mayor carga prescrita. Kg y lb se normalizan con el factor de Analytics Core. Cada convención de mancuernas se aplica solo con evidencia. Se exige la variante de máquina confirmada para comparaciones de carga y tonelaje de máquina.
- **Duración y distancia** comparan segundos de trabajo o metros explícitos dentro del mismo ejercicio y modo. Quedan fuera la duración total de la sesión, el descanso, los intervalos especializados y las conversiones de variables ausentes.
- Cada dimensión devuelve `planned`, `executed` y `samples`. El porcentaje del par agregado requiere que todas las filas de la muestra enlazada sean comparables y que la dosis prescrita sumada sea positiva. Las sesiones sin ejecución enlazada se distinguen en la cobertura de ocurrencias y no aportan a esta muestra.
