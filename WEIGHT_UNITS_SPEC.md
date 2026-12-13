# VANT Smart Weight Units

Estado: implementación preparada para revisión local. Base: `origin/pilot` en `448cacd2`.

## Comportamiento

- El encabezado de peso alterna entre kg y lb con un toque. La selección se guarda con el entrenamiento activo, incluso al recargar sin conexión. El atleta puede cambiarla entre series o ejercicios. La preferencia del perfil sigue siendo la unidad inicial de una sesión sin elección temporal.
- La conversión de la vista se hace desde la carga sin redondear. Cambiar de unidad no modifica series, prescripciones ni marcas guardadas. Un campo vacío no representa una carga registrada y cero sigue siendo válido.
- El historial permite alternar la vista y consultar el valor original cuando esté disponible. El constructor conserva su cuadrícula y sus reglas de prescripción.

## Diseño propuesto

Reutilizar la frontera de lectura y escritura de `ex-unit.js` y las funciones de `units.js`. Mantener el selector permanente por ejercicio para el resto de la aplicación. Cuando hay una selección temporal de sesión, esta prevalece en la captura de cargas.

Registrar las nuevas cargas explícitas con el número y la unidad de entrada. La unidad canónica es kg, derivada con `1 lb = 0.45359237 kg`. Se mantiene `w` como proyección numérica en la unidad del perfil para la lectura en clientes existentes. La fuente de verdad se guarda en la misma serie que la carga, incluidas las cargas independientes por lado y las descendentes. La representación canónica puede derivarse del par original sin persistir una tercera copia. Al guardar una edición de reps o RIR se conserva la carga con su unidad original. Cuando se edita el peso se registra el nuevo par.

El cambio permanente de preferencias reconstruye la proyección `w` desde la carga original. Para un registro anterior con unidad confirmada, la primera conversión exacta conserva su magnitud numérica conocida, no intenta recuperar precisión perdida anteriormente. Los cambios en el modelo, la limpieza de entradas y la sincronización deben tratar la carga y su procedencia como un mismo valor. Una edición de `w` por un cliente anterior puede invalidar la procedencia si ambas dejan de concordar. Las prescripciones conservan su unidad y base original para que alternar la vista no cambie la instrucción del entrenador.

Alternativas evaluadas: guardar exclusivamente kg obligaría a cambiar en bloque a todos los lectores y haría que los clientes anteriores interpreten kilos como libras. Conservar solo `w` evita ese problema, pero no permite saber en qué unidad se introdujo la carga y depende de conversiones sucesivas al cambiar preferencias. La representación aditiva mantiene el contrato de lectura y permite cálculos normalizados.

## Compatibilidad histórica

| Registro | Tratamiento |
| --- | --- |
| Tiene valor y unidad de entrada válidos | Derivar kg del original y presentar en la unidad elegida. |
| Se conoce su unidad por el contrato histórico del perfil o por metadatos de importación | Usar la magnitud conocida. Identificar la unidad como inferida cuando no se conoce la unidad de entrada. |
| Falta una unidad fiable o hay referencias contradictorias | Mostrar el valor sin atribuirle una unidad, marcarlo como ambiguo y excluir su carga de comparaciones y totales normalizados hasta poder resolverla. |

No se reescriben datos ambiguos ni se intenta reconstruir cuál era el disco o mancuerna física a partir del redondeo anterior. Se conserva el flujo existente para cardio, distancia, velocidad y tiempo, así como el significado de carga por mancuerna, lado o equipo.

## Cálculo y verificación

En la frontera de Analytics Core, priorizar la carga canónica y mantener el factor de carga externa ya existente. Aplicar el mismo criterio a los lectores de historial, e1RM, récords, Performance Center y VANT Reports. Preservar las fórmulas y comparar con una tolerancia coherente para que una conversión de vista no genere una marca.

Probar 135 lb → 61.23496995 kg, 60 kg → 132.2773573 lb y diez repeticiones de 135 lb → 612.3496995 kg·rep para carga total. Cubrir cambios de vista repetidos, registros y ediciones en unidades mixtas, prescripciones, sesión offline, datos antiguos y ambiguos, reconciliación con clientes antiguos, informes y discreción del redondeo visual. Verificar con perfiles sintéticos el selector en ambas unidades y el historial convertido. Entregar las capturas, cambios de código y documentación, roadmap actualizado y ZIP para revisión.

## Implementación y compatibilidad

- La sesión activa guarda `weightInputUnit: 'kg' | 'lb'`. Esta elección se aplica a todos los ejercicios al activar el selector. En una sesión sin elección temporal se sigue respetando la configuración existente por ejercicio y de perfil.
- La serie mantiene `w` en la unidad del perfil y añade `loadInput: { value, unit }` al registrar o cambiar la carga. Las cargas por lado y descendentes pueden llevar su propio par. El valor normalizado se calcula, no se duplica en el registro. Si un cliente anterior modifica `w` y los valores dejan de coincidir, Analytics usa `w` solo si la unidad de almacenamiento se conoce.
- Una serie antigua sin procedencia usa la unidad de almacenamiento explícita, si existe. Si falta al convertir el perfil, el número permanece intacto y la serie recibe `loadUnitUnknown: true`. Una unidad histórica que un cliente anterior etiquetó mal es indistinguible sin información externa. No se reconstruyen ni se corrigen automáticamente esos datos.
- Las cargas de series y prescripciones se convierten sin redondear a discos. El inventario, los incrementos y el peso corporal conservan sus reglas existentes. El selector del historial permite cambiar la presentación sin escribir en el registro.
- La validación offline se realiza con estado serializado y con la fusión real del repositorio. Quedan por comprobar la sincronización con una versión anterior instalada y la experiencia en un dispositivo físico. Las pruebas del informe cubren los datos que consume la exportación, no una inspección visual de todos los formatos exportados.
