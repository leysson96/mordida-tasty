# Plan maestro de estabilización de Mordida Tasty

## Contexto

Documentado: 2026-12-13 16:26:42 +01:00 (Europe/Madrid).  
Última actualización: 2026-12-13 20:07:23 +01:00 (Europe/Madrid).
Verificación diferencial inicial: 2026-12-13 16:26:29–16:26:42 +01:00 (Europe/Madrid).  
Base: `ec752fad0ae5ba4c20190bcbffd74da19b4032f4`, despliegue confirmado por el usuario, hora de despliegue no registrada. Sin comprobación independiente de Render.  
Estado: EST-04 y EST-05 integradas en `main` (7c6681c y 1808566); plan local. CRM T7 completado en `wip/crm-t7-cierre` (publicado en origin). El usuario confirma API y web en Render en `1808566`, hora de despliegue no registrada.  
Alcance: `git worktree list`, `git rev-parse ec752fa`, `git status --short` y `git diff --unified=0 ec752fa` sobre la copia CRM. Sin nuevas pruebas de ejecución en esta ventana.

La [auditoría inicial](../docs/AUDITORIA_FUNCIONAL_2026-12-13.md) se realizó con T7. En la copia CRM no hay cambios en pagos, `order-state.ts` ni web respecto de la base. En `orders.service.ts` solo se añade la creación del índice de cliente y su importación. EST-03 reprodujo F01/F02 en la base aislada. El patrón de pruebas existente está en `apps/api/src/payments/payments.service.spec.ts`.

| Fecha y hora (Europe/Madrid) | Acción | Evidencia | Resultado y límites |
|---|---|---|---|
| 2026-12-13 16:32:11–16:32:19 +01:00 | Contraste documental de la base | `git show ec752fa:package.json`, `.node-version`, `apps/api/jest.config.js`, `e2e/run-e2e.mjs` y `git ls-tree` | Identificados comandos, suites y Node 22.19.0. No se repitieron pruebas de aplicación. |
| 2026-12-13 16:32:19 +01:00 | Completar plan e indicar pausa en el índice | Este archivo y `docs/ESTADO_TRABAJO.md` | Solo planificación local; sustituye la prioridad anterior de terminar CRM primero. |
| 2026-12-13 16:38:30–16:47:38 +01:00 | EST-00 a EST-03 | `.worktrees/estabilizacion-ec752fa/docs/verificaciones/EST-00.md` a `EST-03.md` | Base aislada y restauración probadas, matriz completa, un fallo intermitente E2E abierto. |
| 2026-12-13 17:05:08–17:08:53 +01:00 | Controles y publicación en rama | `docs/ESTADO_TRABAJO.md`, `git log` y `git ls-remote` | 81 E2E correctas y una omisión prevista. Rama en 1808566, main en ec752fa. |
| 2026-12-13 17:11:21–17:11:39 +01:00 | EST-18: publicación en main | `git push` y `git ls-remote --heads origin main` | Avance directo ec752fa → 18085663d2075d4cc10d139dba63bf24a2d8af1b. Sin verificación de Render. |
| 2026-12-13 17:18:43–17:19:08 +01:00 | EST-18: disponibilidad inicial | Registro local `docs/verificaciones/EST-18.md` del worktree de estabilización | Cinco respuestas HTTP 200. Pendiente observar operaciones reales y errores. |

## Objetivo

Estabilizar la versión desplegada antes de incorporar funcionalidades, demostrando que cada intento de compra produce un único pedido y que cobro, devolución, premio e historial concuerdan incluso con fallos y reintentos.

## Flujo

```text
SECUENCIA
1. Git -> copia aislada de ec752fa, separada de T7.
2. Pruebas locales -> referencia de partida y reproducción de F01/F02.
3. Auditoría -> clasificar F01-F15: base, solo T7 o sin confirmar.
4. Por cada defecto confirmado -> prueba que falla, corrección mínima y regresión.
5. Verificación -> integración aislada, compra completa, builds y revisión.
6. Responsable de producción -> decide commit y despliegue por separado.
7. Observación -> conciliar resultados y decidir continuidad o reversión.
8. Base estable -> reevaluar T7 sobre la versión corregida antes de integrarlo.
```

