# EST-07 · Recuperación de eventos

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
