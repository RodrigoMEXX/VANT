# VDS-006 — Coherencia y control de calidad
## Fuente de verdad (no es un segundo Design System)
VDS-001 y sus decisiones aprobadas tienen prioridad. Esta guía relaciona los fundamentos implementados con el control de calidad. Los tokens se consumen desde `frontend/src/design-system.css` (identidad) y `frontend/src/index.css` (semántica, controles y escalas existentes); no crear una hoja de fundamentos nueva. Los componentes de entrenador conservan sus funciones y el espacio de trabajo, reutilizando los mismos tokens.

| Decisión | Fuente/tokens actuales | Aplicación |
|---|---|---|
| Identidad | VDS-001, SVG locales en assets/vant/backgrounds | Signature para Home/Assessment/onboarding, ambient navegación, focus para entrenamiento/edición. Negro/grises de noche, plata neutra de día. Sin gradientes decorativos. |
| Superficies | --vds-ground, --vds-glass-solid/top/base/rim/highlight/shadow | Material para tarjetas y barras; fallback opaco; vidrio mesurado, no blur por fila. |
| Jerarquía | --vds-title-font (Hind Bold local), --fs-caption2/caption/footnote/subhead/callout/body/title3/title2/large y --lh-* | Encabezado 700; cuerpo, números y controles del sistema. Evitar tamaños nuevos cuando existe equivalente. |
| Texto | --label, --label-2, --label-dim; --label-3/4 no para texto de lectura normal | Contraste 4.5:1 texto normal, 3:1 grande. Probar con el fondo real, incluyendo composición de alpha. |
| Color | --acc/--on-acc para rellenos, --acc-ink para texto; --red/--green/--orange como relleno; --red-ink/--green-ink/--orange-ink/--gold-ink/--teal-ink/--blue-ink para texto | Semántica legible en ambos temas. No usar rojo de relleno para palabras pequeñas; no depender solo de color. |
| Geometría | --r-sm 8, --r 12, --r-card 14, --r-lg 16, --r-xl 22, --pad 16; --hair; --icon-stroke | Reusar escala del sistema; 44 CSS px como objetivo de hit área móvil (incluido espacio interactivo). Preservar densidad de la hoja de cálculo del coach con alternativa móvil de campos. |
| Movimiento | --ease (.32,.72,0,1), --fast 140ms, --med 220ms, prefers-reduced-motion | Respuesta breve al gesto; no animar todas las superficies; modal/sheet desde dirección coherente y sin saltos. |
| Navegación | VDS-002, 003, 004 y 005; safe areas en móvil y barra centrada en escritorio | No introducir una segunda barra o acciones duplicadas. Probar teclado y el regreso. |
| Marca | VANT en autenticación/splash, contexto de producto y compartir cuando aporte | Inicio atleta sin logo redundante, preservar iconos oficiales de integraciones, stickers pueden tener identidad propia y atribuciones requeridas se conservan. |

## Catálogo de reutilización
- .btn/.btn.sm, .chip y segmentos, .item/.lrow/.card, .sheet: reutilizar patrones de index.css y superficie VDS antes de inventar variantes.
- Componentes reales en components: Icon (iconografía unificada), Toast (feedback), VantStatus (anillos funcionales, Home abierto), MorningCheckin, ProfileSetup, ActuallyConnectWizard, ConnectSyncPilot, StartSheets, WorkoutSettingsSheet, RecoverySheet, StreakCalendar y CalendarFeed.
- Coach: TrainerPageHeader, ProgramWorkspace, WeekTabs, SessionCard, ExerciseGrid. Sus variantes densas pertenecen al editor; deben mantener lenguaje y tokens compartidos, no copiar la estructura de atleta.
- Studio: mosaico y stickers no se fuerzan a las superficies de la app. Marcar loading, datos ausentes y contenido no aplicable; respetar diseños aprobados y ocultación condicional sin fabricar métricas.
- Idioma: usar `t` con claves fuente en inglés y `tn` para cantidades; añadir ES en locale existente. No traducir, renombrar o reescribir nombres personalizados, valores persistidos ni IDs. Etiquetas accesibles, títulos, confirmaciones, estados vacíos y errores siguen el idioma de la app. Identificar casos donde el texto de errores provenga del servidor y tratar fallbacks de forma explícita.

## Gate de aceptación UI/UX por PR
1. Verificar identidad aprobada y superficie de origen. Capturar la versión base y el candidato con los mismos datos sintéticos, ruta, tema, idioma y perfil de navegador; identificar redirecciones y estados inestables.
2. Ver tamaños 320/360/390/430 CSS px (móvil) y escritorio con contenido largo. Distinguir navegador emulado de APK/WebView iOS/Android real: pruebas físicas de teclado, safe areas, permisos y PWA requieren dispositivos reales.
3. Contraste: revisar ratios de texto, controles, focus y estados en claro/oscuro; fondo translúcido requiere cálculo compuesto. Comprobar teclado, lector, nombres accesibles, reduced motion/transparency, targets y ausencia de overflow horizontal involuntario.
4. Interacción: abrir/cerrar, continuidad, errores, éxito, carga, sin datos y cambio de idioma; comparar capturas ya estables. No confundir aviso de red de un harness que bloquea escrituras con fallo real.
5. Mantener lógica y datos. Pruebas dirigidas antes/después, suite funcional, compilación y comprobación ES/EN; analizar cualquier fallo preexistente sin ocultarlo. Si un cambio no pasa el gate, no integrarlo.
6. Revisión crítica separada: cotejar el diff y capturas de módulos simultáneamente. Registrar lo que empeoró, iterar y volver a capturar. No aprobar por apariencia aislada o porque compile.
7. PR a la rama Staging aprobada; comprobar SHA desplegado, nueva captura y smoke test. No fusionar a producción. Informar de los módulos y plataformas no cubiertos, nunca sustituirlos por un aprobado global.

