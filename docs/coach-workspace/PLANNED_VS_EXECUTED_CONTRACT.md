# VANT · Contrato de plan y ejecución

La API de [Rendimiento individual](./ANALYTICS_API_CONTRACT.md) conserva las métricas de 2B. Añade `adherence.version: "1.0.0"` y el origen `tracked-occurrences`. Con métricas y entrenamientos compartidos, pero sin un grant directo de plan de la persona que consulta, el bloque devuelve `coverage.status: "not-shared"` sin datos de ocurrencias.

La respuesta autorizada incluye `coverage`, `summary`, `dose` y `rows`. Cada fila trae ID estable, fecha vigente y original, zona, vencimiento, nombre, semana, versión y estado. Un vínculo verificado aporta la fecha de ejecución y la fecha de la revisión utilizada. Las notas y el historial siguen sus permisos independientes.

## Detalle y decisiones

```http
GET /api/trainer/member/occurrence?id=atleta_demo&occurrence=oc_identificador_opaco
```

Devuelve la prescripción conservada, el registro canónico si hay uno, las medidas comparables y los pares de carga por ejercicio. El acceso se valida por atleta y entrenador en el servidor cada vez que se solicita. Un resultado no puede consultarse mediante un ID de otro perfil. El calendario conserva el enlace de 1C a la sesión instalada y usa la revisión conservada si la ejecución corresponde a otra versión.

```http
POST /api/trainer/member/occurrence/decision
Content-Type: application/json

{"id":"atleta_demo","occurrence":"oc_identificador_opaco","state":"excused"}
```

Los valores válidos son `excused`, `missed` y `clear`. Se exige permiso directo de edición de planes, además de lectura de entrenamientos y métricas. Una ocurrencia en progreso o con ejecución enlazada devuelve 409. Marcar como no realizada antes del vencimiento devuelve 409. Repetir la misma decisión es idempotente. La decisión guarda actor y momento, sin motivos personales. El 403 o 404 se determina con las reglas vigentes de visibilidad del atleta.

El transporte offline continúa usando `PUT /api/data`. Los metadatos del cliente son candidatos y el servidor reconcilia únicamente referencias conocidas. Ni `/api/data` ni las rutas de decisión crean una correspondencia de forma retroactiva.
