# T9 · Información legal editable desde administración

## Contexto

- Redacción: 2026-12-22 11:22:32 +01:00 (Europe/Madrid). Base: `850f1a3`,
  con el pie público de T9 en el worktree. Estado actual: implementación
  probada en local, sin commit, publicación en main ni despliegue.
- Actualización documental: 2026-12-22 11:25:18 +01:00 (Europe/Madrid).
  Flujo aprobado por el usuario; pide evitar que se acumule información en el
  menú. Hora exacta de aprobación no registrada. Revisión de código en esta
  edición: la cabecera administrativa ya contiene siete destinos principales.
- Las tres páginas legales de Next.js tienen texto fijo provisional. El pie
  local enlaza a `/privacidad`, `/condiciones` y `/aviso-legal`. Privacidad
  abre el panel existente de preferencias de cookies.
- Referencias: `apps/api/src/admin/admin.controller.ts` protege los ajustes con
  rol ADMIN y segundo factor; `apps/api/prisma/schema.prisma` contiene
  `Setting` y `AuditLog`. La información legal tendrá su propia sección,
  separada del inventario y sin incluir borradores en los ajustes públicos.

## Objetivo

Permitir al administrador mantener el titular y las tres páginas legales desde
el panel, con vista previa y publicación explícita, sin editar código ni
desplegar la web por cada cambio de contenido.

## Flujo

Acceso: **Administración → Menú → bloque de marca y contenido → Información legal**.
Un único enlace de texto lleva a `/admin/menu/informacion-legal`, sin añadir
otra pestaña a la cabecera ni incrustar formularios legales entre los productos.
La ruta anidada conserva el resaltado de Menú. El editor tiene enlace de vuelta.

```text
Información legal                              Volver a Menú
Publicado: fecha y hora · Borrador con cambios

Datos del titular                              Editar
Privacidad                                     Editar
Condiciones de venta                           Editar
Aviso legal                                    Editar

Revisar borrador
```

Al entrar se ve el resumen, no los cuatro formularios abiertos. «Editar» abre
solo el bloque elegido; su encabezado identifica qué se está editando. Guardar
devuelve al resumen. Al salir con cambios sin guardar, permitir seguir editando
o descartarlos explícitamente. En móvil usar una columna sin tablas anchas
ni desplazamiento horizontal. La vista previa muestra un documento a la vez;
el botón de publicación conjunta aparece solo en el paso de revisión.

| Bloque | Campos o acciones |
|---|---|
| Titular común | Nombre o razón social, NIF, domicilio fiscal y correo de contacto. Datos registrales si proceden. Se introducen una sola vez. |
| Privacidad | Texto por apartados; el bloque del titular se genera desde los campos comunes. Se conserva el acceso a las preferencias de cookies. |
| Condiciones de venta | Texto por apartados, incluidas las condiciones reales de pedido, cancelación y reembolso. |
| Aviso legal | Texto por apartados y bloque del titular compartido. |
| Revisión y publicación | Estado, fecha de la última publicación y acciones distintas: guardar borrador, previsualizar y publicar. |

```text
SECUENCIA
1. Administrador → Panel: abre la sección y edita los campos o un documento.
2. Panel → API privada: guarda el borrador, aunque aún esté incompleto.
3. Panel → Administrador: muestra el borrador como se verá en cada página.
4. Administrador autorizado → API: confirma la revisión del responsable y publica.
5. API → Base de datos: valida y publica una versión completa en una operación;
   registra quién publicó, cuándo y qué versión. Evita mezclar textos y titular
   de versiones distintas.
6. Visitante → Página legal: ve solo la versión publicada, en las mismas URL.
```

```text
FLUJO
¿Administrador autorizado? ── no → sin acceso al borrador ni a la publicación.
  sí → editar → guardar borrador → vista previa privada
    ├─ salir sin publicar → el público sigue viendo la versión vigente.
    ├─ faltan campos, textos o conformidad → señalar qué falta; no publicar.
    ├─ otra sesión cambió la versión → avisar y recargar antes de sobrescribir.
    └─ confirmar → publicar titular + tres documentos como una sola versión.
         ├─ error → conservar la versión anterior; permitir reintentar.
         └─ éxito → nueva versión pública; repetir la petición no la duplica.
```

