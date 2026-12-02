# Estado de VANT Connect con HealthySync — 2026-12-01

- Auditoría del contrato y la versión estable completada.
- Implementación aislada en `feature/vant-connect-healthsync` sobre el piloto remoto. Feature flag desactivada por defecto.
- El adaptador, la conexión de VANT, las tendencias de recuperación, Historial y la vinculación privada pasaron las pruebas focalizadas de API y PWA.
- Compilación y prueba HTTPS local con lote compatible, HRV, sueño y un entrenamiento sintético verificadas con usuario separado. El perfil real quedó vacío.
- El propietario confirmó en su iPhone que una caminata real del Apple Watch enviada por HealthySync aparece en Historial. La ficha muestra el origen, la duración, las calorías activas y el pulso medio y máximo.
- La recepción física de un entrenamiento queda validada. Sigue pendiente verificar VFC, pulso en reposo, sueño, duplicados tras repetir con datos reales y la entrega en segundo plano.
- La guía de primera conexión explica el uso de entrenamientos y recuperación, preselecciona ambos grupos y pide una sola aceptación en VANT. Muestra los pasos de App Store, la configuración del destino, los permisos y la prueba de envío. Las opciones de HealthySync se confirman en esa app.
- La guía para traer entrenamientos anteriores propone 30 días. Historial lee todo lo recibido por páginas. Actividad añade el tiempo del reloj y mantiene el volumen de las series registradas en VANT.
- Para fuerza, se busca una coincidencia única en ambos registros con inicios a no más de 15 minutos y al menos la mitad de ambos intervalos en común. Si hay varias opciones, la elección se guarda en la cuenta. La ficha, la imagen y el sticker usan duración, calorías activas y pulso disponibles del reloj junto con las series y récords de VANT.
- Pasaron las pruebas específicas de la guía, el historial, Actividad, el cruce de fuerza, las imágenes y el API de HealthySync. Las suites generales mostraron fallos fuera de este flujo, entre ellos la búsqueda de Advent calendar y el inventario OpenAPI de rutas del entrenador.
- El piloto en HTTPS sirve los cambios. Queda pendiente probar en el iPhone el recorrido actualizado de principio a fin, incluida una sesión de fuerza registrada en ambos sistemas.
- Railway y las ramas publicadas siguen fuera de la ejecución del piloto local.

- La guía incluye ejemplos visuales de permisos, ajustes, sincronización reciente y acceso al historial. Se añadieron las capturas del usuario para bienvenida, selección del destino, campos de conexión, Fitness y permisos de Apple Salud. Se incorporó también la pantalla Historical Sync y una indicación para reintentar si HealthySync comunica un error de conexión.

- El primer paso visual muestra la bienvenida y la elección My own backend. La guía de conexión incluye las capturas de error y confirmación, con un reintento si falla Save and Test.

- La configuración inicial y la selección de datos están en el mismo paso. La guía vuelve al inicio al cambiar de pantalla.

- La versión VANT se preparó como 1.3.0 para la publicación. El despliegue sigue pendiente de acceso al proyecto Railway de producción para verificar la configuración y habilitar la integración.
