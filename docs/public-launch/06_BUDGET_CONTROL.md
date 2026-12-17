# 06. Control presupuestario

**Límite incremental autorizado: 0.** El consumo y la facturación vigentes están pendientes de verificación. Este documento registra la decisión de gasto y el método de control. VANT-007 concentra su ejecución posterior.

| Recurso | Situación verificada | Medición pendiente | Regla |
|---|---|---|---|
| Railway, web/API y volumen | Costo, plan y capacidad efectivos sin confirmar en la auditoría | Factura y moneda, ciclo, plan, límites, CPU, memoria, almacenamiento y respaldos, transferencia, solicitudes y errores por servicio | Operar dentro de los recursos y compromiso ya aprobados. Verificar margen antes de probar carga, crear copias o ampliar usuarios |
| Herramientas de IA y cuentas existentes | Costo actual no verificado | Confirmar si su uso impacta el costo de operar o preparar el lanzamiento | Usar solo recursos ya disponibles sin incremento. Toda suscripción adicional queda fuera de esta aprobación |
| Integraciones, APIs y proveedores | Complementarios. Cuotas y uso real pendientes | Revisar límites existentes y comportamiento ante cuota agotada | Mantener el registro manual operativo y acotar la exposición si se alcanza un límite |
| Publicidad, servicios y licencias nuevos | Incremento autorizado 0 | — | Sin contratación ni compra |

**Registro por periodo.** Fecha de corte, servicio, cargo real y moneda, cargo recurrente comprometido, consumo por unidad, margen disponible, tendencia, usuarios activos de la misma ventana, fuente y responsable. Calcular costo por usuario activo solo con costo y denominador del mismo periodo; la cifra permanece pendiente mientras falte uno de los dos. Distinguir consumo medido de proyección y anotar las hipótesis de esta última.

**Puerta para ampliar.** Rodrigo o su operador autorizado valida facturación y métricas de lectura; la carga y restauración se ensayan en un entorno existente con margen confirmado. Usar alertas disponibles sin costo adicional cuando se autorice su configuración. Si un recurso rebasa el compromiso actual, el costo es incierto o la prueba puede elevarlo, pausar la ampliación y elevar la decisión a Rodrigo. La autorización vigente permanece en cero gasto incremental.
