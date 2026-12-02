# Workout Sharing en VANT 1.3.2

La galería ofrece 15 plantillas dinámicas, PNG con transparencia, copia directa y opciones de guardar y compartir archivo. Se abre al terminar un entrenamiento o desde el historial de entrenamientos, deportes y sesiones importadas de Apple Health. La galería mantiene el acceso al flujo clásico de entrenamientos y sesiones importadas.

Los PNG usan los datos registrados de la sesión. Las plantillas con requisitos específicos indican qué datos faltan. La insignia azul acompaña a las calorías registradas. Los tiempos por vuelta proceden de vueltas guardadas. Las fotos elegidas se procesan en el dispositivo. El selector de texto claro u oscuro cambia el PNG y su vista previa.

Desde `frontend`, el script `scripts/workout-sharing/check.mjs` verifica el alfa de los PNG, la copia y la descarga contra un servidor Vite local. El modo demo incluye una carrera sintética con vueltas y calorías. Las pruebas de pegado desde iOS y en aplicaciones de terceros requieren un dispositivo y una aplicación receptora.
