# VANT · Preparación del piloto 2E

**Evaluación del 12 de diciembre de 2026.** Candidato para validación en un entorno piloto aislado. El repositorio permite la actualización sin migración frente a 2D. La configuración activa de Railway, un build de sus imágenes y un simulacro de rollback en ese entorno quedan por verificar antes de autorizar un despliegue.

## Compatibilidad

- **Aplicación.** El cambio de 2E se concentra en el frontend. Usa el gesto de QuickRIR para el RPE global y conserva los valores y la confirmación de RIR por serie. Las comparaciones presentan valores absolutos ya calculados. La corrección de sesiones libres evita leer una ocurrencia ausente.
- **Datos.** Permanecen los campos y validaciones de 2D, las revisiones de ocurrencias de 2C, el cursor de historial de 2A, los grants y las fórmulas. Una sesión anterior sin referencia o sin valoración mantiene su ausencia. Volver al frontend de 2D conserva la captura y edición de las mismas puntuaciones con su interfaz anterior.
- **Contenedores.** El Dockerfile de API declara Node 26, copia `api/trainers/`, toma el puerto de `PORT` y comprueba `/api/health`. El de web compila el frontend y publica nginx, con `BACKEND`, `NGINX_PORT` y las rutas ya configuradas en el entorno. La preparación de 2E no cambia esas definiciones ni añade secretos, servicios, variables, puertos o mounts.
- **Persistencia.** El código usa `DATA_DIR` para estado, usuarios, consentimientos y claves. La composición del repositorio lo configura en `/data`. En Railway debe comprobarse que el servicio monte el volumen persistente en el directorio efectivo. Mantener el mismo entorno, región y volumen facilita que el cambio y el rollback lean los mismos registros. Railway indica que un servicio con volumen puede sufrir una interrupción breve durante el reemplazo. [Volúmenes de Railway](https://docs.railway.com/volumes/reference) · [Healthchecks](https://docs.railway.com/deployments/healthchecks)
- **Alcance de la evidencia.** Se usaron build de Vite y Node local, integración HTTP y una restauración de archivos sintéticos. El entorno local no ofrecía Docker. No se inspeccionó el proyecto activo de Railway. Antes del piloto se deben verificar el runtime exacto, el proxy, el healthcheck y la recuperación con el candidato construido.

## Riesgos que determinan el piloto

| Riesgo | Verificación y decisión |
|---|---|
| Cruzar configuraciones o montar un volumen distinto | Comparar proyecto, entorno, servicio, región, mount y directorio efectivo. Bloquear el despliegue ante cualquier discrepancia. |
| Apuntar la web a una API de otra versión o entorno | Probar que el mismo origen autentica y que el backend devuelve el contrato esperado con la cuenta de ensayo. |
| Inicio verde con una regresión después del cambio | Verificar `/api/health`, sincronización y flujos con el equipo piloto después del cambio. El healthcheck de Railway sólo comprueba el arranque durante el despliegue. [Healthchecks de Railway](https://docs.railway.com/deployments/healthchecks) |
| Usuarios escribiendo entre el respaldo y una recuperación | Dar prioridad a volver al código 2D manteniendo el volumen. Antes de una restauración de datos, registrar las escrituras posteriores y preservar el volumen más reciente para recuperación. |
| Diferencias entre entrada táctil, teclado y WebViews | Validar en el dispositivo iOS y Android previsto para el piloto, con cancelación y arrastre. La revisión local cubrió navegador emulado y pruebas de eventos de puntero. |

Consulta la [lista de comprobación de despliegue, respaldo y rollback](./DEPLOYMENT_ROLLBACK_CHECKLIST.md) y el [informe de pruebas](./TEST_REPORT.md).
