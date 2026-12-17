# 05. Plan de pruebas con atletas reales

**Preparado · pendiente de autorización de ejecución.** Cohortes propuestas por el [Master Plan](00_MASTER_PLAN.md). La evidencia se registra por candidato y rol según el [estándar](04_QUALITY_STANDARD.md).

| Fase | Participación propuesta | Enfoque y evidencia para avanzar |
|---|---|---|
| Alpha | Rodrigo; QA con cuentas sintéticas | Flujos críticos por rol, instalación, recuperación, aislamiento y restauración en entorno existente autorizado |
| Beta interna | 10–20 atletas EDA | Uso cotidiano, sesiones libres/asignadas, mala conexión, guardado y soporte |
| Beta entrenadores | 3–5 entrenadores externos voluntarios | Asignar, editar, revisar, retirar permisos y comprobar aislamiento entre entrenadores |
| Beta externa | 50 usuarios voluntarios | Alta independiente en frío, primer entrenamiento, autonomía y soporte |
| Lanzamiento inicial | Primeros 100 usuarios | Seguimiento de capacidad, estabilidad y retención tras autorización explícita |

Antes de cada ampliación, revisar resultados, confirmar los recorridos críticos aplicables y 0 P0/P1 abiertos. Pausar la fase ante pérdida de entrenamiento, acceso indebido, interrupción crítica o riesgo presupuestario. Usar un entorno ya disponible y consentimientos voluntarios. Para la retención, dejar una ventana suficiente para observar días 7 y 14 de cada cohorte evaluada.

| ID | Escenario | Requiere |
|---|---|---|
| B-01 | Alta sin invitación ni coach, login con métodos habilitados, perder acceso y recuperarlo, llegar al primer guardado | Usuarios externos para activación; iPhone/Android y autenticador real para passkey |
| B-02 | Owner autoriza coach; coach asigna; atleta acepta, ejecuta y revoca; un segundo coach queda fuera del alcance ajeno | Dos atletas, dos entrenadores y Rodrigo o su operador autorizado. Primero cuentas sintéticas |
| B-03 | Iniciar, perder red, cerrar/reabrir, guardar, sincronizar con otro dispositivo y cotejar historial/totales | Dos dispositivos reales y un atleta; datos sintéticos en alpha |
| B-04 | Instalar, actualizar, volver de segundo plano, usar offline y recuperar la sesión; comprobar catálogo y medios | Safari y PWA instalada en iPhone, Chrome Android y escritorio |
| B-05 | Exportar, completar baja y confirmar cobertura de salud/adjuntos, retención y atención de privacidad | Responsable de privacidad y cuenta sintética; acceso operativo autorizado |
| B-06 | Medir carga, interacción, errores, tiempo al primer entrenamiento, teclado, foco y zoom en trayectos críticos | QA, escritorio y teléfonos reales; voluntarios para uso y métricas de campo |
| B-07 | Restaurar un respaldo de prueba, verificar estado y rollback de web/API, observar capacidad | Operador Railway autorizado; entorno existente, datos sintéticos y presupuesto confirmado |
| B-08 | Entrenar sin wearable; conectar uno disponible, importar/reimportar la misma sesión, revocar y revisar procedencia | iPhone y Apple Watch o dispositivo/canal ya soportado, con consentimiento voluntario para datos reales |

Registrar activación, sesiones completadas, frecuencia, retención a 7/14 días, errores, satisfacción y necesidad de asistencia. Usar identificadores anónimos, registrar plataforma/build y evitar credenciales, datos crudos de salud o información personal innecesaria. Registrar también fallos, abandonos y sesiones incompletas.
