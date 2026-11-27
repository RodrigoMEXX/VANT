# Unidad de carga por ejercicio y sesión

## Intención

Permitir que un atleta registre cada ejercicio de un entrenamiento en kg o lb según el equipo disponible en el gimnasio, sin hacer conversiones manuales ni distorsionar su historial de rendimiento.

## Comportamiento aprobado

- El encabezado de carga de cada ejercicio mostrará la unidad activa, `kg` o `lb`, y permitirá alternarla.
- La elección se aplicará solamente a ese ejercicio dentro de la sesión actual.
- Cambiar la unidad convertirá los valores que ya estén visibles y mantendrá editables las series en la nueva unidad.
- Los valores se almacenarán en la unidad canónica del perfil con conversión exacta; la sesión conservará qué unidad eligió el atleta para volver a mostrarla correctamente.
- Otros ejercicios, otras sesiones y la unidad general del perfil no cambiarán.
- Historial, volumen, récords y tendencias seguirán comparando cargas normalizadas; por ejemplo, 45 lb y aproximadamente 20 kg no se interpretarán como una variación cercana al doble.
- Deben seguir funcionando las variantes existentes: peso corporal añadido, mancuernas por pieza o total, ejercicios unilaterales, calentamientos, dropsets y controles de incremento.

## Enfoques considerados

1. **Unidad por ejercicio y sesión (elegido):** flexible sin añadir controles a cada serie.
2. **Unidad para toda la sesión:** más simple, pero no cubre gimnasios con equipos mixtos.
3. **Unidad por serie:** máxima flexibilidad, pero hace más lenta y cargada la captura.

## Límites

- No cambia la unidad permanente configurada para un ejercicio.
- No convierte todo el perfil ni reescribe entrenamientos anteriores.
- No modifica unidades de duración, distancia o velocidad.

## Calidad y compatibilidad

- Pruebas de conversión y persistencia antes de implementar la interfaz.
- Pruebas de encabezado, alternancia, edición, recarga y finalización del entrenamiento.
- La información seguirá siendo compatible con sesiones antiguas que no tengan una unidad específica guardada.
