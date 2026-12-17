# VANT · Pruebas del paquete 2B

| Verificación | Resultado |
|---|---|
| Vitest | 354 pruebas aprobadas en 35 archivos |
| Node · API y módulos del entrenador | 75 pruebas aprobadas |
| Node · integración HTTP del entrenador | 11 pruebas aprobadas |
| Vite | Compilación de producción completada |
| OpenAPI | YAML válido, ruta de rendimiento presente |
| Git | `git diff --check` correcto |

## Cobertura específica

- Prueba de Core con 121 sesiones, dobles turnos y un único cálculo determinista del rango.
- Prueba HTTP con 110 sesiones, conteo igual al historial autorizado completo y validación de los indicadores, la línea de tiempo y la evolución contra el consumidor directo del núcleo. Revocación de cada grant por separado.
- Fixtures de kg/lb, mancuernas por mano y totales, series de cada lado, calentamientos, RIR 0 y ausente, drop sets, rest-pause, cardio, duraciones inválidas, registros parciales, equipos y variantes.
- Epley con límite de repeticiones, una repetición observada, rangos equivalentes, semanas completas y abiertas, ausencia de base y base explícita cero.
- Cambio de atleta con respuesta pendiente, permisos revocados, reintento de carga, rango personalizado, períodos predefinidos y apertura del historial desde las series.
- Regresión de 1A–2A, del calendario de 1C, de las vistas compartidas del atleta y de los helpers originales de fuerza y unidades.

## Navegador y rendimiento

Navegador integrado de Codex, con atletas sintéticos. Se verificó el ancho de la ficha en 1440 y 390 px en ambos temas. También se examinó el layout móvil a 320 px. Se comprobaron el rango de 90 días, un rango personalizado abierto, los enlaces a Entrenos y el cambio de atleta. Las cuatro capturas corresponden a los datos sintéticos del mismo atleta en el rango de 28 días. No se usaron dispositivos físicos.

Una medición local de cinco consultas directas al núcleo con 5.000 sesiones y 100.000 series devolvió 334, 219, 283, 420 y 230 ms. La medición excluye HTTP y lectura de disco.

## Comandos

Desde la raíz:

```sh
node --test api/test/trainer-{analytics-core,workout-history,agenda,assigned-plan,program-assign,program-update,program-schema,ops}.test.js api/test/{trainers-core,supervised-early-workout}.test.js
BIND_HOST=127.0.0.1 node --test api/test/server-trainer-dashboard.test.js
```

Desde `frontend/`:

```sh
node node_modules/vitest/vitest.mjs run --maxWorkers 3 --hookTimeout 45000 src/trainer src/App.trainer-workspace.test.jsx src/views/Trainer.test.jsx src/views/MyTrainer.test.jsx src/components/TrainerPhotos.test.jsx src/components/StartSheets.test.jsx src/views/Library.test.jsx src/lib/trainer-api.test.js src/lib/workout-structure.test.js src/lib/onerm.test.js src/lib/units.test.js src/lib/workout-model.test.js
node node_modules/vite/bin/vite.js build --configLoader runner
```

La prueba heredada de estructura usa el fixture versionado `docs/projects/workout-visualizer/04_CASOS_PRUEBA.json` de `50ee2537`, copiado solo al espacio de prueba. Algunos mocks del frontend intentan acceder al puerto por defecto y registran diagnósticos EPERM del sandbox. Las aserciones aprobadas y los resultados HTTP se verificaron por separado.

## Paquete 2C · Resultados

| Verificación | Resultado |
|---|---|
| Vitest · regresión 1A–2B y casos 2C | 522 aprobadas en 41 archivos |
| Vitest · Calendario y Rendimiento tras el último ajuste | 9 aprobadas en 2 archivos, incluidas en la selección anterior |
| Node · módulos de API | 81 aprobadas |
| Node · integración HTTP del entrenador en loopback | 12 aprobadas |
| Vite · compilación de producción | Aprobada. Avisos de importación dinámica también importada de forma estática en el escáner existente |
| OpenAPI y control de cambios | YAML legible con ambas rutas de ocurrencia. `git diff --check` correcto |

Se ejecutó `vitest run` sobre `src/trainer` y las pruebas de rutas, entrenador, historial, inicio, biblioteca, sincronización y fuerza. La comprobación final acotada ejecutó `vitest run src/trainer/calendar src/trainer/performance`. Las pruebas de API ejecutaron `node --test` para ocurrencias, Core, historial, agenda, plan asignado, asignación, actualizaciones, esquema, operaciones, grants y entrenamientos supervisados. La integración usó `BIND_HOST=127.0.0.1 node --test api/test/server-trainer-dashboard.test.js` con almacenamiento temporal. La compilación usó `vite build --configLoader runner`.

