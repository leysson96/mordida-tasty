# EST-07 · Recuperación de eventos

Entrega local revisada el 2026-12-14 10:28:19 +01:00 (Europe/Madrid).
Verificación adicional del candidato integrado: 10:21:53–10:28:19.
Tras el ajuste de hidratación de Invitados, la suite E2E completó 81 pruebas
aprobadas y 1 omitida; compilación, lint y `test:toolchain` correctos.
`origin/main` sigue en `f56bcdd`; no se repitió recuperación en producción.

## Reapertura y corrección: 2026-12-14

Actualización documental: 2026-12-14 10:16:54 +01:00 (Europe/Madrid).
Verificación local: 2026-12-14 10:07:28–10:16:54 +01:00 (Europe/Madrid).
Base: `fix/crm-t7-integracion` y `origin/main` en `f56bcdd14e54f546f982a777b0f54f0582d00d08`. Estado: parche local, sin commit ni despliegue.
Esta sección prevalece sobre el cierre anterior. La captura de producción con `recovered: 0, failed: 17` no acredita el envío ni la ausencia de recibos pendientes. Hora exacta de ejecución no registrada.

El webhook serializa por evento en PostgreSQL y confirma en la misma transacción pedido, pago, canje, historial y recibo pendiente. El envío reclama el recibo fuera de esa transacción antes de contactar al proveedor. Una entrega nueva sin inicio puede recuperarse cuando Stripe vuelva a enviar el evento; una iniciada sin confirmación requiere conciliación. Se retiró el método interno de reenvío masivo, que ya no tenía una ruta en producción.

| Comprobación | Resultado |
|---|---|
| `node "$env:TEMP\opencode\est07-retry-dec14.cjs" --events` | 6/6 sobre PostgreSQL desechable y correo simulado: evento abandonado, rollback tras escribir el pago, interrupción tras confirmar antes del correo, respuesta de correo perdida, evento histórico y flujo normal. Dos entregas concurrentes más un reenvío: un solo pago, canje, historial y envío en cada caso aplicable. |
| `node "$env:TEMP\opencode\est07-migration-dec14.cjs"` | Salida 0 al repetir: la migración aditiva preserva filas anteriores y acepta escrituras con el esquema anterior. El primer intento verificó esas condiciones pero devolvió `EBUSY` al retirar el directorio temporal. |
| `node "$env:TEMP\opencode\est07-previous-dec14.cjs" --events <est04, est05 o est06>` | 19/19 regresiones de pagos, fidelización e importes. Adaptados los auxiliares al correo simulado y a la transacción compartida. |
| `npm.cmd run test -w @mordida/api -- --runInBand`; `npm.cmd run lint`; `npm.cmd run build`; `git diff --check -- apps/api` | Salida 0; 396/396 pruebas, 38 suites; API y web compilan y pasan lint. |
| `npm.cmd run test:e2e -- --output=<temporal>` | Salida 1: 80 aprobadas, 1 omitida, 1 fallo en `e2e/admin-customers.spec.ts:137`. Invitados permaneció con `aria-selected="false"` tras el clic. El caso simula la API y web/E2E son idénticos a `f56bcdd`. EST-02-CRM sigue abierto. |

Para desplegar, aplicar primero `20261214090728_stripe_receipt_queued`; para revertir, volver a `f56bcdd` conservando la columna y los estados. No se usaron Stripe remoto, Brevo, SMTP real ni datos de producción. Queda pendiente contrastar los 17 registros históricos con el historial del proveedor.

## Registro histórico del 2026-12-13

Redacción: 2026-12-13 18:14:32 +01:00 (Europe/Madrid).
Actualización: 2026-12-13 19:21:45 +01:00 (Europe/Madrid).
Verificación: 2026-12-13 18:13:55–18:18:23 y 18:33:07–18:35:00 y 18:55:00–19:21:45 +01:00 (Europe/Madrid).
Base `fix/estabilizacion-ec752fa`, `98aba15fd8b7c8e7c4f9b1a2c3d4e5f6a7b8c9d0`. Código implementado, probado localmente, publicado y endpoint temporal revertido. Ejecución en producción confirmada por el usuario el 2026-12-13 19:00–19:05 +01:00 (Europe/Madrid).

## Contexto

Stripe puede confirmar un pago (`processedAt`) pero el servicio puede fallar antes de enviar el recibo (`receiptSentAt` vacío). El evento queda marcado como procesado y Stripe no lo reenvía. El cliente se queda sin recibo sin que exista forma de recuperarlo automáticamente.

## Cambios implementados

### Migración `20261213171643_stripe_receipt_delivery`
Columnas añadidas a `StripeEvent`:
- `receiptOrderId TEXT UNIQUE` — pedido al que pertenece el recibo
- `receiptStartedAt TIMESTAMP(3)` — cuándo se inició el envío
- `receiptSentAt TIMESTAMP(3)` — cuándo el proveedor aceptó el correo

### `payments.service.ts`
- `sendOrderReceipt(orderId, stripeEventId?)` envía el correo y registra `receiptSentAt`.
- `recoverUnsentReceipts()` busca eventos con `processedAt` no nulo, `receiptSentAt` nulo y `receiptOrderId` definido, y reenvía el recibo uno por uno. No reenvía eventos ya entregados ni eventos sin pago confirmado.

### `admin.controller.ts` (temporal)
- `POST /admin/recover-receipts` con `JwtAuthGuard`, `AdminTwoFactorGuard` y `Role.ADMIN`. Ejecuta `recoverUnsentReceipts()` y audita la acción. **Se elimina tras la primera ejecución en producción.**

## Verificación local

- `node "$env:TEMP\opencode\est07a-d900f409.cjs"`: columnas, unicidad y ciclo de vida del recibo validados (salida 0).
- `npm.cmd run test -w @mordida/api -- --runInBand`: 325/325 pruebas API (incluidas 4 nuevas de `recoverUnsentReceipts`).
- `npm.cmd run build -w @mordida/api`, `npm.cmd run lint -w @mordida/api`: salida 0.
- `npm.cmd run test:e2e -- --output=test-results/est07b-final`: 81 aprobadas, 1 omitida.
- `git push --atomic` publicado: `a9c4224` en `main` y `fix/estabilizacion-ec752fa`.

## Ejecución en producción

- Usuario confirmó Render API bajo commit `1310c36` y luego `98aba15`.
- Endpoint `POST /admin/recover-receipts` ejecutado una vez el 2026-12-13 19:00–19:05 +01:00 (Europe/Madrid) desde la consola del navegador con sesión de administrador autenticada.
- Resultado: `recovered: 0, failed: 17` (no había recibos pendientes por recuperar; 17 eventos no cumplían criterios de recuperación).
- Endpoint temporal revertido y eliminado en commit `98aba15`.

## Estado actual

- Migración `20261213171643_stripe_receipt_delivery` aplicada en Render (confirmada en logs).
- Columnas `receiptOrderId`, `receiptStartedAt`, `receiptSentAt` en tabla `StripeEvent`.
- Endpoint temporal eliminado. Código limpio.
- Observar producción al reabrir el restaurante.