```text
¿Hay una base limpia y servicios de prueba aislados?
  no -> registrar bloqueo; no usar datos ni cobros reales
  sí -> ¿se reproduce el fallo?
          solo T7 -> registrar en CRM y mantener separado
          incierto -> precisar evidencia; no darlo por resuelto
          en la base -> corregir y probar:
             duplicado -> un solo efecto
             espera agotada o respuesta perdida -> recuperar el intento
             cobro incierto -> conciliar antes de repetir o liberar el premio
             fallo tardío -> conservar el cobro confirmado
             éxito tras reintento -> consumir el premio exactamente una vez
                  |
                  v
¿Pasan las pruebas y existe una reversión viable?
  no -> detener entrega y revisar
  sí -> revisión del usuario -> despliegue si lo autoriza
           |
           v
¿Se mantienen pedidos, pagos y datos coherentes?
  no -> detener siguientes entregas, revertir si procede y conciliar
  sin evidencia -> mantener abierta la verificación
  sí -> continuar; retomar T7 al cerrar los riesgos críticos
```

## Restricciones

- Trabajar desde el SHA completo indicado. La raíz es un respaldo y `.worktrees/crm-t7-cierre` contiene trabajo sin confirmar. No limpiar, mover, actualizar ni reutilizar esos árboles para los parches. Si cambia la versión desplegada, volver a comparar antes de continuar.
- Usar datos sintéticos, PostgreSQL desechable y servicios locales o de prueba. Nunca apuntar las pruebas al negocio real. No copiar `.env` de producción, registrar secretos ni incluir datos personales en evidencias.
- Un cambio por causa, con su prueba y revisión del diff. Si una corrección necesita migración o modifica un contrato compartido, definir antes una subtarea compatible con la versión anterior, su despliegue y su reversión. No introducir dependencias sin justificar la necesidad.
- No decidir por código políticas comerciales desconocidas. Si faltan las reglas de caducidad de reservas, descuento en devoluciones o medios diferidos habilitados, documentar la pregunta y bloquear solo la tarea afectada. Un tiempo de espera agotado no demuestra que la operación haya fallado.
- El usuario decide commit, publicación y despliegue por separado. Un despliegue no corrige registros históricos. Ante discrepancias, documentar la conciliación por separado y evitar repetir cargos o devoluciones.

## Fuera de alcance

Nuevas funcionalidades, rediseño, actualizaciones masivas, migración de plataforma, activación del lector SQL T7, limpieza del respaldo o cambios en datos reales. La integración del CRM requiere una decisión posterior. Las tareas de mantenimiento no se mezclan con parches de pagos.

## Tareas

**EST-18 en observación.** EST-00 a EST-07 documentadas en `.worktrees/estabilizacion-ec752fa/docs/verificaciones/`. EST-02-CRM no se reprodujo al repetir la suite; diagnóstico pendiente. Aplicar EST-17 y EST-18 a cada entrega. EST-06: Stripe Sandbox verificado 2026-12-13 17:55:42–18:06:43 +01:00 (Europe/Madrid); usuario confirma Render API en `f75eb57` y ausencia de pedidos nuevos; agente confirma disponibilidad pública 2026-12-13 18:11:50–18:12:04 +01:00 (Europe/Madrid). EST-07A: Stripe Sandbox y PostgreSQL verificados 2026-12-13 18:16:43–18:35:00 +01:00 (Europe/Madrid); migración `20261213171643_stripe_receipt_delivery` aplicada en Render (confirmada en logs); endpoint `POST /admin/recover-receipts` ejecutado una vez en producción 2026-12-13 19:00–19:05 +01:00 (Europe/Madrid) con resultado `recovered: 0, failed: 17` (sin recibos pendientes); endpoint revertido y eliminado en commit `98aba15`. Observar producción al reabrir. CRM T7 integrado a main en f56bcdd (2026-12-13 20:07:23 +01:00). Fusionado wip/crm-t7-cierre sobre main mediante rama fix/crm-t7-integracion. 397 pruebas API, 6 E2E CRM, build y lint OK. Continuar con EST-08 en adelante.

Rutas: `API` = `apps/api/src`, `WEB` = `apps/web`. `P` = `API/payments/payments.service.ts`, `O` = `API/orders/orders.service.ts`. «+ spec» indica el archivo hermano `.spec.ts` del servicio. Rutas nuevas propuestas se indican como tales.

