# Estado de VANT Connect con HealthySync — 2026-12-02

La [entrega de VANT Connect 2.0](VANT_CONNECT_2_0.md) documenta la rama basada en el pilot posterior, el contrato Android de la fase A y las verificaciones pendientes.

## Rama y alcance

`codex/vant-connect-stabilization` parte de `pilot` en `8d73f62e` (VANT 1.3.2) y conserva el asistente guiado ya preparado para revisión. VANT sigue siendo una PWA. HealthySync 1.0.6 es el contrato verificado para enviar registros de Apple Health al backend de VANT. Otro reloj puede aportar lo que su aplicación efectivamente escriba en Apple Health.

## Estabilización

- Un reenvío idéntico conserva el registro y su fecha de recepción, pero actualiza el orden de ingestión para evitar que un lote anterior lo sobrescriba. La corrección de un ID y el borrado siguen siendo transaccionales. Los UUID de Apple Health conservan su procedencia aunque dos fuentes reporten mediciones equivalentes.
- La respuesta privada incluye proveedor, plataforma y recepción, además de ID externo, fecha, zona IANA del lote, unidad, fuente y método SDNN cuando aplica. El propietario se determina mediante el token o la sesión. La marca del reloj se conserva a través del nombre o identificador de la fuente cuando llega. La zona de cada medición individual no se puede recuperar de todos los paquetes.
- VANT usa duración, distancia, calorías y pulso medio/máximo cuando el entrenamiento los trae. El ritmo se deriva de duración y distancia. Para entrenamientos de fuerza vinculados, VANT mantiene series, cargas y récords del registro propio. VANT Connect no obtiene splits ni tiempos en zonas del contrato verificado.
- En recuperación se excluyen lecturas nulas o inválidas, se colapsan copias exactas de pulso en reposo/HRV para el promedio y se priorizan las muestras individuales sobre el resumen diario. Las noches solapadas cuentan una sola vez aunque dos aplicaciones reporten fechas locales distintas. Se suman episodios independientes de cualquier fuente y se cuenta cada intervalo solapado una sola vez. El promedio personal usa los 28 días previos y exige siete días medidos. Si la consulta alcanza el límite de muestras, se avisa y se omite la referencia incompleta.
- El asistente distingue un código emitido de una recepción verificada con ese código. Las pruebas vacías, lotes descartados, reenvíos de un lote anterior y borrados solos no concluyen el alta. La vista distingue la última recepción y la fecha de medición, y lleva a Salud para revisar los permisos de iOS. Solo consulta periódicamente mientras se verifica el alta y la página está visible. La consulta de estado evita descifrar muestras e historial.
- Los registros siguen en SQLite cifrados con AES-256-GCM. La migración añade un campo de verificación y un índice. No hay nuevas dependencias ni servicios externos. La limpieza programada se ejecuta en el proceso API. Los límites de tamaño, frecuencia, consentimiento, aislamiento y expiración de recibos/marcas de borrado se conservan.

## Evidencia

| Entorno | Resultado |
|---|---|
| API y regresiones | 24 pruebas con Node 22.23.1. Cubren migración, órdenes y reenvíos, revocación, reconexión, aislamiento, borrado, unidades, recuperación y permisos. |
| PWA | 76 pruebas de siete archivos pasaron. Historial agotó tiempo al correr junto al build y pasó sus cinco pruebas al repetirse por separado. El build de producción pasó con avisos de Vite sobre importaciones dinámicas existentes. |
| HTTPS local, datos sintéticos | La API detrás de TLS aceptó el contrato, permitió reenvíos y devolvió los registros solo a su propietario. Un respaldo sintético restaurado pasó `quick_check` y se pudo descifrar con la clave original. |
| iPhone, datos reales anteriores | El propietario comprobó antes de esta revisión que una caminata real del Apple Watch aparece en Historial con duración, calorías y pulso medio/máximo. |
| iPhone, revisión actual | El propietario confirmó que funcionó la prueba guiada en la PWA local: conexión, actualización de entrenamientos, revisión de métricas disponibles y reimportación sin duplicados. |
| Railway | Pendiente validar versión real de Node y SQLite, volumen, secretos, HTTPS, respaldo, restauración, métricas con carga real y revisión de privacidad. |

## Cierre local posterior a la auditoría

