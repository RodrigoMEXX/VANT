# VANT Connect con HealthySync

## Auditoría y decisión

Se tomó como base el piloto remoto de VANT en `dac41e1b605ce87453eae4dfc70e6a999b2f246d`. La implementación vive en `feature/vant-connect-healthsync`, con su propio worktree. El checkout anterior tenía modificaciones sin publicar para FIT, XML y Atajos. Su contenido queda en ese checkout; la rama HealthSync usa las funciones que ya estaban en el piloto remoto. No se encontraron AGENTS.md ni Master Plan en esa revisión.

VANT sigue siendo una PWA React/Vite con API Node, sesiones firmadas y almacenamiento persistente por perfil. El puente es la aplicación gratuita **HealthySync** publicada por Yash Garg, aplicación 6776575569. Se verificaron la versión de la tienda mexicana y el código de la [versión estable 1.0.6](https://github.com/megabyte0x/healthysync/releases/tag/v1.0.6), SHA `73c7494c6446a12ba3fd9998b0a5b091893bde36`. En esa versión se puede elegir **Your Own Backend** durante el alta, antes de pedir acceso a Salud.

```text
Reloj → Apple Health → HealthySync → API existente de VANT
                                     ↓
                    SQLite en el volumen existente y datos cifrados
                                     ↓
                    VANT Connect · Salud y recuperación · Historial
```

Se verificaron en el upstream `OnboardingDestinationView.swift`, `APIClient.swift`, `HealthKitManager.swift`, `HealthNormalizer.swift`, `SyncEngine.swift`, `SyncBatch.swift`, el FastAPI, su esquema y la guía `healthsync-backend-setup`. El adaptador utiliza los DTO y la convención de reintentos. VANT conserva su propio proceso Node, la infraestructura y el modelo de permisos. El módulo de un proveedor vive en `api/sources`; los proveedores futuros pueden resolver el mismo modelo de señales sin asumir las unidades de Apple.

## Modelo

- Los entrenamientos recibidos se almacenan como sesiones de deporte de solo lectura en el contexto privado del propietario. Se incorporan a **Historial** junto con los entrenamientos y actividades del modelo existente. La vinculación a una rutina programada es una referencia privada y mantiene intactos los registros y series del atleta.
- Se incluye el identificador de origen, propietario, origen/datos del dispositivo, fechas UTC, zona IANA del lote, fecha local e importación. El valor original y las fechas viajan dentro del registro cifrado. Si el cliente cambia de zona, la zona del lote es la referencia disponible. Los resúmenes de sueño se asignan a la fecha local de despertar.
- Se deduplica por cuenta, tipo e ID estable, incluso en lotes de distintos dispositivos. Con ID distinto, Historial reduce duplicados cercanos del mismo deporte y conserva una actividad manual cuando coincide. Casos ambiguos permanecen separados.
- El resumen de sueño agrupa episodios por fecha local de despertar y suma el tiempo dormido sin repetir tramos solapados entre fuentes. El sueño despierto/en cama queda disponible como muestra y se excluye de la duración dormida. Una fase solapada y ambigua cuenta como sin fase. Por día se priorizan las muestras individuales de HRV/RHR sobre el resumen del proveedor.
- La base de recuperación devuelve promedios previos de 28 días y número de días medidos. Se requiere un mínimo de siete días para un promedio de referencia. El módulo no cambia los planes ni presenta una puntuación de recuperación.