## Guardrails implementados en este lote
- `frontend/src/trainer/programs/ProgrammeLanguage.test.jsx` valida controles ES/EN y preservación de nombres de datos; el editor asignado tiene prueba English, los tests previos explicitan Spanish.
- `frontend/src/a11y-contrast-transparency.test.js`: los controles de borrado de programa/sesión usan --red-ink, no rojo de relleno, y el token de claro supera el 4.5:1 en la superficie neutra.
- Mantener tests existentes design-review, accesibilidad, VDS, locale-release y de comportamiento de programa. Sumar golden visual por módulo solo cuando exista fixture estable y revisión de los artefactos; no incluir capturas con datos reales ni credenciales en Git.

## Backlog explícito
Inventario progresivo de estilos hardcodeados, iconos duplicados y excepciones; migrar sólo con evidencia, en pequeños lotes. Verificación física y flujos especiales necesitan fixtures y dispositivos dedicados; no inferirlos de la emulación. El informe de esta intervención documenta resultados y límites reales.

### Auditoría de registro & acciones táctiles
- QuickEffortSlider: texto de numerales no seleccionados con --label legible, conservando los colores semánticos del track, thumb, badge y selección. No se cambia el modelo de esfuerzo ni el evento de guardado.
- WorkoutFinishMetrics: placeholder de nota con --label-2 y errores con --red-ink, sin alterar campos o el wheel.
- Editor coach en <=700 CSS px: semana, expandir sesión y borrar sesión tienen área mínima 44px; densidad desktop no cambia. Aserciones CSS, comparación de capturas y medidas de cajas reales en candidato de 360/390/1440.
- Mantener el contrato de release ES/EN. La deuda de paridad de otros idiomas se reporta (no se pretende haberlos traducido); plural nuevo tiene formas reales ru/uk/pl para conservar el contrato existente. No alterar el workflow de release ni los guardrails.

### Lote 02 — editor de plantillas y vista del atleta
- P1: editor, vista cliente, controles de dosificación, selección, series variables y buscador de ejercicios mostraban etiquetas ES en sesión EN; usar el sistema de traducciones existente (ES/EN de lanzamiento), claves fuente EN y etiquetas de accesibilidad. No renombrar datos personalizados, IDs ni valores de persistencia. Las cantidades deben tener singular/plural correctos en ES/EN.
- P1: acciones de selección fuera del área visible al desplazarse por la vista móvil de campos. Mantener barra de selección sticky en el flujo, respetar safe area y cabeceras; conservar desplazamiento horizontal propio de la hoja de cálculo. No fijar barras adicionales cuando no hay selección.
- P2: unificar el color de borrado con `--red-ink` y targets de 44px en móvil para selección y acciones de series variables; mantener densidad de escritorio. Evitar corte del encabezado de bloque; 68px de ancho de columna. Los grupos vacíos nunca deben mostrar `undefined` como texto.
- Criterios de aceptación: capturas equivalentes de plantilla y vista cliente en 360/390/1440, claro/oscuro; texto EN coherente sin traducir nombres de datos, toolbar visible tras seleccionar y desplazar, target medido >=44px en móvil, sin overflow en documento y scroll intencional sólo en tabla; paneles de series variables y búsqueda sin texto sin resolver. Validar cambios de idioma, a11y y comportamiento de editor, conservar semantics y datos. Pruebas de regresión dirigidas en ExerciseGrid, ProgramEditor y a11y-contrast-transparency. Verificar safe area en dispositivo físico por separado.

### Lote 03 — sheets de publicación, asignación y alternativas
- P1: los portales de coach no heredan los aliases de .trainer-workspace. En las hojas específicas de asignación/publicación, enlazar --text/--muted/--line/--card/--acc-text a los mismos tokens VDS; comprobar colores computados después de fijar tema, no asumir herencia. CTA usa --on-acc, errores --red-ink.
- P1: mantener acciones del diálogo disponibles durante el scroll de listas de atletas. Footer sticky en estas hojas, con fondo del sheet y borde semántico; probar que la última fila sigue visible y pulsable, que el teclado y safe area funcionen, que la acción se deshabilite sin selección. No fijar todos los modales globalmente.
- P2: usar búsqueda a todo el ancho con label visible, min 44 px en móvil, mensaje vacío localizado, controles nativos de selección con el acento del producto y estilo deshabilitado del coach.
- Todo copy visible/aprobado sigue idioma activo; assignmentSkippedReason reutiliza traducciones y conserva diagnósticos no mapeados. No cambiar las operaciones de publicación/asignación, semanas, identidades, permisos ni payloads. Alternativas sin nombre no llevan separador huérfano.
- Pruebas dirigidas: AssignProgramSheet, PublishUpdateSheet, ApprovedAlternatives, a11y-contrast-transparency; verificar resultados ES/EN, 360/390/1440 y ambos temas. No hacer asignaciones reales en captura; selección temporal y scroll solamente. Casos de teclado y safe area nativos quedan separados.
