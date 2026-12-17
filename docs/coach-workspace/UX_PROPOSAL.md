# VANT · Arquitectura de información y propuesta UX

Propuesta conceptual para revisión. Los destinos actuales se basan en el [inventario de rutas](./AUDIT.md#rutas-y-componentes). Las métricas de cada vista siguen el [contrato de datos](./METRICS_INVENTORY.md).

## Navegación

| Destino evaluado | Dónde entra y por qué |
|---|---|
| **Overview · Inicio** | Mantener `/trainer/home` y convertirlo en la cola de decisiones del día. Mostrar pocas cifras, cada una con período y acceso a las filas que la explican. |
| **Athletes · Atletas** | Mantener directorio, selección y espacios de gimnasio. La ficha contiene el centro de rendimiento individual; compartir enlaces directos a sus secciones. |
| **Analytics · Analítica** | Empezar con una vista de equipo desde Inicio y una pestaña Rendimiento desde la ficha. Incorporar un destino propio cuando haya series agregadas, filtros y comparaciones recurrentes. Preservar los filtros relevantes al pasar a un atleta. |
| **Programming · Programas** | Mantener Programas como nombre del destino operativo y sus rutas. Preservar borradores, versiones, plantillas, publicaciones, asignaciones y edición individual existente. |
| **Calendar · Calendario** | Mantener ruta. Agenda por defecto en móvil, semana o agenda en escritorio cuando exista rango válido. Filtros por atleta y programa; una fila abre el detalle de ocurrencia. |
| **Reports · Informes** | Abrir desde Rendimiento y Analítica con el rango y contexto actuales. Destino propio cuando existan generación repetida, historial y permisos de exportación claros. Reusar componentes de informe personal siempre que los campos salgan de proyecciones del entrenador. |
| **Library · Biblioteca** | Mantener catálogo compartido como zona de exploración y búsqueda contextual desde Programas. El encabezado de selección indica qué sesión recibe el ejercicio. |
| **Ajustes y cambio de espacio** | Mantener Ajustes, cuenta y gimnasio accesibles. Conservar contexto explícito de regreso al entrenador al entrar a rutas compartidas. |

**Recomendación.** Mantener los seis destinos del piloto y las rutas existentes durante las dos primeras fases. Usar «Inicio · Atletas · Programas · Calendario · Más» en móvil si el prototipo pasa pruebas de navegación. «Más» contiene Biblioteca, Ajustes y cambio de espacio. En escritorio, un solo shell con icono, texto y estado activo, y subnavegación dentro de la ficha. La lista de siete destinos propuesta es viable cuando Analítica tenga consultas propias y exista gestión recurrente de informes; exponerlos desde el primer día añadiría rutas con poco contenido y obligaría a cambiar de contexto durante el seguimiento.

## Dashboard colectivo

Orden de lectura y acción:

1. **Período y grupo.** Encabezado con fecha del grupo o fecha observada, contexto de gimnasio o grupo permitido y rango. Restablecer filtros en un paso. Conservar período y contexto al abrir una fila, volver y compartir una ruta.
2. **Decisiones pendientes.** Atleta, motivo, fecha, estado de dato y acción contextual. Ejemplos: «Abrir solicitud» lleva a la petición real; «Revisar dos sesiones» abre las ocurrencias con cobertura; «Consultar última sesión» lleva al registro. Si coinciden varias señales del mismo atleta, agrupar con motivo principal y detalle. Prioridad por urgencia operativa, antigüedad y reglas explícitas; evitar generar alertas para una disciplina sin datos suficientes. Conservar las notificaciones ya existentes.
3. **Agenda del día.** Mostrar turno, atleta, disciplina si está identificada y sesión. Separar próxima, realizada, parcial, reprogramada o vencida cuando se pueda verificar. Abrir una ocurrencia e indicar estado de edición, permisos y variante de plan. Si la identidad es ambigua, ofrecer «Ver plan del atleta».
4. **Banda de indicadores.** Atletas vinculados elegibles, sesiones registradas, días previstos y alertas accionables. Mostrar en una capa posterior adherencia verificada y cobertura. Ofrecer drill-down a registros y mostrar contexto de semanas abiertas. El resumen transversal de un equipo híbrido usa conteos y cobertura comunes; las cargas permanecen por disciplina.

## Centro de rendimiento individual

- **Cabecera.** Atleta, estado de vínculo, disciplina y programa/versión cuando se conocen, última sincronización si está disponible y rango. Principal «Ver próxima sesión» o «Revisar sesión» según contexto; edición de plan y acciones de vínculo en menús con nombre específico y alcance claro.
- **Resumen.** Próximas decisiones, registros recientes y métricas esenciales con definiciones y muestras. **Entrenos** contiene historial filtrable y expandible; **Plan** abre sesiones instaladas por semana y conserva las acciones actuales; **Rendimiento** permite comparar por disciplina y período; **Cuerpo**, **Notas** y **Actividad del entrenador** aparecen según permisos y contexto. Evitar duplicar el historial en Rendimiento: cada punto abre las sesiones subyacentes.
- **Seguimiento por ejercicio.** Mostrar prescrito frente a ejecutado en dimensiones compatibles, con indicador de dato parcial y sustitución. Una edición de plan abre vista previa y confirmación existentes; conservar sesión seleccionada y el retorno al calendario o al historial.
- **Comparación.** Selector de dos rangos o bloques válidos. Mostrar tablas con unidades, diferencias y cobertura antes de habilitar gráficos. La gráfica tiene descripción y valores consultables. Una comparación no disponible explica qué dato falta.

| Disciplina | Indicadores iniciales | Drills de seguimiento |
|---|---|---|
| Fuerza | Serie de e1RM con fórmula visible, tonelaje por variante, series y RIR registrado | Últimas exposiciones comparables, PR por tipo, dosis de la sesión. |
| Atletismo y sprint | Exposiciones por distancia y tiempos medidos por rep, mejor y dispersión entre repeticiones comparables | Protocolo, método, distancia, parciales y recuperación entre reps si se registra; separar cada evento o modalidad. |
| Running | Distancia semanal, tiempo en movimiento o transcurrido etiquetado, ritmo ponderado, intervalos | Fuente, tipo de terreno o sesión si se conoce, laps con duración y distancia. |
| HYROX y ATHX | Tramos de carrera, estaciones y transiciones, con métricas propias de cada formato | Benchmark del mismo protocolo y división, con carga, penalización y tiempos separados cuando se capturen. |
| Híbrido | Sesiones y tiempo por modalidad, adherencia verificada y sRPE con cobertura | Desglose por modalidad. Volumen de fuerza, distancia de carrera y sRPE se leen en escalas distintas. |

## Interacciones, estados y verificación visual

| Superficie | Comportamiento propuesto |
|---|---|
| Directorio y seguimiento | Buscar por nombre con entrada real, ordenar, mostrar resultado de filtros y facilitar limpiar. Si no hay atletas, botón de invitación según capacidad; la bandeja muestra pendientes y permite abrirla cuando esté vacía. Usar fila seleccionable y casilla explícita para lote. |
| Historial y agenda | Conservar rango y consulta al regresar. Cuando se pueda identificar la sesión, abrir detalle en una acción. Sesiones del mismo día se distinguen con turno/hora y estado. Si la consulta falla, mantener filtros y ofrecer reintento en el sitio. |
| Constructores a distintos tamaños | Título y estado de guardado visibles en 320–390 px. Acciones envuelven y asignación queda alcanzable. Tabla desplazable en su contenedor para tablet/escritorio; edición por fila o sección en móvil, con los mismos campos y navegación. Mantener teclado, pegado, alternativas, circuitos y controles de semanas. |
| Carga y vacío | Reservar la geometría del encabezado y de las regiones. Anunciar carga sin vaciar los filtros. Distinguir «sin atletas», «sin coincidencias», «sin registros», «sin plan», «fuente desactualizada» y «dato no compartido». Usar nulo y explicación breve en lugar de 0 cuando aplique. |
| Error, revocación y edición | Reintento inline y acción principal deshabilitada durante envío. Al cambiar atleta, retirar la ficha anterior mientras llega la nueva credencial de datos. Ante revocación, limpiar datos afectados y mantener una salida segura. Diferenciar borrador local, guardado, error, versión publicada y recuperación. |
| Identidad y accesibilidad | Heredar superficies, tokens tipográficos, radios, foco, segmentados y hojas de VANT; usar el acento con una variante de tinta legible en el tema efectivo. Acompañar color con texto y un destino de acción. Objetivos de diseño: 4.5:1 para texto normal, 3:1 para controles e indicación de foco, y 44 px en acciones táctiles principales. Probar tabulación, zoom, regreso del foco, anuncios y movimiento reducido; comprobar tema claro/oscuro e idioma en anchos 320, 390, 768 y 1440 px. |

### Flujos de aceptación de diseño

1. Buscar a un atleta por teclado, seleccionar, revisar un entreno y volver al mismo filtro.
2. Abrir una alerta y ver la sesión o solicitud concreta, con fecha y razón visibles.
3. Abrir un turno de agenda, revisar la prescripción y, si hay permiso, llegar a la vista previa de edición.
4. Crear o reabrir un programa, completar una fila y llegar a Asignar en móvil con estado de guardado visible; mantener la selección ante un error recuperable.
5. Comparar dos rangos del mismo atleta y explicar qué muestras producían el cambio; probar ausencia de plan, falta de permiso y cobertura parcial.
6. Configurar apariencia o cambiar al espacio de atleta y volver al entrenador con navegación clara.

[Capturas locales y observaciones](./AUDIT.md#recorrido-local-y-capturas) · [Secuencia de implementación](./ROADMAP.md)
