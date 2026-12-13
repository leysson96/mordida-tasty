# Cierre de CRM T7: base limpia y tres bloques

Documentado: 2026-12-12 17:07:49 +01:00 (Europe/Madrid).
Preparacion/verificacion: 2026-12-12 16:55:50 a 17:07:49 +01:00.
Base: ec752fad0ae5ba4c20190bcbffd74da19b4032f4, main remoto reconfirmado.
Rama activa: wip/crm-t7-cierre. Worktree: .worktrees/crm-t7-cierre.
Estado: PREPARACION COMPLETADA; CRM aun NO listo para publicar/activar.
Sin commit, push ni cambios de produccion. No se promete ausencia de errores futuros.

## Continuidad, no reinicio

Esta hoja concreta los TRES bloques pendientes del checkpoint T7. No crea
otra numeracion ni otro CRM. Seguridad publicada queda incorporada por la base.
Audio T9, favicon T8, CSP, reportes y rediseno siguen fuera de esta entrega.

El workspace original fix/search-brand-identity sobre24c48f2 se conserva
intacto, como resguardo. Se copiaron SOLO 27 archivos seleccionados de T7
(codigo, migracion, pruebas, helpers nativos y documentacion), con igualdad
byte a byte y hashes. No se copio .env, node_modules, package.json, lockfiles,
capturas ni el next-env.d.ts generado. Los archivos trackeados trasladados
no tenian cambios de seguridad entre24c48f2 yec752fa: no se sobreescribio el parche.

Manifiesto de transferencia local conservado en el workspace original:
tmp/crm-t7-transfer-20261212.json. Antes de editar documentacion se comprobo
que los 27 originales conservaban sus hashes. El codigo original no se modifico.
No hacer nuevas pruebas/desarrollo sobre la copia antigua con dependencias viejas.

## Que ya existe

Indice OrderCustomerIndex, normalizacion existente, escritura atomica al crear
pedido, invalidacion por trigger, backfill por lotes, lector SQL paginado,
preflight ICU/cobertura, fallback al lector anterior y flag opcional apagado.
CLI read-only por defecto, controles de destino y --apply explicito.
Desempate por ID aprobado; no altera pedidos ni direccion de entrega.

## Flujo y condiciones de activacion

```text
base corregida + CRM preservado
  -> bloque1: indice y ordenacion preparados / escrituras consistentes
  -> bloque2: navegador -> API -> PostgreSQL REAL, en local
  -> bloque3: auditoria y entrega revisada
  -> aprobacion del usuario -> commit/push -> usuario despliega

flag apagado ----------------------> lector anterior
flag activo + requisitos correctos -> lector SQL
indice incompleto/incompatible ---> fallback + diagnostico acotado
fallo de pruebas o privacidad -----> corregir y repetir, no publicar
error real de BD ------------------> no disfrazarlo de lista vacia
```

El fallback conserva disponibilidad pero no cuenta como optimizacion terminada:
evitar que quede activado permanentemente por un indice que nunca se repara.

## Bloque 1: operacion segura del indice

**Hacer**
- Preparar/verificar las collations requeridas mediante operacion explicita,
  en el mismo runtime/locale de la API. Crear solo las ausentes; si hay una
  definicion incompatible, parar con diagnostico. No DROP/REFRESH automaticos
  ni DDL en peticiones HTTP. Reejecucion idempotente y concurrente comprobada.
- Inventariar todas las escrituras de identidad del pedido. Priorizar mantener
  indice y datos originales en la misma transaccion en las rutas existentes,
  incluida privacidad. El trigger queda como proteccion contra copias obsoletas.
- Completar historicos con el CLI por lotes acotados, sin traer todo a Node.
  Definir la reparacion de faltantes/invalidados y su diagnostico sin PII.
- No introducir cron, timers por instancia, Redis, colas ni nuevos servicios
  por defecto. Primero probar si la sincronizacion de las escrituras y el
  mantenimiento explicito resuelven el ciclo completo. Cualquier proceso de
  fondo adicional exige necesidad demostrada, limites y prueba de cierre.
- Precisar orden de migracion/preparacion/backfill/verificacion/activacion.
  Flag permanece false hasta terminar las comprobaciones del destino.

**Archivos**: helper/CLI/readiness CRM, migracion nueva si necesaria, rutas de
escritura Orders/Privacy estrictamente afectadas, tests y manual de operacion.
No cambiar duracion de sesiones, reglas de confianza, precios o contratos publicos.

**Verify**: nueva BD y BD con historicos; ejecucion repetida; indice ausente,
parcial, completo e invalidado; creacion de pedido y anonimizacion concurrentes;
fallo a mitad de lote y reanudacion; no PII resucitada, no duplicados, centimos
identicos. Caso incompatible no activa la ruta nueva. Medir tambien mantenimiento,
no solo SELECT. Los chequeos de readiness no prueban todo Unicode entre ICU distintos.

## Bloque 2: recorrido real y regresion

