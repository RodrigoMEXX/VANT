# VANT · Definiciones de carga interna 1.0.0

La carga interna expresa el esfuerzo global informado por el atleta en unidades arbitrarias (UA). El contrato usa `unit: "AU"` y la interfaz en español muestra UA.

| Indicador | Definición |
|---|---|
| `sessionTrainingLoad` | Duración válida en segundos / 60 × RPE global de la sesión. Por ejemplo, 1.800 segundos × 6 / 60 = 180 UA. |
| `load` | Suma de los valores calculables de la sesión, el día, la semana, la modalidad o todo el período. Con cobertura parcial se etiqueta como subtotal observado. |
| `averageRpe` | Suma de puntuaciones válidas dividida entre el número de sesiones evaluadas. Cada evaluación pesa lo mismo, incluida una evaluación sin duración válida. |
| `evaluated` | Sesiones con valoración global válida. |
| `withDuration` | Sesiones con duración elegible para carga. |
| `observed`, `recorded`, `coverage` | Sesiones con carga calculable, sesiones registradas dentro del rango y cociente entre ambas. Los registros sin fecha limitan la cobertura y se indican aparte. |

La definición de duración del núcleo exige inicio y fin válidos, y una diferencia mayor que cero y de hasta 24 h. La carga excluye, además, sesiones nuevas cuyo cierre manual quedó marcado como incierto. El reloj se toma al terminar el entrenamiento. El momento de guardar o editar la valoración jamás alarga la duración. Se conserva el tratamiento existente de fin tardío basado en marcas de trabajo, incluido su margen de 20 minutos. La medida puede usar la duración confirmada manualmente si las reglas del entrenamiento permiten corregirla. El reloj de un entrenamiento histórico depende de la evidencia disponible en el registro.

Las sesiones supervisadas, parciales y libres aportan sus minutos ejecutados cuando se dispone de ambos datos. La sesión sin valoración o duración elegible sigue en el denominador y devuelve carga nula. Una evaluación de cero con duración válida aporta cero UA y cuenta en la cobertura. Una identidad explícita repetida con mismo día e inicio se cuenta una vez. Las sesiones sin identidad suficiente permanecen registros independientes. Los totales se suman antes de redondear a tres decimales en el contrato.

La agregación usa el día civil almacenado y el comienzo semanal de su perfil. Las semanas en los extremos se muestran recortadas al período. Los días sin muestra tienen carga nula. La modalidad se clasifica de forma conservadora según lo ejecutado: fuerza con series de repeticiones y equipamiento identificado, cardio con filas explícitas de cardio, mixta cuando aparecen ambas, y desconocida cuando los datos son ambiguos. Las sesiones desconocidas mantienen la carga en el total general y su propia categoría. El módulo muestra el desglose cuando hay al menos una modalidad conocida con carga observada.

La comparación utiliza el período anterior contiguo de la misma duración. Exige que ambos hayan terminado antes de hoy, posean al menos una sesión y tengan cobertura completa de la carga. Los registros sin fecha impiden comparar. Una base de cero permite mostrar la diferencia absoluta, con porcentaje nulo. Tonelaje, distancia y velocidad conservan sus indicadores y unidades.