- El panel carga todas las páginas del periodo. Historial, Actividad y Salud consolidan copias exactas de un entrenamiento con distintos IDs y conservan el vínculo confirmado y los registros originales. El panel muestra la antigüedad de la última lectura de cada métrica visible.
- La conciliación por lote queda disponible en el piloto. El proceso API aplica la retención al arrancar y cada hora, incluidas las cuentas inactivas.
- Pasaron 51 pruebas de servidor, 41 de interfaz y la compilación. Las pruebas cubren el acceso del atleta, la vista de administración con permisos y el token genérico del asistente, además de regresiones de entrenador, OAuth y contexto del coach.
- Un ensayo secuencial local con 100 atletas sintéticos y 15.000 registros verificó ingestión, lectura, restauración de SQLite y desactivación mediante la flag. La base ocupó unos 10,9 MB. Sigue pendiente validar carga concurrente y operación en Railway.
- Queda pendiente documentar la conciliación de un rango real de al menos 28 días y medir la entrega automática con el iPhone bloqueado sin iniciar una sincronización manual.

## Prueba física

1. Abre la PWA piloto en Safari con un perfil de atleta. En **Ajustes → Integraciones → VANT Connect → Apple Health**, abre la guía y acepta las categorías que quieras enviar.
2. En HealthySync, toca **Continue → My own backend**. Pega dirección y código en **Backend URL** y **Auth token**. Toca **Save and Test**. Si la primera prueba da error de red, prueba una vez más. Sigue solo cuando aparezca la confirmación verde. Toca **Continue**, activa los permisos seleccionados y concede el acceso en Salud.
3. En HealthySync, pulsa **Sync Last 24 Hours**. Vuelve a VANT y comprueba que aparece la recepción. Compara VFC, pulso en reposo y fases de sueño con las fechas de Apple Salud. Si no hay mediciones recientes, busca un día conocido.
4. En **Historical Sync**, elige un intervalo con sesiones conocidas y pulsa **Keep Screen On & Sync**. Comprueba sesiones antiguas en **Progreso → Historial** y las fechas en **Actividad**. Verifica que el permiso de Apple Salud cubra todo el rango elegido.
5. Guarda una carrera en el reloj. Al recibirla, abre su ficha y compara duración, distancia, calorías y pulso con Fitness. Registra también una sesión de fuerza simultánea en VANT y en el reloj. Revisa una sola sesión con series, cargas y récords de VANT más métricas del reloj. Revisa la imagen y el sticker. Si hay dos coincidencias, confirma que VANT te pide elegir.
6. Envía otra vez el mismo intervalo y verifica que el conteo y el tiempo no aumenten. Para probar el segundo plano, activa **Background Sync**, guarda un entrenamiento nuevo, bloquea el teléfono y registra cuánto tarda en aparecer sin pulsar sincronizar. iOS decide cuándo concede ejecución.
7. Desconecta desde VANT. Comprueba que se conserva el historial y HealthySync deja de enviar con el código anterior. Reconecta con el nuevo código y verifica otra recepción. Prueba **Borrar los datos de Salud importados** únicamente en un perfil desechable.

## Activación y rollback

1. En staging, monta un volumen persistente en la ruta exacta de `DATA_DIR`. Tras reiniciar, verifica que los registros de un usuario de prueba sigan disponibles. Verifica que Node pueda importar `node:sqlite` y que `ORIGIN` sea la URL HTTPS pública efectiva. El Dockerfile versionado usa Node 26. Las pruebas locales usaron Node 22.
2. Antes de activar, haz un respaldo consistente con el servicio detenido o con el mecanismo de backup de SQLite. Conserva el volumen y la versión de la revisión. Custodia `VANT_HEALTHSYNC_KEY` por separado. Restaura primero en un entorno aislado y comprueba `PRAGMA quick_check` y una lectura real con el propietario correcto. Verifica la retención del respaldo y el aviso/consentimiento con el operador.
3. Configura `VANT_HEALTHSYNC_KEY` con 32 bytes en hex en los secretos del entorno y activa `VANT_HEALTHSYNC=1`. Reinicia y repite en staging el checklist de conexión. Comprueba rechazo de token revocado y preservación de datos tras otro reinicio. Revisa los tiempos de respuesta al acercarte a 100 atletas.
4. Para pausar, desactiva la flag y reinicia. El módulo se oculta y la ingestión responde 404. Conserva el volumen y la clave para recuperar la conexión. Restaura un respaldo solo si hace falta recuperar datos y siempre después de comprobarlo fuera de producción.

La normalización y las referencias sirven como base para VANT Intelligence. Quedan las comprobaciones físicas específicas indicadas arriba y la validación operativa en Railway.