**Hacer**: PostgreSQL nativo temporal + Nest API real + Next + Playwright.
Datos sinteticos, identidades/admin de prueba y secretos efimeros. Autenticacion
y permisos reales para entrar al CRM; sin interceptar sus endpoints con fixtures.
No utilizar BD, cuentas, llaves ni servicios de produccion.

Comparar flag apagado/encendido, busqueda, orden, paginas, total, precio medio,
email/telefono/CP, personas distintas con mismo nombre, invitado/registrado,
datos ocultos, baja/anonimizacion, pedidos nuevos y empate por ID. Verificar
falta de permisos y sesion caducada. Desktop, movil y tablet con capturas propias.

El runner debera cerrar API/Next/PG y limpiar solo su directorio comprobado,
incluso si falla una prueba. Reutilizar binarios PostgreSQL existentes, no WSL.
No exponer rutas auxiliares de prueba ni endpoints de mantenimiento publicos.

**Verify**: evidencia navegador -> API -> BD real, no confundirla con los E2E
simulados anteriores. Repetir 151 comparaciones/36 desempates y volumen1000/10000;
respuesta paginada acotada, importes exactos, sin perdida de identidades. RSS
Windows no equivale a memoria Render; documentar limites de la medicion.

## Bloque 3: cierre y entrega

Instalacion limpia con lock ec752fa, npm ls y audit completo/runtime, lint,
tests API, builds API/web y E2E real/contratos. Revision final de autorizacion,
privacidad, SQL parametrizado, carreras, coste y migraciones.
Mantener al menos las pruebas actuales; no eliminar assertions para cerrar.

Preparar instrucciones de Render sin ejecutar acciones alli, copia/recuperacion
de BD antes de migrar y rollback de aplicacion con flag apagado. Una migracion
aplicada no se edita: cualquier correccion posterior es una migracion nueva.
No borrar tabla auxiliar ni datos originales como rollback automatico.

**Verify**: diff solo CRM, ninguna regresion de seguridad del main, tests verdes,
limitaciones explicitas y aprobacion del usuario antes de commit/push.
Una respuesta vacia ante error, datos personales obsoletos, totales distintos,
lectura completa en Node con ruta optimizada o servicio de pruebas sin cerrar
impiden dar la tarea por terminada.

## Preparacion verificada hoy

- Rama nueva desde ec752fa, main remoto coincidente; original preservado.
- npm ci --include=dev: exit0, instalacion propia, sin junctions a dependencias.
- Manifiestos/lock sin diff frente a main; npm audit completo y --omit=dev:0.
- Prisma Client generado con URL sintetica loopback; build API y lint API: exit0.
- Suite API con las librerias nuevas: 38 suites/367 tests, exit0.
- Runner nativo --crm: exit0; 16 migraciones en BD temporal, 151 comparaciones,
  36 desempates, CLI, privacidad/invalidacion, cobertura y fallback aprobados.
- Resultado SQL emitido 2026-12-12 17:06:13.931 +01:00:
  [JSON generado](../tmp/crm-pagination-results/1797091573932.json).
- Base temporal apagada y directorio de clusters vacio. Sin servicio Windows.
- git diff --check: exit0 (avisos LF/CRLF, no errores).

```text
Test Suites: 38 passed, 38 total
Tests:       367 passed, 367 total
Snapshots:   0 total
Time:        30.951 s
Ran all test suites.
CRM ties: PASS (36 repeated checks, reverse insertion, separate identities, original orders unchanged)
Temporary PostgreSQL stopped; no Windows service registered.
```

Z_DATA_ERROR pertenece al test deliberado de compresion invalida, aprobado.
Los datos actuales no son un E2E real navegador/API/BD ni la preparacion de Render.
Los tres bloques siguen pendientes de cierre; esta preparacion no los da por hechos.

## Herramientas y entorno

TypeScript/Nest/Prisma y librerias del lock publicado, PostgreSQL16.16 nativo,
Jest30 y Playwright existentes. No cambiar versiones por ser mas nuevas durante
el cierre salvo aviso o incompatibilidad demostrados. No nuevas dependencias.

Unico ajuste de codigo durante esta preparacion: verify-postgres-native.mjs
acepta MORDIDA_TEST_PG_BIN absoluto para reutilizar ejecutables existentes.
Solo afecta al runner de pruebas: no cambia ubicacion de datos temporales,
credenciales, destino de la BD ni ruta de limpieza. Sin valor usa el directorio
local anterior. No es una variable requerida por la aplicacion ni por Render.

En este ordenador, desde el nuevo worktree:

```powershell
$env:MORDIDA_TEST_PG_BIN='C:/Users/Usuario/Desktop/Pagina web local/tmp/postgres-native/16.16-2/bin'
node scripts/verify-postgres-native.mjs --crm
```

Directorio activo de siguientes cambios: .worktrees/crm-t7-cierre.
No continuar en el worktree de seguridad ni sobrescribir el original antiguo.
Siguiente accion concreta: bloque1, cerrar preparacion de collations y ciclo
de sincronizacion/reparacion con pruebas transaccionales.
