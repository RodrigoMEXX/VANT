# Functional Cleanup · A1: accesos de IA heredados

Base: `codex/vant-public-launch` en `3283efeef276af648e8b3b91dbb7b2cd377834d5`.
Autorización: «Sí, solo A1», sin PR ni despliegue.

| Decisiones | Alcance |
|---|---|
| D01 · ATL-03 / CTA-03 / ORG-01 | Ocultar CTA de Plan y de ejercicio, incluida la sugerencia en el selector de sustitución. Ocultar la opción visible de Módulos y el panel habitual de administración. |
| D02–D03 · ATL-14 / CTA-01 | Quitar el acceso de Ajustes, los resultados de búsqueda y los accesos de soporte a conectores. OpenRouter deja de promocionarse y configurarse desde el panel habitual. |
| D04 · CTA-02 | Ocultar tarjetas de MCP y su material de conexión; mantener la gestión de tokens y Calendar Feed. |
| D05 · CTA-02 | Fuera de A1: no se modifican emisión, revocación ni permisos de API Tokens. |

Ruling: no bloquear las rutas directas ni retirar el código reutilizable; ocultar no es cambiar permisos. El selector de presets no modifica la preferencia oculta ya guardada de IA. Los mecanismos de limpieza de datos y consentimiento existentes quedan intactos.

Sin cambios de API, configuración, credenciales, flags, integraciones activas, datos o derechos. No se publicó, fusionó ni desplegó. Reversión del candidato: revertir el commit de A1 en su propia rama; no restaurar bases ni datos. A2 y B requieren autorización aparte.

## Evidencia local

- RED: 9 fallos de regresión en las cinco suites iniciales, antes de editar la implementación.
- GREEN: 361 pruebas dirigidas aprobadas en 12 suites distintas (43 de integraciones, módulos y búsqueda; 54 de Ajustes/Admin, repetidas tras corregir una expectativa antigua; 264 de Plan, Workout, sustitución y recorrido Coach/atleta). Compilación local de Vite completada; `git diff --check` limpio.
- QA física: no ejecutada; Staging y producción quedan intactos.
