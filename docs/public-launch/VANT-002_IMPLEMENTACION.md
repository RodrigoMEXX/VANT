# VANT-002 · Candidato cerrado

Base revisada `40837a58d6f92792ab346ced1ca48d5d398c77af`. El PR requiere revisión independiente y aprobación de Rodrigo.

## Operación del candidato

- `VANT_MANAGED_ACCESS=1` mantiene el modelo de roles y grants. `VANT_ACCOUNT_POLICY=1` habilita las operaciones de transición, acreditación y consentimiento. `VANT_PUBLIC_SIGNUP` vale cero por defecto y se queda en cero fuera de pruebas sintéticas. En la política candidata, OIDC sigue sirviendo cuentas existentes y el alta OIDC permanece cerrada.
- Una cuenta histórica restringida puede iniciar la transición desde su propia sesión y aportar la misma prueba de identidad usada para cambiar sus credenciales. Se preserva el perfil. La transición termina cualquier grant histórico que aún figure activo pero sea inválido. Un nuevo vínculo exige un código vigente y consentimiento para el coach.
- Owner reautenticado registra una acreditación EDA por atleta y coach, o un derecho Premium independiente en `POST /api/admin/account-rights`. Enviar motivo estructurado, vigencia cuando aplique y prueba de identidad. La operación devuelve el ID a usar para una revocación. La precarga de acreditaciones reales se reserva a un proceso operativo separado. Un vínculo preexistente conserva su acceso y alcance anteriores hasta que el titular confirme el nuevo consentimiento.
- El registro de derechos queda en `db.json` y usa su persistencia y respaldo habituales. Los grants y consentimientos versionados quedan en `org.json`. Los derechos se evalúan al leerlos, con hora del servidor. El contenido asignado se conserva sin hacer editable la prescripción. La exposición de ese contenido tras desvincularse sigue pendiente de decisión comercial.
- Sesiones complementarias y rutinas personales se guardan con el flujo existente. Las ocurrencias prescritas conservan su enlace y su propia adherencia. La vista del coach usa las categorías consentidas y no agrega Readiness a través del consentimiento EDA. Smart Merge entre fuentes distintas, programas adquiridos, precios y catálogos siguen pendientes.

## Pausa y reversión

Pausar nuevas altas con `VANT_PUBLIC_SIGNUP=0`. Comprobar que una sesión independiente ya creada pueda iniciar sesión, recuperar acceso y escribir. Conservar el par web/API probado y verificar restauración de respaldos sintéticos. La versión anterior a VANT-002 no reconoce las cuentas independientes, por lo que la recuperación después de admitir altas requiere una versión compatible hacia adelante. No restaurar un respaldo histórico sobre escrituras posteriores.

## Aceptación pendiente

La validación en dispositivos físicos, VANT-003 y la revisión completa de privacidad y revocación de VANT-005 siguen siendo puertas de salida. Medir el primer guardado con usuarios nuevos en un entorno existente autorizado. Verificar la pareja web/API y capacidad dentro del gasto contratado antes de cualquier ampliación. Este candidato no autoriza despliegue ni apertura pública.

## Evidencia local

- API dirigida sobre gestión, sincronización, aislamiento, OpenAPI, ocurrencias, integraciones, Readiness y OIDC. 115 pruebas aprobadas. Tras el ajuste final de protección de ejercicios y rutinas, 7 pruebas dirigidas aprobadas, incluido un atleta sintético que se registra, se vincula, guarda una sesión extra y desvincula su cuenta.
- PWA. `npm run build` aprobado. Cinco suites dirigidas con 24 pruebas aprobadas en acceso, Plan, sesión, supervisión y rendimiento.
- La evidencia local usa volúmenes temporales, dos coaches sintéticos y flags de alta activados solo dentro del escenario de prueba correspondiente. Las cifras de dispositivos y tiempo hasta el primer entrenamiento quedan pendientes.
