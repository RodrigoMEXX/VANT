# VANT Performance Reports · Paquete 4A

Desde Atletas → Rendimiento → Generar informe, el entrenador abre un configurador que hereda atleta y rango. Puede elegir otro atleta de sus conexiones activas o del gimnasio abierto, si el directorio indica permisos para entrenamientos y métricas. El servidor vuelve a comprobar ambos permisos. Los rangos predefinidos son de 7, 28 y 90 días cerrados. El rango personalizado admite hasta 366 días e incluye hoy si se selecciona.

- **Informe ejecutivo.** Resumen, adherencia y dosis, carga interna y observaciones. Puede incluir las series semanales en tabla y la última observación de cada variante.
- **Informe de rendimiento.** Añade gráficas semanales y tablas de evolución, con todos los puntos disponibles de carga y e1RM por variante. Ambos formatos permiten excluir secciones. Las observaciones son texto manual que permanece en memoria y se vacía al cambiar de atleta.

## Datos y permisos

Vista previa e impresión envían peticiones independientes a `GET /api/trainer/member/performance`. El endpoint carga el rango completo mediante Analytics Core, autoriza por solicitud y aplica su alcance más estricto a planes. La exportación se genera desde la respuesta fresca, aunque ya exista una vista previa. La selección de otro atleta o rango invalida el documento e ignora respuestas anteriores. Al regresar a la ventana, se limpia la vista previa y la siguiente generación consulta los permisos vigentes. Si hay revocación mientras una vista previa ya está visible en una ventana activa, se detecta en la próxima consulta. Una copia PDF ya guardada queda bajo control del destinatario. No se suben informes, observaciones ni enlaces públicos.

La presentación utiliza valores, comparaciones y universos de observaciones del contrato. Los cambios incluyen referencias previas y absolutas cuando están disponibles. Las versiones del núcleo y de los bloques incluidos aparecen en el documento. Las tablas distinguen cero de ausencia de dato mediante un guion. La carga interna se identifica como subtotal cuando corresponde. Carga interna, volumen, duración y distancia conservan sus propias unidades. El informe no etiqueta una diferencia como mejora deportiva. Analytics Core no expone récords personales verificados para este consumidor, por lo que se omiten. No se compara el e1RM entre variantes.

## Impresión y PDF

El informe reutiliza la infraestructura de impresión y las gráficas vectoriales del informe del atleta. La vista previa muestra un documento editorial de papel en ambos temas, dentro de un iframe aislado. Imprimir / guardar como PDF abre el diálogo del navegador o el servicio nativo. La opción de guardar PDF y el nombre final dependen de esa plataforma. El nombre sugerido incluye marca, tipo, atleta y fechas. Se solicita formato A4. Los cuadros y las gráficas se mantienen juntos y las tablas repiten su encabezado en las páginas siguientes. Chromium imprime los números de página CSS e iOS los dibuja de forma nativa. En navegadores sin soporte para cajas de margen CSS, los números de página dependen de la opción de encabezados y pies del navegador.

No se incorporaron dependencias, migraciones, endpoints, servicios externos ni cambios a las fórmulas de Analytics Core.