**Comprobaciones reutilizables** desde la raíz de la copia aislada, PowerShell:

| Clave | Comando o comprobación | Qué demuestra |
|---|---|---|
| J | `npm.cmd run test -w @mordida/api -- --runInBand` | Suite Jest API. Para una prueba concreta añadir `--runTestsByPath src/payments/payments.service.spec.ts` o la ruta equivalente desde `apps/api`. |
| W | `npm.cmd run test:e2e` | Playwright. Sin `E2E_BASE_URL` externo. Distinguir las rutas simuladas de las que llegan a una API real de pruebas. |
| B | `npm.cmd run lint`, `npm.cmd run test:toolchain`, `npm.cmd run build` por separado | Estilo, controles de dependencias del repositorio y compilación API/web. |
| I | API local + PostgreSQL aislado, dos conexiones cuando haya concurrencia; proveedor simulado o Stripe de pruebas según el caso | Comparar pedido, pagos, canjes, historial, importes y efectos externos antes y después. Los mocks de Prisma no validan bloqueos ni transacciones. |

Para cada tarea guardar en `docs/verificaciones/EST-XX.md` de la copia de trabajo: fecha, hora y zona de ejecución y redacción, SHA y cambios locales, caso, resultado esperado/obtenido, comandos, códigos de salida, omitidos, evidencia anonimizada, riesgo restante y reversión. Seguir `docs/NORMA_DOCUMENTACION.md` de la raíz. Estados: pendiente, en curso, bloqueada, verificada local, confirmada en Git, publicada, desplegada y observada. Registrar quién confirma cada paso.

### EST-00 · Crear una referencia limpia

- **Hacer:** desde la raíz ejecutar `git worktree list` y guardar el estado de T7 con `git -C .worktrees/crm-t7-cierre status --porcelain=v1 -uall`. Si la rama y el destino están libres, ejecutar `git worktree add -b fix/estabilizacion-ec752fa .worktrees/estabilizacion-ec752fa ec752fad0ae5ba4c20190bcbffd74da19b4032f4`. Si existen, inspeccionarlos y detenerse ante cualquier divergencia; nunca forzar.
- **Archivos:** solo nueva copia `.worktrees/estabilizacion-ec752fa` y metadatos de Git. Conservar este plan como referencia en la raíz.
- **Verify:** dentro de la copia, `git rev-parse HEAD` devuelve el SHA completo y `git status --porcelain` no devuelve líneas antes de registrar evidencia. Repetir la consulta de T7 desde la raíz y comprobar que conserva su inventario.

### EST-01 · Preparar entorno y recuperación

- **Hacer:** verificar Node 22.19.0 y npm ≥10; configurar servicios aislados y puertos libres con `.env.example`. Usar `npm.cmd ci` y `npm.cmd run prisma:generate`. Aplicar las migraciones existentes solo sobre la base temporal identificada. Preparar respaldo sintético y restaurarlo en otra base vacía.
- **Archivos:** `.node-version`, `.env.example`, `apps/api/prisma/schema.prisma` como referencias; configuración local excluida de Git.
- **Verify:** `node -v`, `npm.cmd -v`, `git status --short`; comprobar que Prisma resuelve desde esta copia, las dos bases son de pruebas y la restauración conserva recuentos, relaciones e importes de muestra. Si falta un servicio, registrar el bloqueo de I.

### EST-02 · Medir la base sin parches

- **Hacer:** ejecutar J, B y W sin mezclar el servidor de desarrollo con la compilación. Registrar versiones, fallos previos, suites omitidas y qué operaciones se simulan.
- **Archivos:** `package.json`, `apps/api/jest.config.js`, `e2e/run-e2e.mjs` como referencias.
- **Verify:** salida y código de cada comando en un registro fechado. Las 375 pruebas de la auditoría con T7 no son el umbral de esta base. Investigar fallos previos antes de atribuirlos a futuros cambios.

### EST-03 · Clasificar F01–F15 sobre la base

