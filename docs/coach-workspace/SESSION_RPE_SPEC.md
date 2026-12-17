# VANT · RPE global de la sesión

El atleta puede valorar el esfuerzo de toda la sesión al terminarla, o elegir otra puntuación desde el detalle del historial. El resumen aparece cuando el entrenamiento ya se ha guardado. Desde 2E, el slider permite elegir un entero de 0 a 10 y se abre sin selección. Se confirma al soltar o con Intro después de elegir un valor con el teclado. Al cancelar un gesto se recupera la selección previa de la interfaz. Omitir, cerrar o continuar deja la sesión disponible para evaluarla más adelante. Los descriptores usan el sistema de idioma de la aplicación, con traducciones de 2D en español y texto base en inglés.

## Registro aditivo

El campo vive en el entrenamiento existente de `workouts[]`. Su identidad es la del entrenamiento. El inicio, el fin, la fecha, las series y la referencia `occurrence` mantienen sus propios flujos. Ejemplo de un cero informado explícitamente:

```json
{
  "id": "sesion-sintetica-01",
  "sessionRpe": {
    "value": 0,
    "source": "athlete",
    "recordedAt": 1797009600000,
    "revision": 1797009600000
  }
}
```

- `value` es un entero de 0 a 10. La ausencia del campo indica que falta una evaluación. La proyección analítica devuelve `rpe: null` en ese caso.
- `recordedAt` es la fecha efectiva de la valoración actual, en milisegundos UTC. Al corregir el valor se guarda la fecha de la corrección. La interfaz muestra esa hora en el idioma y la zona del dispositivo.
- `revision` es un reloj lógico del campo. Se fija al mayor valor entre el reloj local y la revisión previa más uno. El servidor normaliza datos mal formados y descarta revisiones nuevas que estén más de 24 horas por delante de su reloj. Una evaluación offline puede sincronizarse más adelante. El modelo conserva la evaluación vigente y su procedencia.
- `source: "athlete"` identifica el autoinforme de la cuenta propietaria del entrenamiento. La escritura procede de la sincronización autenticada de esa cuenta. Se ignoran las valoraciones aportadas por tokens con alcance y las rutas del entrenador conservan su contrato anterior.
- La resolución del campo se aplica en servidor y cliente, con prioridad por revisión, momento real y, si ambos coinciden, puntuación mayor. Repetir la misma valoración no cambia el registro. Una copia de cliente antiguo que omite el campo conserva el dato existente. El envío y la corrección editan la misma sesión y mantienen sus referencias de 2C.

La escala se usa sólo para esfuerzo global. El RPE y RIR de las series conservan sus campos. El dato anterior puede corregirse con otro valor de la escala. La opción de omitir corresponde a una sesión todavía sin valoración.

## Compatibilidad y reloj

El cambio es aditivo, sin proceso de migración. El cierre usa las marcas del entrenamiento, incluida la finalización de circuitos, y el reloj de pausa existente. Una sesión larga cerrada manualmente sin marcas de trabajo suficientes guarda `durationUnverified: true` para que la carga quede pendiente. Cuando la edición de duración está habilitada, confirmar el tiempo en Historial permite usarlo en 2D sin reconstruir el entrenamiento. Los clientes anteriores y las sesiones antiguas conservan sus tiempos almacenados. Si esos tiempos no contienen evidencia suficiente para identificar un cierre tardío, su fiabilidad depende del reloj registrado.

El módulo del entrenador exige los permisos vigentes de `workouts` y `metrics`. La valoración queda fuera de la proyección de historial ordinaria y de la lectura por tokens con alcance. Consulta las [definiciones de carga](./TRAINING_LOAD_METRIC_DEFINITIONS.md) y el [contrato de rendimiento](./ANALYTICS_API_CONTRACT.md).
