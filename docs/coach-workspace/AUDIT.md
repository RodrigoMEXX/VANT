# VANT · Auditoría del espacio del entrenador

11 de diciembre de 2026 · Arquitectura, producto, datos y UX

El piloto ya separa la gestión de atletas, programas y calendario. Las prioridades son recuperar la búsqueda por nombre, hacer operable el constructor en móvil y corregir la interpretación de la adherencia. El historial existe y se puede consultar, pero la agenda pierde la sesión al abrir la ficha y las métricas del entrenador y del atleta siguen reglas distintas.

## Alcance y evidencia

- **Checkout de trabajo.** `e4a68a94` con cambios locales preexistentes. `frontend/src/App.jsx` monta `Trainer.jsx` en `/trainer` y `/trainer/m/:id`. En esta base se revisaron los cambios locales pertinentes de acceso administrado, actividad e integraciones.
- **Piloto reproducido.** `4a679ebe`, referencia local de `origin/pilot` al revisar. Se ejecutó una copia temporal de este código con Vite y la API real, dos atletas y un entrenador ficticios, historial sintético y un programa publicado asignado por la API. Navegación en el navegador integrado con muestras de 1440 × 900 y 390 × 844 CSS px, tema claro, español y acento verde de la configuración de prueba. Las capturas de página completa pueden ser más altas que el viewport. El SHA que ejecuta producción quedó sin verificar.
- **Referencias.** Las rutas bajo `frontend/src/trainer/` y los módulos de programas bajo `api/trainers/` corresponden al piloto. Se pueden consultar mediante `git show 4a679ebe:<ruta>`. Cuando una capacidad depende de otra referencia, se señala expresamente. El [plan](./PLAN.md) y el [prototipo](./PROTOTIPO.html) anteriores conservan su carácter de propuesta.
- **Límites.** No se verificaron producción, dispositivo físico, tema oscuro, lector de pantalla, teclado de extremo a extremo ni las variantes de gimnasio y acceso administrado en navegador. Biblioteca, Ajustes, asignación desde la UI y edición instalada se inventariaron por código y pruebas. El capítulo de datos usa campos y fixtures del repositorio, sin inspeccionar perfiles reales.

## Rutas y componentes

| Ruta del piloto | Componentes principales y origen de datos |
|---|---|
| `/trainer`, `/trainer/home` | `TrainerShell` aplica rol/configuración, elección de espacio en `workspace.js` y redirecciones. `TrainerHome` combina miembros de la API con asignaciones y programas del perfil del entrenador. |
| `/trainer/athletes`, `/trainer/athletes/:id` | `Trainer.jsx` conserva directorio, búsqueda, filtros, selección, gimnasio, invitaciones y solicitudes. `TrainerMember` muestra Resumen, Entrenos, Plan, Cuerpo, Notas según permiso y Tú. `TrainerSheets`, `TrainerPhotos` y `CoachScheduleRequests` manejan acciones contextuales. `?gym=…` cambia el contexto del directorio. `/trainer/m/:id` redirige preservando la consulta. |
| `/trainer/programs`, `/trainer/programs/:id` | `ProgramList`, `ProgramEditor`, `ExerciseGrid`, `WeekTabs`, `SessionCard`, `AssignProgramSheet`, `PublishUpdateSheet`, `AthletePreview`; estado y recuperación en `programs/store.js` y `model.js`. `?athlete=…` precarga el contexto del destinatario. Desde la ficha, `AthleteProgramSheet` y `AssignedPlanEditor` abren y modifican la instalación autorizada. |
| `/trainer/calendar` | `TrainerCalendar` y `dashboard/selectors.js`. Agenda de 14 días según asignación activa y versión publicada, fecha, semana inicial y modalidad de inicio. La selección abre la ficha general. Una asignación sugerida puede entrar al calendario antes de su aceptación. |
| `/trainer/library`, `/trainer/settings` | Reutilizan `views/Library.jsx` y las vistas compartidas de Ajustes. El constructor tiene búsqueda contextual y autocompletado para insertar ejercicios. |
| Espacio del atleta | `/home`, `/plan`, `/history`, `/stats`, `/library`, `/my-trainer`; `/coach` y pantallas de configuración del entrenador IA son otra superficie. `Stats.jsx` y el informe personal ya contienen cálculos útiles para un contrato común. |

**Sistema de diseño.** `frontend/src/index.css` aporta superficies, textos, acento, espaciado, radios y tipografía. `components/ui.jsx` aporta `Button`, `Row`, `Section`, `SearchField`, `Segmented`, `TextField` y selección. `Icon` y las hojas globales completan el sistema. En las capturas, el atleta usa barra inferior con iconos y una acción primaria clara en Inicio. El entrenador usa menú de texto, KPI en tarjetas y un patrón de listas distinto entre Inicio y Atletas. El verde corresponde a la muestra de configuración, por lo que la propuesta usa los tokens del tema efectivo y las preferencias de VANT.