Los casos sintéticos cubren dos turnos, separación por programa y atleta, ejecución parcial, excusa, vencimiento y revocación de grants. También cubren reprogramación con revisión histórica, pausa y reanudación, sincronización posterior e idempotencia, sesiones adicionales, histórico sin vínculo, dosis con cobertura parcial y cambios de atleta y período.

Se inspeccionó la ficha a 320, 390 y 1440 px en ambos temas, con nombres largos y acceso al detalle. Las cinco capturas están en `capturas/` dentro del ZIP. La validación visual se hizo en navegador de escritorio con anchos emulados y perfiles sintéticos.

## Paquete 2D · Resultados

| Verificación | Resultado |
|---|---|
| Frontend · Vitest, regresión 1A–2C y casos 2D | 647 aprobadas en 51 archivos |
| API · Node, contratos, módulos de entrenador y tokens | 96 aprobadas |
| API · integración HTTP, dashboard, revisión de datos y tokens | 22 aprobadas en loopback con almacenamiento temporal |
| Vite · compilación de producción | Aprobada, con avisos del empaquetador de tamaño e importaciones de módulos compartidos |
| OpenAPI y estado de cambios | YAML legible con la ruta de Rendimiento. `git diff --check` correcto |

Se ejecutaron Vitest sobre Coach Workspace, inicio, historial, cierre, permisos, construcción de entrenamientos y sincronización; `node --test` sobre el núcleo, ocurrencias, datos del entrenador y tokens; y `vite build --configLoader runner`. Una prueba de crecimiento del historial alcanzó el límite de preparación de 45 segundos en la primera ejecución paralela con la compilación. La suite completa pasó con el límite de preparación de 120 segundos.

Los casos sintéticos verifican 30 min × RPE 6 = 180 UA, RPE cero, ausencia, rechazo de valores fuera de escala, duración inválida o incierta, corte tardío de circuitos, dos sesiones en un día, parciales, libres y supervisadas vinculadas. Las pruebas también comprueban corrección, combinación offline, reintento, escrituras antiguas, períodos incomparables, cobertura parcial, permisos revocados y conservación de adherencia y dosis.

La revisión de navegador cubrió captura tras el cierre y corrección en Historial. Incluyó el cero explícito y el guardado previo a la valoración. Rendimiento mostró la gráfica diaria y semanal y el desglose por sesión y modalidad. Se inspeccionaron 390 y 1440 px en ambos temas y el contenedor de carga a 320 px. El ZIP incluye ocho capturas de estos flujos con perfiles sintéticos. Los anchos móviles se emularon en el navegador.

## Paquete 2E · Regresión y preparación del piloto

| Verificación | Resultado |
|---|---|
| Vitest · frontend | 918 aprobadas en 55 archivos |
| QuickRIR · gesto y modelo | 6 casos aprobados en la suite de frontend |
| Node · unidades de API | 96 aprobadas |
| Node · integración HTTP | 22 aprobadas en loopback |
| Vite y Git | Compilación de producción aprobada, con avisos de empaquetado. `git diff --check` correcto |
| Restauración sintética | Archivos idénticos al extraer el respaldo, lecturas analíticas idénticas en dos perfiles y API iniciada sobre la copia con `/api/health` en estado escribible |

Se ejecutó la suite de Coach Workspace, constructor y asignación, ejecución y registro de series, historial, QuickRIR y Session RPE, calendario, ocurrencias, adherencia, dosis, carga interna, comparación, permisos, sincronización y clientes antiguos. En la primera ejecución amplia, el plazo de 5 segundos expiró en la prueba de historial. También se detectó un acceso a una ocurrencia ausente en una sesión libre. Tras extender el plazo de las pruebas y corregir el acceso, pasó la suite completa.

Las pruebas de interacción comprueban apertura sin valor, confirmación de cero con teclado, previsualización al arrastrar, cancelación de puntero y confirmación única al soltar. Las pruebas de rendimiento verifican el nombre completo y un cambio de +10.200 % con base de 1 y diferencia de +102, además de la distinción entre cero y ausencia. Las integraciones verifican sesiones supervisadas y parciales, permisos revocados, ediciones y reintentos.

En navegador se confirmaron los valores 0, 5 y 10 en tema claro y oscuro a 390 px, la confirmación al soltar, la restauración al cancelar y el ajuste a 320 px. Rendimiento se revisó a 1440 px. El ZIP incluye siete capturas de los flujos con datos sintéticos. Queda pendiente la verificación de WebViews y de un despliegue de ensayo de Railway.
