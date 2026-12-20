# VANT-008 | PWA física y compatibilidad

**Estado: preparado; no iniciado.** Referencias: [backlog](03_BACKLOG.md), [QS-05](04_QUALITY_STANDARD.md), [B-03/B-04](05_BETA_TESTING.md). Dependencias: VANT-001 y VANT-004; verificar al inicio las revisiones de Web/API de Staging y preservar la evidencia aceptada de VANT-004. VANT-007 no bloquea esta preparación; QS-07/B-07 sigue bloqueando la apertura pública.

| Quién | Matriz mínima pendiente y evidencia |
|---|---|
| QA | Escritorio en Chrome; registrar SO, versión, SHA Web/API, interfaz entrenador/atleta según el escenario, catálogo y medios, persistencia y reapertura. |
| Operador iPhone | Safari y PWA instalada, verificar instalación, cambio de versión con sesión activa y vuelta desde segundo plano. Reutilizar lo aprobado para B-03 cuando coincidan escenario y cobertura. |
| Operador Android | Chrome y PWA instalada, validar instalación, ciclo de actualización, pérdida de red y recuperación según las carencias de cobertura. No marcar esta plataforma aprobada sin dispositivo físico. |
| QA + operadores | Para escenarios sin evidencia, cotejar tras reconectar una sola sesión con series, pesos y totales correctos en dos dispositivos. Registrar captura o vídeo sin datos personales, pasos, esperado/observado y resultado. |

**Entrada:** autorización separada para comenzar; Staging aislado y datos sintéticos, inventario de evidencia previa y dispositivos disponibles. No forzar reemplazo del candidato ni tocar producción. **Salida:** matriz QS-05/B-03/B-04 con brechas explícitas, catálogo/GIF utilizables y actualización/recuperación sin pérdida ni duplicados; rollback a pareja compatible solo si se autoriza y con datos preservados. Si falla almacenamiento o recuperación, registrar severidad y detener el caso sin inventar aprobación. VANT-009 recibe la evidencia de esta matriz.
