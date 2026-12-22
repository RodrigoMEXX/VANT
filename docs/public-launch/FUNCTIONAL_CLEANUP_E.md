# Functional Cleanup E — Privacidad, Owner y accesos de lanzamiento

Base acumulada D: `7237eaaa2c9f747353344a620bbdcaed369d4711`. Rama `codex/vant-cleanup-e`. Candidato de código final: `469182b21d04da8b3bd2844fc8be03d9ceaefaf3` (primer candidato `fd0320facb898e4998d4475f1b942816c8204397`). No fusionar ni desplegar: A/B ya tiene aceptación QA en Staging; C+D+E requieren una única publicación autorizada y nueva QA combinada.

## Decisiones ejecutadas
| Hallazgo | Resultado | Alcance |
|---|---|---|
| Reset everything | Oculto tanto en pantalla como en búsqueda de cuentas. | Se conserva solo para copia genuinamente local sin cuenta ni titular en almacenamiento; se vuelve a comprobar al confirmar, sin ejecutar ninguna operación destructiva durante QA. |
| Delete my account | Oculto para Owner por marcador de propietario o rol explícito, incluso en acceso restringido. | Se conserva para usuarios normales; endpoint y protecciones de servidor intactos. |
| Delete workouts only | Búsqueda coherente con la visibilidad existente. | No se eliminó ni se modificó la función; supervisión EDA permanece igual. |
| Contact support | Cuenta y ayuda restringida usan el correo recibido del servidor, validado y sin cabeceras inyectables. | Si no hay correo válido no se muestra un enlace falso; no se envía correo. |
| Create profile | Búsqueda y Ajustes respetan cierre explícito de registro y OIDC exclusivo; formulario passkey compartido con Login. Ambos formularios reconsultan /api/config antes de alta; si falla la verificación, no registran. Correo managed y código de invitación se verifican de acuerdo con la configuración actual. | El inicio de sesión, contraseña, códigos y verificación de acceso existentes se conservan; ninguna flag ni autorización del servidor cambia. |
| Checkout/renovaciones | Pospuestos; sin nueva pantalla, endpoint, integración ni dependencia. | No modifica derechos Free, Premium, EDA ni usuarios antiguos. |

El correo oficial `VANT_SUPPORT_EMAIL` sigue pendiente de decisión del Owner en VANT-011. B-05 es técnicamente aceptado, pero **operativamente abierto**; no declarar aptitud de lanzamiento público. No se incorpora un correo de prueba o provisional en la app ni en Railway.

## Evidencia
- TDD: cuatro regresiones detectadas antes de la corrección; 56/56 pruebas Settings aprobadas, incluyendo criterios E. Revalidación final del bloque E: 4/4.
- Primera ronda dirigida: 62/62 en auxiliares, Login, contraseña, acceso restringido y eliminación. Revisión independiente inicial NO APTO: faltaban OIDC-only, revalidación de la configuración al enviar y ajuste de validación del correo. Se reprodujeron 4 fallos; se corrigieron y la suite final de Settings, auxiliares, Login y contraseña pasó 98/98. Se reutilizan 22 pruebas de ManagedAccess y DeleteAccount (sin cambios tras primera ronda). El cierre de registro no bloquea iniciar sesión.
- Sin ejecución contra producción, modificación de datos, migraciones, flags, derechos, credenciales o despliegues; sin costos adicionales.
- Compilación final exitosa sobre `469182b2` (10.23 s; advertencias preexistentes), `git diff --check` limpio. Ancestría verificada: Staging A/B `672cbe3e`, C `c3b92c9c` y D `7237eaaa` son antecesores del candidato.
- Segunda revisión independiente en Codex GPT-6.2 Sol, Medium: **APTO para Staging**, únicamente revisión estática y contraste con evidencia. Confirmó que se oculta el alta con OIDC-only, los formularios consultan política vigente y se detienen al fallar o cerrar el registro; se corrige validación del canal de soporte, y B-05 permanece abierto. No constituye aprobación humana ni autorización de publicación.

## Protocolo para el candidato acumulado en Staging (solo cuentas sintéticas)
1. Owner: Cuenta y búsqueda no muestran baja ni reset total; verificar códigos EDA, administración y recuperación existentes, sin ejecutar acciones destructivas.
2. Free, Premium y EDA: cotejar que las opciones de cuenta, exportación, revocación y credenciales autorizadas siguen visibles; la baja de cuenta propia se conserva, sin confirmar una eliminación. En EDA no aparece en búsqueda la acción de borrar workouts que su pantalla no ofrece.
3. Cuenta restringida: se mantienen exportación JSON/ZIP, baja propia y ayuda. Sin correo oficial no debe aparecer un contacto ficticio.
4. Navegador sin cuenta: verificar que las acciones de alta coincidan con la política efectiva del servidor y que el inicio de sesión siga disponible. No crear cuentas fuera de QA. Reset únicamente en modo local sin titular.
5. C+D: aplicar protocolos descritos en sus propios informes, sin repetir las pruebas locales ya aprobadas. Confirmar frontend y API de Staging por SHA, aislamiento, rollback web y API. No incorporar a public-launch, pilot ni producción.

Rollback: volver al despliegue web previo de Staging; API no tiene cambios en E. No activar funcionalidades públicas ni modificar variables críticas.

## Despliegue acumulado C+D+E · 21 dic 2026

- Owner autorizó únicamente Staging. Web publicado en `20e1b92cb0e232a883b3853d9cef727c53a571df`. Deployment Railway `440b7d8a-9916-4bd3-b297-ed1ed61b0cf3` SUCCESS.
- API conservada en `7908b877b742ecfb64b13b78a0a3854a168449dd` (no hay cambios en API en C+D+E). Se verificaron Inicio, /api/health (ok), /api/config (SHA API), aislamiento del proxy/volumen, crédito incluido disponible antes de desplegar y rollbacks de ambos servicios. IDs de producción pilot intactos.
- Rollback Web: despliegue A/B `712cfd47-9fa1-447a-b6f3-4a563f589983` (`672cbe3e`), API sin cambio. No se modificaron flags ni volúmenes.
- El navegador de QA automatizado no inició; por ello no se acredita una nueva validación de interfaz por perfil tras publicar. Configuración pública anónima no anuncia Smart Sync/HealthySync y no publica correo de soporte. No se ampliaron flags para forzar ensayos. QA física de C, D y E sigue pendiente; no modificar datos reales. El candidato no se ha fusionado en ninguna rama.

## Aceptación del Owner · 21 dic 2026, 21:17 CDMX

Rodrigo reportó «Listo pruebas pasadas» después de recibir el protocolo C/D/E y probar las rutas de compartir entrenamiento y Cuenta. Se registra aceptación del recorrido aplicable en Staging sobre Web `20e1b92c` y API `7908b877`, reportada por el Owner, sin inferir resultados individuales que no detalló. La prueba física de recepción real HealthySync solo aplica con una cuenta sintética elegible; no se acredita esa recepción ni se modifican flags para forzarla. Las pruebas automatizadas y auditorías independientes de cada lote se conservan. La aceptación no autoriza fusión, publicación de rama de lanzamiento ni producción. B-05 operativo permanece pendiente de VANT-011.