**Primera publicación:** probar el flujo en local con datos ficticios. Preparar
la carga del contenido real desde el panel protegido antes de activar el nuevo
pie en producción. Sin una primera versión aprobada, no activar ese pie ni
presentar el borrador como texto definitivo. Publicar las condiciones solo
cambia su contenido informativo, no las reglas de cobro de la aplicación.

## Restricciones

- Reutilizar sesión administrativa, segundo factor, estilos y controles del
  panel. Validar permisos y campos también en la API. Texto por apartados,
  sin HTML libre. Las versiones privadas nunca viajan en los ajustes públicos.
- No pedir datos reales para desarrollar o probar. No publicar automáticamente
  al guardar ni completar campos legales con información supuesta.

## Fuera de alcance

- Reordenar la navegación operativa, cambiar inventario, modificar reglas de
  checkout o sustituir el panel de preferencias de cookies.

## Tareas

| Entrega | Hacer y ubicación prevista | Verificación |
|---|---|---|
| 1. Borrador privado | En `apps/api/src/settings` y `apps/api/src/admin`, almacenar campos comunes y tres documentos en PostgreSQL siguiendo el patrón `Setting`; lectura y guardado privados con revisión esperada. | Guardar datos incompletos, reabrirlos, rechazar acceso no autorizado y guardar desde dos sesiones sin sobrescribir cambios en silencio. |
| 2. Publicación | En el mismo módulo, validar contenido y conformidad, publicar una copia completa y registrar la acción en `AuditLog` en una transacción. Exponer solo el contenido publicado mediante lectura pública. | Un borrador posterior no altera lo visible; fallo o doble envío no deja una publicación parcial ni duplica el registro. |
| 3. Entrada y editor | En `apps/web/components/admin-menu/brand-section.tsx` colocar un enlace; en `apps/web/app/admin/menu/informacion-legal/` montar el resumen y editor protegido. | Desde Menú llegar al editor y volver; editar, cancelar y guardar cada bloque. En móvil y escritorio verificar que solo haya un editor abierto y ningún campo legal en la lista de productos. |
| 4. Vista previa y confirmación | En la misma sección mostrar la revisión guardada usando la misma presentación de documentos que en las rutas públicas. Indicar pendientes, fecha, estado y conflicto de versión; pedir confirmación explícita. | Recorrer con teclado; no publicar sin revisión completa. Si la versión cambia después de la vista previa, exigir nueva revisión. |
| 5. Páginas públicas y salida | Conectar las tres páginas existentes y `site-footer.tsx` a la versión publicada. Mantener el acceso a preferencias desde privacidad. | Verificar antes y después de la primera publicación, sin mostrar borradores; comprobar actualización de las tres URL sin redesplegar. |

## Done (validación final)

Última edición documental: 2026-12-22 16:01:02 +01:00 (Europe/Madrid).
Verificación con datos ficticios: lint y compilación de API/web; 399 pruebas
de API. Suite E2E: 113 pasaron, 5 omitidas (fin: 16:00:52 +01:00).
Recorrido adicional finalizado a las 16:00:55 +01:00: Chrome a 320, 390 y
1440 px, build local, PostgreSQL temporal y llamadas privadas del navegador
adaptadas al servicio de ajustes de prueba. Verificados ausencia del pie antes
de publicar, vista previa, confirmación conjunta, los tres destinos, cambio
de versión sin redesplegar y preferencias de cookies. Evidencia local:
`%TEMP%\opencode\legal-final-browser\result.log` y
`%TEMP%\opencode\legal-final-e2e.log`. No acredita sesión real en Render
ni aprobación de los textos definitivos.

- API y web: lint, compilación y pruebas de los módulos afectados. E2E en móvil
  y escritorio: borrador → vista previa → publicar → modificar sin publicar.
- Comprobar navegación con teclado, foco al abrir/cerrar un editor y ausencia
  de solapamientos a 320, 390 y 1440 px. El menú principal mantiene sus siete
  destinos y los enlaces del pie apuntan a las tres páginas correctas.
- Antes de activar el nuevo pie en Render: probar con datos ficticios en local,
  habilitar el panel privado, cargar los datos reales y verificar la aprobación
  del responsable y la primera publicación completa. Registrar por separado
  commit, push, despliegue y verificación pública. No cerrar T9 con textos
  provisionales.