## Datos y consulta

| Entidad | Persistencia y relación |
|---|---|
| Cuenta, gimnasio y vínculo | `api/server.js`, `trainers/org-store.js`, `permissions.js`, `trainers/scopes.js`. Cuentas en `db.json` y gimnasios, staff, códigos y grants en `org.json`. Un grant conecta atleta con entrenador o responsable de gimnasio. Tiene estado, categorías/niveles y consentimiento. |
| Estado deportivo | Documento `state-<id>.json` por perfil, con revisión de sync, marcas de edición y compatibilidad con registros antiguos. `workouts[]` tiene ID, fecha, inicio/fin, origen de rutina, entradas por ejercicio, series, PR y, según registro, notas, medios y contexto de prescripción. Series por modo con repeticiones/carga, tiempo, distancia, velocidad, RIR/RPE, estado y lados cuando se registran. `bodyweight`, `measurements`, `dayNotes`, `dayPhotos` y `activities` son colecciones distintas. |
| Plan y programación | `routines`, `week`, `dayPlan`, `schedule`, `queue` o rotación resuelven el plan efectivo. En piloto, `trainerPrograms` del entrenador guarda borrador y versiones publicadas, con semanas → sesiones → prescripciones. `trainerProgramAssignments` registra destinatario, versión y estado, inicio y semana inicial. `program-compile.js` instala rutinas y programa nativo en el atleta con trazas de origen. `program-update.js` y `assigned-plan.js` protegen trabajo completado y gestionan excepciones; el manifiesto y la instalación son objetos distintos. |
| Actividad importada | `activities` puede incluir deporte, duración, distancia, fuente y campos adicionales según importador. `lib/activities.js`, `health-sync.js`, `fit-import.js` y `api/integrations/` dependen de la rama, configuración, dispositivo y ruta de importación. Las proyecciones de entrenador revisadas omiten esta colección. |
| Trazabilidad | `api/consent.js`, `trainers/routes.js`, `dashboard-routes.js`, `ops.js` enlazan consentimiento, bitácora, bandeja, cambios y material de deshacer. Los datos se escriben por el flujo de sincronización del perfil. |

| Consulta o acción | Contrato disponible |
|---|---|
| Perfil propio | `GET /api/config` informa capacidades y roles. `GET/PUT /api/data` y `GET /api/data/rev` sincronizan el perfil de la sesión; el PUT incluye control de revisión. Los programas del entrenador usan ese estado en piloto. |
| Entrenador | `GET /api/trainer` para vínculos/códigos/solicitudes. `GET /api/trainer/members?today=&inactive=` para lista y resumen. `GET /api/trainer/member?id=&today=&before=&limit=` para proyección por categoría; 20 entrenos por defecto, hasta 100. `GET /api/trainer/member/photo?id=&hash=` vuelve a comprobar acceso y pertenencia del medio. |
| Entrenador, escrituras | `POST /api/trainer/ops`, `/assign`, `/comment`, `/codes`, `/codes/revoke`, `/requests/answer`, `/disconnect` y `/leave-gym`; las rutas completas tienen prefijo `/api/trainer`. En piloto, `POST /api/trainer/program/assign`, `/api/trainer/program/update` y `GET/POST /api/trainer/assigned-plan` (consulta, previsualización y guardado). Solicitudes de cambio en `api/trainers/schedule-requests.js` y cliente `trainer-api.js`. |
| Gimnasio y atleta | `GET /api/gym`, `POST /api/gym/code` y `/api/gym/staff`. `/api/sharing` y subrutas de código, conexión, niveles, revocación, bandeja, vista previa, bitácora y deshacer. Acceso gestionado en las rutas `/api/admin/managed/*` y `/api/managed/withdraw` del checkout revisado. |
| Rendimiento e informes | `summarize` y `project` en `api/trainers/projections.js` entregan resúmenes y detalle. La cobertura exacta y fórmulas están en el [inventario](./METRICS_INVENTORY.md). El atleta tiene `Stats.jsx`, `ReportSheet.jsx`, `report.js` y `report-print.js`. El piloto carece de endpoint y pantalla propios de analítica e informes de entrenador. |

## Acceso y aislamiento

