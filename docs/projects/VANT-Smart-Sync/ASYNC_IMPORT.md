# Importación contextual en VANT

HealthySync lee Apple Salud en iOS. Su API de servidor recibe lotes y ofrece lecturas. La acción nativa **Sync Now in Background** puede usarse en las automatizaciones de iOS existentes cuando el sistema permite que se ejecuten. En la documentación oficial no aparece una interfaz para que una PWA solicite ese envío sin cambiar de aplicación. El Engine y Wrapper v2.1 conservan su comportamiento. [Sync and Shortcuts](https://healthysync.app/docs/sync) · [Sync API](https://healthysync.app/support)

El botón del aviso solicita una comprobación local. VANT guarda las solicitudes pendientes por cuenta, servidor y objetivo en ese navegador. Las revisa en primer plano y al volver a abrir la app, con una comprobación cada minuto mientras VANT está visible. Una entrega ajena al objetivo no confirma la solicitud. No hay promesa de tiempo de entrega de Apple Salud.

Los registros de entrenamientos permanecen en su fuente. Historial y el detalle aplican la conciliación existente de estadísticas de HealthySync al presentar el registro. Un vínculo explícito se reserva para su sesión. El emparejador exige una correspondencia inequívoca por intervalo y conserva las grabaciones externas como actividades independientes cuando falta una sesión compatible. Los casos ambiguos quedan disponibles para revisión. Este parche usa la proyección existente del piloto y no incorpora el motor de ocurrencias de la rama `codex/vant-smart-merge`.

La activación usa la flag contextual ya existente y conserva el alcance de una sola cuenta. El parche queda local hasta la validación física con Roy.
