# Functional Cleanup A2 — presentación

Base: A1, `6e1048f0`. Rama local independiente. Alcance: accesos al catálogo,
promociones en Cuenta, integraciones heredadas no vinculadas y búsqueda asociada.

1. Probar los accesos visibles primero. Ocultar altas nuevas, no desvincular ni
   cambiar rutas, permisos, estado, API o configuraciones.
2. Retirar el reporte al proyecto de origen y la descarga de su APK. Conservar
   demos, catálogo personal, instalación PWA y atribución legal.
3. Confirmar que el CSV de Integraciones y el de Datos abren la misma hoja;
   conservar Datos y su búsqueda. No cambiar formatos de importación/exportación.
4. Revisar solo los recorridos afectados y compilar. No publicar ni iniciar otro bloque.

## Resultado de interfaz
| Superficie | Se retiró de la vista habitual | Se conserva |
|---|---|---|
| Biblioteca, ficha de ejercicio, Cuenta y Módulos (D21/D23) | Entrada a Comunidad, sugerencias públicas en la ficha, reporte de ejercicio al repositorio de origen | Catálogo, demos, notas propias, procedencia de las copias previas, moderación Owner y ruta heredada |
| Integraciones / importación (D06–D07, D09–D12, D14–D16) | Alta de Apple Health nativo, Health Connect, Hevy API, openNutrition, Strava y WebDAV; lista «Works with» y anuncio de openRunning | VANT Connect/HealthySync; gestión de vínculos existentes elegibles; importación Hevy por archivo y otros formatos que ya admite; Calendar Feed y Webhooks sin cambios |
| Relojes (D08) | Instalación de Zepp y emparejamiento nuevo en Ajustes y en la búsqueda | Acceso de gestión para desvincular relojes ya emparejados, sin cambiar el relay |
| Datos (D19) | Duplicado «Spreadsheet (CSV)» en Integraciones y su resultado en búsqueda | «Export as spreadsheet (CSV)» de Datos, que invocaba la misma hoja, CSV y exportaciones de privacidad |
| Acerca de (D55/D56) | Descarga del APK del proyecto de origen, reseñas y donaciones promocionales | Versión, actualizador de binarios existentes, instalación de la PWA VANT, código fuente, NOTICE y créditos |

No se modificaron rutas, permisos, endpoints, claves, flags ni registros. El
texto «Pair a compatible app» (D13) no existe en el código de esta base;
cotejar de nuevo al componer el candidato antes de llevarlo a Staging.
D62: Railway Web copia `frontend/dist` al document root; `website/` no
forma parte de esa imagen. No se modificó la landing separada ni se supuso
que no se publique por otro canal. Eliminar registros, restricciones
comerciales y cambios de backend no pertenecen a A2.

La futura prueba física debe verificar que los accesos retirados no reaparezcan
en Cuenta o en la búsqueda, que los vínculos configurados conservan el acceso
a gestión y que los accesos legales y de datos siguen disponibles. No subir
a GitHub ni a Staging hasta reunir al menos tres bloques listos, manteniendo
las modificaciones visuales ya aprobadas fuera de esta rama.

## Verificación local
- Pruebas dirigidas: 174/174 en 14 suites (13 suites de la ejecución principal,
  más la suite de fichas revalidada completa tras corregir una aserción de
  mayúsculas del fixture).
- Compilación Vite y comprobación de espacios del diff: correctas.
- Simulación DOM de los accesos, HealthySync y gestión de vínculos; todavía no
  es una validación física de iPhone, Android ni una prueba desplegada.
- Reversión: revertir únicamente el commit de A2; no hay migraciones.
