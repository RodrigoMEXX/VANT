# B de permisos · D05 / D17 / D18 (Nivel 2)

Base: `8f05e2a1`. Para VANT administrado, usar el Owner que ya valida el
servidor; nunca inferirlo de suscripción, identidad Coach ni estado cliente.
La emisión general manual y por consentimiento OAuth nuevo queda reservada
al Owner. Conservar revocación propia, refresh ya autorizado y Calendar
Feed independiente. Webhooks nuevos y acciones de envío/configuración quedan
reservados al Owner. Una conexión histórica se conserva y su titular puede
desconectarla; no se revoca ni se migra automáticamente.

Probar perfiles sintéticos, incluidas cuentas con credenciales históricas.
Nada de Railway, secretos reales, cambios de flag, PR ni publicación.

## Comportamiento y alcance
- Servidor administrado: el Owner efectivo puede crear API Tokens manuales
  y aprobar altas nuevas de MCP. Un admin no equivale a Owner. Se preservan
  los permisos, refresh previo y revocación del titular. No se toca la
  implementación criptográfica ni se invalida ninguna credencial histórica.
- Calendar Feed sigue separado: conserva alta/renovación/baja y no entra
  en el listado ni en «Revoke all» de API Tokens generales de VANT.
- Owner puede crear, editar, probar y reintentar Webhooks. Los vínculos
  históricos siguen bajo el mecanismo existente de entrega; el titular
  con sesión operativa puede encontrarlos y desconectarlos. El listado
  de recuperación de Free solo devuelve lo necesario para desconectar
  su propio webhook. La consulta no activa envíos. No se agrega acceso
  para una sesión bloqueada por la política global de cuenta.
- Frontend: ajusta Ajustes, Búsqueda y el consentimiento MCP. El menú
  reducido EDA conserva HealthSync y ofrece revocación solo cuando hay un
  vínculo histórico del propio perfil. No habilita Calendar Feed en
  perfiles donde antes no aparecía.
- Sin cambios a derechos comerciales, datos reales, despliegues, OAuth de
  Strava, almacén de Webhooks o condiciones de entrega ya configuradas.
  El servidor autohospedado no administrado conserva su comportamiento.

## Paquete para revisión independiente en Codex
En el repo VANT, abrir la rama local `codex/vant-cleanup-b-permisos`.
Resolver el SHA y contrastarlo con el SHA que figure en la entrega.
Revisar únicamente el diff contra `8f05e2a1` y las dependencias que demuestren
cada regla. No dar por buenas estas conclusiones: verificar implementación y
evidencia con estas preguntas:

1. ¿Qué rutas emiten API Tokens generales? Comprobar Owner de servidor en
   alta por Ajustes y consentimiento nuevo de MCP, preservar revocación del
   titular y refresh histórico; revisar separación explícita de Calendar
   Feed, incluso al revocar todos. No imprimir credenciales.
2. ¿Se impide crear/actualizar/probar/reintentar Webhooks a toda sesión
   no Owner (Premium y admin incluido)? Comprobar aislamiento por cuenta,
   recuperación Free y desconexión del titular, sin modificar entregas
   programadas ni abrir gestión de otros proveedores.
3. ¿Coinciden capacidad, menú, búsqueda y permisos existentes? Revisar
   EDA supervisado, Free, Premium, Coach y Owner; preservación de
   HealthySync, consentimiento, acceso administrado y clientes antiguos.
   Probar únicamente escenarios no cubiertos si se necesita evidencia.
4. Entregar dictamen con bloqueos por severidad, cobertura real, riesgo
   de regresión y pruebas pendientes en Staging. No modificar código,
   abrir PR, publicar ramas ni desplegar.

Archivos clave: `api/server.js`, `api/tokens.js`, `api/integrations/{index,routes}.js`;
`frontend/src/views/{ApiTokens,Connect,Integrations,Settings}.jsx` y
`settings-pages.js`, más sus pruebas dirigidas. Dependencias a revisar:
identidad Owner, política de sesión, refresh OAuth, permisos de suscripción,
Calendar y persistencia del outbox de Webhooks. Antes de un despliegue
autorizado, comprobar los SHA de Web/API y tener a mano ambos despliegues
previos. En caso de regresión revertir solo el commit funcional de este
bloque o restaurar ambos despliegues aprobados de forma coordinada.
No restaurar bases ni resucitar credenciales. El rollback de código por
sí solo vuelve a la política anterior de emisión; requiere aprobación.

## Evidencia local
71 pruebas únicas de API pasaron: corrida conjunta de 70; el archivo de
Webhooks pasó sus 6 pruebas tras ampliar la matriz Free/Premium (5 ya
contadas en la primera corrida). Frontend: 66/66 en tres suites y
compilación Vite correcta. La primera ejecución dirigida falló en las
restricciones ausentes y los botones indebidos; se corrigieron y se
revalidó. No hubo validación física, contra Railway ni dictamen externo.
PR: no abierto. La rama está solo en local.

## Dictamen independiente y seguimiento
Codex (GPT-6.2 Sol, Medium) revisó `6f886a66` y no encontró bloqueos de permisos.
La revisión fue de código, sin pruebas nuevas ni despliegue. Señaló dos
resultados de búsqueda sin acción disponible: Calendar Feed en el directorio
reducido de EDA supervisado y Webhooks para Owner con el proveedor apagado.
El seguimiento corrige solo el índice, incluidos los alias de Webhooks:
conserva Calendar Feed para cuentas independientes elegibles y la búsqueda de
Webhooks para cuentas no Owner con conexiones históricas administrables.
No cambia permisos, API, flags ni el cupo compartido entre Calendar y tokens.
Para revertir este seguimiento basta revertir su commit de frontend y pruebas;
la revisión independiente de permisos corresponde al SHA base, no al nuevo diff.

Validación del seguimiento: ambos fallos reproducidos en pruebas antes del
cambio; 66 pruebas dirigidas aprobadas y compilación Vite correcta.