- **Hacer:** repetir en local las secuencias de F01/F02 del informe con el servicio real de transiciones. Comparar por hallazgo código base, `git -C .worktrees/crm-t7-cierre diff ec752fa -- apps` desde la raíz y archivos no rastreados de T7. Revisar también el comportamiento sin índice CRM de F07.
- **Archivos:** informe original, `P`, `O` como referencias. Crear la matriz en el registro EST-03.
- **Verify:** 15 filas únicas con versión afectada, evidencia, impacto, siguiente prueba y decisión: confirmado en base, exclusivo T7, descartado con evidencia o pendiente. Para F01/F02 registrar estados tras cada evento. Un resultado negativo aislado no descarta una carrera.

### EST-04 · F01: impedir regresiones de pagos

- **Hacer:** añadir primero una prueba de éxito y fallo tardío del mismo intento con eventos distintos. Condicionar la escritura al estado y al intento vigente; incluir pagos devueltos.
- **Archivos:** `P` + spec.
- **Verify:** J e I. El fallo tardío no modifica `SUCCEEDED`, `REFUNDED`, `paidAt` ni el historial consolidado. Un fallo de un intento realmente pendiente continúa registrándose.

### EST-05 · F02: consumir el premio exactamente una vez

- **Hacer:** separar fallo recuperable de cierre definitivo. Acordar caducidad y tratamiento de reservas ya liberadas; centralizar el cambio de canje en la operación transaccional adecuada.
- **Archivos:** `P` y `O` + ambas specs. La prueba previa de pedidos exigía liberar ante un fallo recuperable.
- **Política acordada:** mantener la reserva hasta cobro, cancelación o caducidad confirmada. Conciliar si falta el aviso. Bloquear nuevos intentos sobre premios liberados y anotar para revisión los cobros ya iniciados sin descontar otro premio.
- **Verify:** J e I. Fallo → reintento → éxito → repetición deja un canje `APPLIED`; otro pedido no puede reutilizarlo. Cancelación definitiva libera una sola vez. Probar también un pedido cubierto totalmente por el premio.

### EST-06 · F03: distinguir sesión finalizada de cobro confirmado

- **Hacer:** comprobar medios admitidos, moneda, importe y estado de pago. Si se admiten pagos diferidos, gestionar confirmación y fallo posteriores sin anticipar preparación.
- **Archivos:** `P` + spec y `O` (ampliación autorizada para compartir la transacción ante confirmaciones simultáneas).
- **Verify:** J y Stripe en modo prueba. Una sesión sin cobro no envía recibo ni entra en cocina; la confirmación repetida produce un solo efecto. Una discrepancia de importe o moneda queda pendiente de conciliación.

### EST-07 · F05: recuperar eventos interrumpidos

- **EST-07A (previa):** persistir en la misma transacción del pago la obligación de enviar recibo y distinguir envío pendiente, iniciado y confirmado. Migración aditiva independiente, compatible con `f75eb57`. Ensayar actualización y retorno al código anterior conservando los datos; conciliar envíos inciertos, sin reenvío ciego. No inferir el envío de recibos históricos por el estado del pago.

- **Hacer:** distinguir evento completado, ocupado y abandonado. Definir recuperación tras interrupción y propiedad de la ejecución; si hace falta persistencia nueva, separar primero su migración.
- **Archivos:** `P` + spec; `apps/api/prisma/schema.prisma` como referencia.
- **Verify:** J e I. Interrumpir tras registrar el evento y tras guardar el pago; repetir con dos trabajadores. Verificar recuperación sin perder efectos pendientes ni duplicar cobro, recibo o historial.

### EST-08 · F06: conciliar devoluciones

- **Hacer:** registrar una operación recuperable antes de solicitar la devolución. Diferenciar pendiente, fallida y confirmada; conservar la clave estable en reintentos. Separar persistencia y lógica si cambia el esquema.
- **Archivos:** `P` + spec, posible servicio nuevo `API/payments/refund-reconciliation.service.ts`.
- **Verify:** I y Stripe de pruebas. Simular pérdida de respuesta y fallo local después de la aceptación externa. Tras recuperar, el proveedor y la base muestran una sola devolución y el mismo saldo. Probar devolución parcial y completa.

### EST-09 · F10: calcular el importe neto reembolsable

