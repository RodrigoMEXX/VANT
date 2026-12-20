# VANT-007 | Prevuelo WAN: no ejecutar

20 dic 2026, 14:28 UTC. Prevuelo de solo lectura para la autorización condicional de `31e3f156`. QA previo aprobado; operación no apta para activar.

| Control | Verificación |
|---|---|
| Cuota incluida | Railway muestra USD 0.9680 acumulados, USD 0.9983 estimados para cierre y ningún límite duro de cómputo configurado. Frente a USD 5 incluidos en Hobby, el margen proyectado es ~USD 4.00; no equivale a un límite por ensayo. |
| Drive QA | 10,222,795,850 bytes libres por consulta de solo lectura con el acceso QA existente; suficiente para una copia de ~2 GB. No se subieron archivos. |
| Cuarentena | 12.13 GiB libres en la Mac que se verificó, frente a los 12 GiB solicitados. Margen estrecho y capacidad en un equipo independiente no verificada. No se liberó ni reservó espacio. |
| Coste total | 2.25 GB de egreso × USD 0.05 = USD 0.1125. A título de estimación, 1 vCPU y 0.5 GB de RAM continuamente durante 2 h son ~USD 0.0694; total parcial ~USD 0.1819. Quedan ~USD 0.0681 para cualquier otro consumo. No es un máximo demostrado: depende de límites efectivos, del arranque, los reinicios y la retirada del servicio. |
| Egreso y duración | El exportador del PR conserva su límite de 25 MB por paquete; no hay un candidato verificado con un contador acumulado de bytes y reintentos que persista entre reinicios, ni caducidad absoluta con retirada verificable aunque el cliente se desconecte. Un TTL del cliente no limita por sí solo el cómputo de Railway. |

Fuentes: [tarifas](https://docs.railway.com/pricing) y [controles de coste de Railway](https://docs.railway.com/pricing/cost-control). El límite duro de Railway es del espacio de trabajo, no una bolsa para el ensayo; no modificarlo ni arriesgar los demás servicios.

**Decisión: no desplegar ni transferir.** El saldo visible no sustituye los límites obligatorios. Para reevaluar sin gastar, primero validar localmente en fixtures pequeños un contador global que falle cerrado y no se reinicie, una caducidad absoluta con política de no reinicio y un retiro independiente del cliente. Acotar también la etapa previa al arranque y repetir solo las consultas de margen y disco del equipo de cuarentena. Sin ese resultado no hay prueba WAN, restauración ni nueva evidencia de reapertura. Se conservan los resultados previos; no se crearon servicios ni se cambiaron facturación, cron, correo o producción.

## Avance local: contador de una sola corrida
Se implementó un prototipo aislado en `scripts/vant-backup/wan_budget.py`. Reserva el tamaño completo de cada respuesta antes de servirla, sin devolver presupuesto por abortos. La reserva se guarda de forma transaccional, rechaza estado ausente y respeta el vencimiento absoluto para nuevas reservas. La inicialización es deliberadamente separada del worker. Se probaron 7 casos nuevos con tamaños sintéticos: reintento, terminación y reinicio de proceso, concurrencia, vencimiento, estado ausente, corte inválido y recreación rechazada. No se repitieron los ensayos anteriores.

El límite del prototipo mide bytes reservados por la aplicación, **no** egreso facturado de Railway. Falta integrarlo con el servidor de piezas, reservar margen de protocolo y metadatos, demostrar persistencia en el entorno de despliegue sin reinicialización, cortar transferencias en vuelo al vencer y comprobar retiro independiente y duración facturable. También falta confirmar disco del equipo de cuarentena independiente. Sin esas verificaciones el ensayo WAN sigue sin ejecutar, aunque haya más de USD 4 de saldo. No cambia el tope de USD 0.25.

## Tope de USD 0.01: no ejecutar el ensayo WAN completo
A la tarifa de egreso usada en el prevuelo (USD 0.05/GB), un envío de 2.001 GB representa ~USD 0.10 solo en tráfico, antes de cómputo o reintentos. USD 0.01 cubriría como máximo teórico 200 MB si no hubiera ningún otro consumo. No desplegar, dividir el ensayo ni sustituir la prueba a escala por una más pequeña sin nueva autorización.

Se añadieron y pasaron tres pruebas **locales** del reloj de vida: no arranca un worker vencido, conserva la salida normal y termina el worker con una conexión sintética ya abierta y bloqueada. No es una prueba del retiro de un servicio en Railway ni reemplaza el ensayo WAN. Sin despliegues, transferencias, cron, correos ni cambios a producción.

## Integración local de los dos controles
Tres escenarios nuevos pasaron por HTTP en loopback, con dos piezas de prueba y sin Drive: (1) el cliente interrumpió la primera lectura, se reinició el servidor, se repitió solo esa pieza, se verificó SHA-256 del conjunto y se rechazó otra descarga al agotar el presupuesto; (2) el proceso terminó al vencer y no abrió un puerto si se intentó arrancar otra vez; (3) una credencial incorrecta no entregó bytes ni descontó presupuesto de piezas. El servidor del ensayo es un fixture solo local, no un exportador listo para Railway. Este paso cierra la validación de interacción local de los controles, no la aceptación operativa. Siguen pendientes el ensayo WAN representativo y la verificación de límites facturados y retirada en Railway. Sin consumo de Railway ni publicación a Staging.

## Aceptación y límite vigente (20 dic 2026)

Rodrigo aceptó las tres pruebas integradas locales como evidencia de QA (commit `68ef5acfcf0cf488d166a7cec3da97b32eb9591e`). **No repetirlas.** El ensayo WAN de 2 GB no se ejecuta bajo el límite vigente de **USD 0.01**: el egreso estimado por sí solo es ~USD 0.10. El saldo general y el presupuesto inicial de este documento no modifican el tope vigente. Ver [evidencia pendiente de RPO y RTO](VANT-007_DICTAMEN_OPERATIVO.md#evidencia-faltante-para-el-cierre-operativo-20-dic-2026).