- El shell facilita la navegación. El servidor resuelve sesión, capacidades, presupuesto y grant por actor, miembro, categoría y acción. `off` omite la categoría; los niveles efectivos `view`, `suggest` y `apply` dependen de cada categoría. Se filtran fotos y notas con permisos específicos. Las rutas de operaciones vuelven a comprobar nivel y devuelven resultados por destinatario. Una sugerencia pasa por el consentimiento del atleta antes de aplicar. Un tercero sin vínculo recibe 404; el detalle de un vínculo previo sin acceso puede devolver 403.
- Responsable de gimnasio y entrenador individual tienen permisos distintos. En el modo de responsable por fila, el permiso se deriva de un grant propio de lectura; el modo de acceso administrado aplica visibilidad y vigencia adicionales. Ser entrenador, líder o administrador del mismo sistema no constituye por sí solo una autorización de consulta de analítica. Los roles y banderas observados varían por instancia.
- `metrics` ya concede señales derivadas del historial y plan (conteos y días previstos), con menos detalle que compartir `workouts` y `plans`. La ficha combina categorías autorizadas; una métrica nueva debe declarar sus permisos de origen y el nivel de detalle aprobado. Priorizar el filtrado por grant antes de agregar. Volver a autorizar al abrir detalle o generar un informe y descartar datos anteriores de la vista al cambiar de atleta.
- La agenda de piloto toma el manifiesto del entrenador y filtra por presencia en el directorio. Presencia, pausa y autorización de `plans` son condiciones distintas. Validar explícitamente qué debe verse tras revocación, pausa, modificación individual y redundancia de vínculos antes de considerar la agenda un contrato de analítica. El manifiesto asigna `status: active` también al resultado `suggested` y el selector solo exige estado activo. Así puede aparecer como programada una sugerencia que el atleta aún no ha aceptado. Las variantes de revocación y pausa requieren pruebas específicas de producto.

## Recorrido local y capturas

1. **Inicio.** Los KPI y las alertas dan acceso rápido a las tareas del día. El porcentaje no explica su base y las filas de sesión abren el perfil. [Captura 01](./screenshots/01-inicio.jpg).
2. **Atletas.** Los filtros, el orden y la selección están expuestos. La búsqueda por nombre falla y la bandeja vacía antecede al buscador. [Captura 02](./screenshots/02-atletas.jpg) · [Captura 03](./screenshots/03-busqueda.jpg).
3. **Ficha e historial.** Las pestañas y los entrenos expandibles permiten revisar series. La ficha tiene dos conceptos de plan visibles (botón Programa y pestaña Plan) y el detalle no distingue el esfuerzo de la serie en el caso mostrado. [Captura 04](./screenshots/04-ficha.jpg) · [Captura 05](./screenshots/05-historial.jpg).
4. **Calendario.** Fecha, turno, nombre y semana legibles. Sin filtros ni ruta al detalle de la sesión. [Captura 06](./screenshots/06-calendario.jpg).
5. **Programas.** Alta y acceso al constructor disponibles; en móvil se recortan el nombre y la acción Asignar, y la tabla depende de desplazamiento propio. [Captura 07](./screenshots/07-constructor.jpg).
6. **Espacio de atleta.** El cambio de espacio abre Inicio del mismo perfil. Barra inferior con icono y texto, semana visible y una acción principal. La decoración estacional aparece en la configuración de prueba. [Captura 08](./screenshots/08-espacio-atleta.jpg).

<details>
<summary>Ver las ocho capturas de la prueba local</summary>

![01. Resumen colectivo en escritorio](./screenshots/01-inicio.jpg)

![02. Directorio de atletas ficticios en escritorio](./screenshots/02-atletas.jpg)

![03. Búsqueda con el valor incorrecto y sin resultados](./screenshots/03-busqueda.jpg)

![04. Resumen individual a 390 px](./screenshots/04-ficha.jpg)

![05. Historial individual con una sesión abierta](./screenshots/05-historial.jpg)

![06. Calendario y sus turnos a 390 px](./screenshots/06-calendario.jpg)

![07. Constructor con la acción Asignar recortada](./screenshots/07-constructor.jpg)

![08. Inicio del espacio de atleta a 390 px](./screenshots/08-espacio-atleta.jpg)

</details>

## Hallazgos priorizados

Gravedad alta bloquea un flujo habitual o puede cambiar una decisión. Media añade fricción o reduce claridad. Complejidad baja se acota a una superficie o selector; media requiere coordinación entre módulos; alta exige reglas de datos, permisos o compatibilidad histórica.