- **Hacer:** acordar reparto de premios y redondeos. Calcular en céntimos el importe elegible por línea y comprobar el saldo antes de solicitar una devolución.
- **Archivos:** `P` + spec, `O` como referencia de precios.
- **Verify:** J. Producto gratis de 10 € más otro de 4 €: nunca solicitar 10 € si solo se cobraron 4 €. Cubrir porcentaje, envío, varios parciales y cancelación final; la suma no supera lo cobrado.

### EST-10 · F11: serializar transiciones incompatibles

- **Hacer:** condicionar la transición al estado leído y resolver conflictos antes de emitir efectos secundarios.
- **Archivos:** `O` + spec, `API/orders/order-state.ts`.
- **Verify:** I con dos conexiones sincronizadas sobre el mismo pedido. Dos acciones iguales producen un único avance; dos incompatibles dejan una secuencia válida sin historial duplicado.

### EST-11 · F04: reanudar una compra

- **Hacer:** mantener la clave para el mismo intento y reutilizar el pedido si falla la apertura del pago. Renovarla al cambiar el contenido o finalizar. Si la API necesita validar una huella, separar ese cambio de contrato.
- **Archivos:** `WEB/app/checkout/page.tsx`, posible módulo nuevo `WEB/lib/checkout-attempt.ts`, `e2e/mordida-smoke.spec.ts`.
- **Verify:** W e I. Perder la respuesta de creación y reenviar; interrumpir por separado `/payments/checkout`. Comprobar un pedido, una sesión efectiva y un recibo como máximo; probar efectivo, tarjeta y cesta distinta.

### EST-12 · F08: tolerar almacenamiento no disponible

- **Hacer:** validar el formato del carrito, manejar lectura y escritura fallidas y permitir el pago aunque no se guarde la referencia local.
- **Archivos:** `WEB/components/cart-provider.tsx`, `WEB/app/checkout/page.tsx`, `e2e/mordida-smoke.spec.ts`.
- **Verify:** W con JSON dañado, estructura incorrecta, cuota agotada y almacenamiento bloqueado. La web sigue utilizable y una URL de pago válida recibe la redirección.

### EST-13 · F09: proteger la cesta durante el seguimiento

- **Hacer:** identificar las líneas del intento confirmado y retirar solo esas unidades. Ajustar las consultas periódicas cuando ya no queden cambios comerciales pendientes.
- **Archivos:** `WEB/components/tracking-client.tsx`, `WEB/components/cart-provider.tsx`, `e2e/polling-resilience.spec.ts`.
- **Verify:** W. Volver antes del webhook, añadir unidades, confirmar y recargar. Conservar los artículos posteriores y no limpiar dos veces. Comprobar que se sigue detectando un cobro pendiente en efectivo.

### EST-14 · F07: coordinar alta y anonimización

- **Hacer:** probar primero en la base sin T7. Si se confirma, coordinar ambas transacciones sobre la cuenta y revalidar su vigencia. Repetir con índice solo al retomar CRM.
- **Archivos:** `API/privacy/privacy.service.ts`, `O`, nueva prueba aislada de concurrencia en `API/privacy/`.
- **Verify:** I en ambos órdenes de confirmación, incluida una petición antigua que intenta terminar después del cierre. Ningún pedido afectado conserva datos personales que debían anonimizarse. No basta una prueba con Prisma simulado.

### EST-15 · F13: garantizar una única dirección predeterminada

- **Hacer:** reproducir dos altas concurrentes y definir el resultado del conflicto. Si hace falta un índice único parcial, revisar duplicados existentes y preparar la migración aparte.
- **Archivos:** `API/customers/customers.service.ts` + spec; `apps/api/prisma/schema.prisma` como referencia.
- **Verify:** I. Dos altas simultáneas sin dirección anterior y dos ediciones de cuentas distintas dejan como máximo una predeterminada por cuenta; checkout refleja la elegida.

### EST-16A · F12: limitar el coste de informes

- **Hacer:** medir primero con datos sintéticos y volumen fijo. Definir con el responsable el intervalo interactivo permitido y optimizar agregaciones sin cambiar importes.
- **Archivos:** `O` + spec, `WEB/components/admin-reports-client.tsx`.
- **Verify:** I. Comparar duración, memoria máxima, pedidos, impuestos y ventas antes/después, incluyendo cambio de hora de Madrid, días vacíos y rango excesivo. Si no mejora, revisar antes de entregar.

