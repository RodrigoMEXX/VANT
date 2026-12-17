# VANT Analytics · Definiciones de métricas 1.0.0

La ventana usa la fecha local almacenada `workout.d`. Las transacciones fuera de la ventana y los registros sin fecha válida quedan fuera del cálculo. Los registros sin fecha se señalan porque pueden afectar cualquier período.

| Campo | Definición v1 | Disponibilidad |
|---|---|---|
| `sessions` | Registros fechados en la ventana, incluidos parciales. Dos entrenos del mismo día cuentan por separado. | Cero para una fuente sincronizada sin registros en el rango. Nulo si falta el documento. |
| `activeDays` | Fechas distintas con al menos un registro. | Cero observado ante una ventana vacía de un perfil sincronizado. |
| `frequencyPerWeek` | Sesiones registradas × 7 ÷ días naturales inclusivos. | Ritmo descriptivo. Un período abierto puede seguir cambiando. |
| `durationSeconds` | Suma de `end − start` con ambos sellos válidos y diferencia mayor que cero y como máximo 24 h. | Se omiten relojes ausentes, invertidos o fuera del rango válido. Nulo sin muestras. |
| `typicalDurationSeconds` | Mediana de las duraciones válidas de la ventana. | Para dos valores centrales, usa su promedio. |
| `workSets` | Una serie bilateral completada o cada lado completado de una serie unilateral. Incluye trabajos temporizados y de cardio con hecho registrado. | El calentamiento, marcado con fase o bandera heredada, se excluye. Un lado incompleto no suma. |
| `reps` | Repeticiones enteras observadas en trabajo completado en modo reps. Incluye descensos que tienen repeticiones registradas. | Cero explícito se conserva. Un valor ausente no suma como cero. Excluye campos temporizados, distancias y marcas de solo completado. |
| `strengthVolume` | Suma de carga externa compatible en kg × repeticiones registradas por serie o lado completado. | Se incluyen descensos de un drop set. El valor de un rest-pause ya incluye sus bloques. Las series asistidas, de cardio y los operandos sin unidad o convención confirmadas se excluyen. |
| `exercises[].points[].loadKg` | Mayor carga anotada del día para la variante. | Las cargas de significado desconocido quedan en una serie separada como registradas. Se excluye un ID de máquina cuando falta su marca o un lugar de registro que permita distinguirla. |
| `exercises[].points[].estimate` | Mejor muestra del día. Epley para 2–12 repeticiones válidas: peso × (1 + reps ÷ 30). Una sola repetición conserva la carga observada con la etiqueta `recorded-single`. | Carga positiva y confirmada. Excluye series asistidas, configuraciones de solo completado y series principales de drop set y rest-pause. RIR se informa tal como se registró, sin ajuste de la fórmula. `rir: 0` es distinto de `rir: null`. |

## Unidades y variantes

Se usa la unidad de almacenamiento del perfil, con `1 lb = 0.45359237 kg`. Un pin de unidad visual por ejercicio ya se convierte al guardar y no se aplica de nuevo. El peso corporal no se añade al tonelaje externo. Una mancuerna por mano con dos manos y convención explícita se multiplica por dos. Un lado completado usa solo su carga. Para mancuernas y kettlebells con convención desconocida se conserva el rastro de carga como registrado, en una serie independiente. No aporta tonelaje ni e1RM. Si la unidad de almacenamiento es desconocida se omite la muestra de peso.

El ID del ejercicio realmente realizado prevalece sobre el de la alternativa prescrita. El agrupamiento distingue equipo, lado, marca de máquina o lugar registrado cuando falta marca, y convención normalizada. El ID de grupo es opaco. Los sets de un ejercicio excluido de progresión se conservan en el recuento de trabajo realizado, pero se omiten de la evolución por ejercicio. Para registros antiguos que solo marcan unilateralidad y carecen de la separación por lado, el núcleo no inventa el reparto de peso.

## Cobertura y comparación

Cada indicador incluye `value`, `observed` y `eligible`. En sesiones la muestra es el número de registros recuperados. En días y frecuencia el denominador son los días del rango. En duración se cuentan las sesiones con reloj válido. En series se cuentan resultados de filas o lados; para reps y volumen se cuentan dosis candidatas, incluidos descensos. La cobertura distingue fuente sin sincronizar, ventana vacía, disponible y parcial. El permiso ausente se representa con 403 sin métricas.

Las semanas se agrupan por el inicio semanal del perfil. `complete` exige siete días dentro del rango y terminados antes de hoy. `open` marca la semana que incluye hoy. Las comparaciones usan el período anterior inmediatamente contiguo de igual longitud. Se omiten en períodos abiertos, si existen registros sin fecha o si falta la cobertura de la métrica. Los conteos de sesiones incluyen parciales. Las comparaciones de duración, series, repeticiones y volumen requieren muestras completas para ambas ventanas. Cuando el valor previo es cero, se devuelve el cambio absoluto y el porcentaje queda nulo.