| ID | Gravedad · complejidad | Evidencia | Impacto |
|---|---|---|---|
| H1. Búsqueda del directorio | Alta · baja | Teclear `demo A` en piloto muestra `[object Object]` y ningún resultado. `Trainer.jsx` entrega `setQuery` directamente a `SearchField`, cuyo `onChange` recibe un evento de input. El mismo patrón está en la vista de gimnasio y en el checkout. | Encontrar atletas por nombre deja de funcionar. |
| H2. Navegación y constructor móvil | Alta · media | A 390 px el menú tiene 326 px visibles y 563 px de contenido. Se recorta Calendario y quedan destinos fuera de vista. El título y Asignar se recortan; la tabla desplaza sus columnas. `trainer.css` oculta el estado de guardado en móvil. | Menor descubrimiento y riesgo de perder el estado de la operación. |
| H3. «Adherencia» sin correspondencia | Alta · baja para etiquetar, alta para resolver | Inicio registró 50 % con dos entrenos libres y cuatro días previstos de los dos perfiles. `weekCount` cuenta todos los entrenos y solo un plan efectivo por día. `trainerSummary` agrega el cociente y devuelve 0 sin denominador. `missedDays` evalúa otra ventana y acepta cualquier entreno del día. | Puede sobrestimar cumplimiento con sesiones libres, dobles o parciales, penalizar la semana abierta y marcar ausencias retroactivas según el plan vigente. |
| H4. Agenda sin destino de sesión | Alta · media | En las capturas 01 y 06, `href` apunta al atleta. `trainerAgenda` construye IDs de sesión desde versión y manifiesto; la instalación individual puede divergir. | Buscar de nuevo fecha, semana y ejercicio al revisar o actuar. |
| H5. Reglas duplicadas de fuerza y unidad | Alta · media | `projections.js` redondea tonelaje y estima Epley con reglas propias. `onerm.js`, `counted-log.js`, `units.js` y `Stats.jsx` aplican preferencias, límites o normalización que la proyección no replica. `flagText` en el checkout fija «kg» en alerta de peso. | Cifras distintas para un mismo historial. Riesgo al comparar atletas o cambios de unidad. |
| H6. Historial omite registros al paginar por fecha | Alta · media | Inspección de `project`: pagina por `before` exclusivo, con cursor igual a la fecha de la última fila. Si el corte cae dentro de un día con varias sesiones, las demás no aparecen en la siguiente página. Confirmado con dos registros sintéticos del mismo día y límite 1. | Historial incompleto para dobles sesiones y deportes híbridos. |
| H7. Jerarquía y nombres inconsistentes | Media · baja/media | El lateral cambia de x=16 en Inicio a x=146 en Atletas, a 1440 CSS px. El listado usa «miembros», Inicio «clientes», y el menú «Atletas». El panel de solicitudes vacío desplaza la búsqueda. La hoja Programa mezcla ver, asignar y crear; Biblioteca compartida mantiene acciones de ámbito personal. | Saltos visuales y más decisiones para encontrar el siguiente paso. |
| H8. Carga, vacío y error | Media · baja | Al entrar al directorio se vio brevemente «Nadie conectado todavía» antes de cargar. La ficha sí muestra un estado de carga. `TrainerHome` muestra texto de error sin botón de reintento y su vacío carece de CTA de invitación. | El usuario puede confundir un estado transitorio o falta de permisos con ausencia de atletas o resultados. |
| H9. Contraste, foco y nombre de controles | Alta · baja/media | En Inicio de prueba, enlaces `rgb(52,199,89)` sobre blanco, aprox. 2.22:1. El historial tiene `aria-expanded` y la serie semanal un nombre alternativo. Contrastar en ambos temas y verificar retorno de foco, orden de navegación, controles del editor y anuncios de error. | Enlaces pequeños difíciles de leer y acciones potencialmente difíciles de alcanzar. La observación no certifica cumplimiento integral. |
| H10. Disciplina y cobertura | Media · media/alta | El constructor puede prescribir distintos modos. El resumen individual prioriza sesiones, peso corporal y e1RM; `activities` no forma parte de la proyección. | Un entrenador de running, sprint o híbrido carece de seguimiento comparable en la ficha. |

[Inventario de métricas y arquitectura de cálculo](./METRICS_INVENTORY.md) · [Propuesta UX](./UX_PROPOSAL.md) · [Roadmap y resumen ejecutivo](./ROADMAP.md)

## Verificación ejecutada

Pasaron 56 pruebas API de proyecciones, operaciones, esquema, asignación, recuperación, actualización y edición instalada, 19 pruebas de integración API de acceso y vínculos y 20 pruebas de frontend en directorio, Inicio, selectores, Calendario y editor de plan instalado. Son pruebas seleccionadas de `4a679ebe`. El buscador se reprodujo en navegador pese a que este conjunto de pruebas pasa.

Con fixtures en memoria también se reprodujo la pérdida de una sesión al cortar una página dentro del mismo día y la inclusión de un manifiesto sugerido en la agenda. Al terminar se cerraron ambos servidores de prueba. La API temporal escuchó en todas las interfaces pese a la configuración prevista de loopback y solo alojó datos sintéticos.
