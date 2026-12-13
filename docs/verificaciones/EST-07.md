# EST-07 · Recuperación de eventos

Redacción: 2026-12-13 18:14:32 +01:00 (Europe/Madrid).
Actualización: 2026-12-13 18:59:10 +01:00 (Europe/Madrid).
Verificación: 2026-12-13 18:13:55–18:18:23 y 18:33:07–18:35:00 y 18:55:00–18:59:10 +01:00 (Europe/Madrid).
Base `fix/estabilizacion-ec752fa`, `a9c4224facd6ee5f67a181eebf562e3c6d9cc90c`. Código implementado, probado localmente y publicado, sin ejecutar recuperación en producción.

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

## Próximos pasos (tiempo de usuario)

1. Render API desplegado bajo `a9c4224` (confirmado por usuario).
2. Ejecutar una vez `POST /admin/recover-receipts` con sesión de administrador autenticada (2FA).
3. Guardar la respuesta (`recovered` y `failed`).
4. Avisar al agente para revertir el endpoint temporal con un nuevo despliegue.
5. Observar producción al reabrir el restaurante.

## Reversión

Desplegar una versión del código sin el endpoint `/admin/recover-receipts`. Las columnas de base de datos se mantienen; no se eliminan para no perder el historial de recibos enviados.