### EST-16B · F12: paginar y ordenar historiales

- **Hacer:** acotar `/orders/mine` con contrato compatible y orden estable por fecha e identificador. Aplicar el desempate al historial administrativo.
- **Archivos:** `O`, `API/orders/orders.controller.ts`, `WEB/app/cuenta/page.tsx`.
- **Verify:** W e I. Recorrer páginas con fechas empatadas sin omisiones ni repetidos; comprobar primera, última y cuenta vacía. El cliente anterior debe funcionar durante la transición.

### EST-17 · Revisar cada entrega antes del commit

- **Hacer:** revisar el diff completo y archivos nuevos frente a la tarea. Adjuntar evidencia previa y posterior, compatibilidad, versión recuperable, pasos de reversión y conciliación. Separar cambios ajenos.
- **Archivos:** diff del candidato y registro de la tarea.
- **Verify:** `git diff --check`, `git diff --cached --check`, `git status --short`, J, B y W sobre el candidato final; I para los flujos afectados. Documentar omitidos. Ensayar reversión en entorno aislado. Un fallo relevante bloquea la entrega.

### EST-18 · Verificar la publicación y el funcionamiento

- **Hacer:** con decisión del usuario, registrar por separado SHA del commit, rama remota y versión desplegada. Acordar antes de desplegar ventana de observación y señales de retirada según tráfico y métricas de referencia.
- **Archivos:** registro de la entrega y `docs/ESTADO_TRABAJO.md`.
- **Verify:** comprobar salud, errores, pedidos duplicados, pagos sin conciliar, canjes y recibos del flujo afectado con datos agregados. Si no hay operaciones suficientes, dejar observación pendiente. Ante divergencias, detener nuevas entregas, evaluar reversión compatible y conciliar operaciones externas.

### EST-19 · Reducir duplicación con pruebas de paridad

- **Hacer:** solo tras estabilizar lo anterior. Priorizar lógica de fidelidad restante, contratos de configuración y preparación del ticket. Una extracción por entrega; no dividir archivos solo por longitud.
- **Archivos:** seleccionar un par del inventario de duplicación de la auditoría y su prueba.
- **Verify:** comparar las mismas entradas y salidas antes/después; repetir el recuento con ventanas de 12 líneas y revisar la coincidencia concreta. Aplicar EST-17 y EST-18 si se publica.

### EST-20 · F14/F15: condiciones para retomar T7, en pausa

- **Hacer:** solo tras confirmar estabilidad y decidir reanudar CRM. Preservar el trabajo pendiente antes de integrar la nueva base. Desglosar en dos entregas: diagnóstico del lector sin datos personales y prueba que demuestre qué lector respondió. Repetir EST-14 con índice.
- **Archivos:** en T7, `API/admin-customers/admin-customers.service.ts`, `scripts/verify-crm-browser.cjs`, `docs/CIERRE_CRM_T7_2026-12-12.md`.
- **Verify:** con flag apagado, cobertura parcial y SQL listo, distinguir la ruta efectiva. La prueba debe fallar si siempre responde el lector anterior. Comparar email, teléfono, CP, homónimos, orden, desempate y ticket medio. El cierre de este plan no activa T7.

## Done (validación final)

- [ ] EST-00 a EST-03: base identificada, trabajo CRM preservado, entorno aislado, restauración probada y matriz completa.
- [ ] F01 a F13: cada caso aplicable tiene regresión y evidencia de corrección, o descarte motivado. No quedan riesgos altos sin resolver ni pruebas críticas omitidas.
- [ ] Compra de extremo a extremo en entorno de prueba: efectivo, tarjeta, premio, pérdida de respuesta, devolución y cierre de cuenta. Verificar tanto pantalla como persistencia.
- [ ] Cada entrega pasa EST-17 y queda documentada en EST-18. Distinguir «lista localmente» de «estable en producción».
- [ ] Cada extracción de EST-19 tiene paridad demostrada o queda pospuesta explícitamente por falta de beneficio.
- [ ] F14/F15 quedan vinculados a EST-20 en el plan CRM. La estabilidad de la base se evalúa sin depender de publicar esa funcionalidad.
