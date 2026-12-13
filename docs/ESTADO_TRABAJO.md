# Estado de trabajo

Ultima edicion documental: 2026-12-13 19:56:05 +01:00 (Europe/Madrid).
Motivo: CRM T7 completado y publicado en wip/crm-t7-cierre.
Auditoria npm/preparacion: 2026-12-05 12:23:44-12:26:04 +01:00.
GitHub/estado reconfirmados: 2026-12-05 12:39:04-12:42:33 +01:00.
Seguridad publicada en main ec752fa; cierre remoto verificado 2026-12-12.
Verificacion remota T5: 2026-12-12 11:39:49-11:41:23 +01:00.
Verificacion T4: 2026-12-11 16:50:02-22:08:26 +01:00, con esperas/reanudaciones.
Norma obligatoria: [documentacion y trazabilidad](./NORMA_DOCUMENTACION.md).

Actualizado: 2026-12-13. Este indice prevalece para el estado y el orden de
trabajo; los informes fechados conservan la evidencia historica, no son una
autorizacion para publicar ni una garantia de estado actual de Render.

## Estado operativo y auditoria actual

PRIORIDAD 2026-12-13 19:56:05 +01:00 (Europe/Madrid):
EST-07A: esquema y migracion probados 2026-12-13 18:16:43–18:18:23
+01:00 (Europe/Madrid); código implementado y probado 2026-12-13 18:33:07–18:35:00 +01:00 (Europe/Madrid).
Evidencia `.worktrees/estabilizacion-ec752fa/docs/verificaciones/EST-07.md`.
CRM T7 completado 2026-12-13 19:55:37 +01:00 (Europe/Madrid). Rama `wip/crm-t7-cierre` publicada en origin.
- Fallo EST-02-CRM corregido: race condition en test E2E de invitados (espera a que el tab "Invitados" tenga aria-selected="true" antes de verificar "1-1 de 1").
- 6 pruebas E2E de CRM pasadas (5 desktop + 1 mobile).
- 375 pruebas API pasadas, build y lint OK.
Siguiente: observar producción al reabrir. Continuar con tareas pendientes del plan de estabilización (EST-08 en adelante).

HISTORICO 2026-12-13 18:14:32 +01:00 (Europe/Madrid):
Usuario confirma restaurante cerrado sin trafico ni pedidos nuevos en el
intervalo EST-06. Observar al reabrir. EST-07: reproduccion local en f75eb57
2026-12-13 18:13:55–18:14:32 +01:00 (Europe/Madrid). Ver informe local
`.worktrees/estabilizacion-ec752fa/docs/verificaciones/EST-07.md`. T7 pausado.

HISTORICO 2026-12-13 18:12:04 +01:00 (Europe/Madrid):
EST-06 desplegada en API segun usuario. Agente: 2026-12-13 18:11:50–18:12:04
+01:00 (Europe/Madrid), main f75eb57 y cinco rutas publicas HTTP 200.
Pendiente revisar eventos diferidos de produccion y observar operaciones.
Evidencia local `.worktrees/estabilizacion-ec752fa/docs/verificaciones/EST-06.md`.
Siguiente EST-07. CRM T7 pausado.

HISTORICO 2026-12-13 18:08:00 +01:00 (Europe/Madrid):
EST-06: Stripe Sandbox verificado 17:55:42–18:06:43 y GitHub 18:07:38–18:08:00
del 2026-12-13 +01:00 (Europe/Madrid). `git ls-remote` confirma main y rama
de estabilizacion en f75eb57fba8aee9592acd033c2cf639947f040aa.
Pendiente usuario: Render API y revision de eventos diferidos desde la
activacion hasta el despliegue. Siguiente EST-07. CRM T7 pausado.
Evidencia `.worktrees/estabilizacion-ec752fa/docs/verificaciones/EST-06.md`.

HISTORICO 2026-12-13 17:30:06 +01:00 (Europe/Madrid):
EST-06 sobre 1808566 en fix/estabilizacion-ec752fa, solo local.
Verificacion 2026-12-13 17:21:57–17:30:06 +01:00 (Europe/Madrid): 321
pruebas API y 19 escenarios PostgreSQL aprobados. Falta validar en Stripe
de prueba y confirmar la suscripcion a eventos diferidos antes de publicar.
Evidencia `.worktrees/estabilizacion-ec752fa/docs/verificaciones/EST-06.md`.
Render sigue en 1808566 segun ultima confirmacion del usuario; T7 pausado.

HISTORICO 2026-12-13 17:19:08 +01:00 (Europe/Madrid):
EST-18: usuario confirma API y web de Render en 1808566 (hora de despliegue
no registrada). GitHub main verificado por el agente en el mismo SHA.
Comprobaciones publicas 2026-12-13 17:18:43–17:19:08 +01:00 (Europe/Madrid):
HTTP 200 en inicio, carrito, checkout, health y settings/public. Pendiente
observacion de errores, pedidos, pagos y canjes. Sin operaciones comerciales
de prueba. Registro local `.worktrees/estabilizacion-ec752fa/docs/verificaciones/EST-18.md`.
Siguiente parche: EST-06, confirmar medios de pago. CRM T7 pausado.

HISTORICO 2026-12-13 17:11:39 +01:00 (Europe/Madrid):
EST-18: 2026-12-13 17:11:21–17:11:39 +01:00 (Europe/Madrid), comprobacion
de ascendencia y publicacion autorizada. A las 17:11:30, git push origin
18085663d2075d4cc10d139dba63bf24a2d8af1b:refs/heads/main (salida 0,
ec752fa..1808566). Git ls-remote confirma main en ese SHA. Sin nuevas
pruebas en esta ventana. Confirmar Live y SHA en Render antes de dar por
desplegada la API; ultima version confirmada por el usuario: ec752fa.

HISTORICO 2026-12-13 17:08:53 +01:00 (Europe/Madrid):
[Plan maestro de estabilizacion](../specs/plan-maestro-estabilizacion.md).
Base ec752fad0ae5ba4c20190bcbffd74da19b4032f4, rama fix/estabilizacion-ec752fa.
Verificacion local 2026-12-13 16:38:30–16:47:38 +01:00 (Europe/Madrid).
Registros en `.worktrees/estabilizacion-ec752fa/docs/verificaciones/`:
EST-00 y EST-01 verificados; EST-02: 303 tests API, lint, build y toolchain
correctos. E2E 80 correctos, 1 omitido y 1 fallo intermitente de Invitados
(3/3 al repetir aislado, sigue abierto). EST-03: 15 casos clasificados,
F01/F02/F03/F05 reproducidos con eventos sinteticos y PostgreSQL temporal.
EST-04 verificada 2026-12-13 16:52:21–16:55:21 +01:00 (Europe/Madrid):
307 pruebas API y 7 escenarios PostgreSQL correctos, build y lint API aprobados.
Evidencia en `.worktrees/estabilizacion-ec752fa/docs/verificaciones/EST-04.md`.
EST-05 verificada 2026-12-13 16:57:48–17:03:05 +01:00 (Europe/Madrid):
312 pruebas API, 5 escenarios de fidelidad y 7 de pagos con PostgreSQL,
build y lint API aprobados. Evidencia y separacion de parches:
`.worktrees/estabilizacion-ec752fa/docs/verificaciones/EST-05.md`.
EST-17 2026-12-13 17:05:08–17:08:43 +01:00 (Europe/Madrid): lint, build,
test:toolchain y test:e2e (81 pasan, 1 omitida prevista) con salida 0.
Fallo intermitente EST-02-CRM no reproducido; causa pendiente. Reversion de
ambos parches en indice temporal devuelve el arbol de ec752fa, sin probar
reversion en Render. Commits locales segun git log, 2026-12-13 +01:00:
17:08:07 EST-04 7c6681c7ad11bd6d25196cd99966b8cb05e2fe65;
17:08:36 EST-05 18085663d2075d4cc10d139dba63bf24a2d8af1b.
Push y verificacion 17:08:43–17:08:53 +01:00: git ls-remote confirma
fix/estabilizacion-ec752fa en 1808566 y main en ec752fa. Solo codigo y
pruebas; documentacion local. Pendiente integracion y despliegue.
EST-06 pendiente de confirmar medios de pago.
Despliegue de ec752fa confirmado por el usuario, hora no registrada;
sin verificacion independiente de Render. Revision documental de scripts
2026-12-13 16:32:11–16:32:19 +01:00 (Europe/Madrid), sin repetir pruebas.
CRM Estabilidad-T7 pausado con sus cambios locales en wip/crm-t7-cierre.
La [auditoria inicial](./AUDITORIA_FUNCIONAL_2026-12-13.md) incluye T7;
usar EST-03 para distinguir la base de los cambios en curso.

HISTORICO 2026-12-12 17:07:49 +01:00: preparacion del cierre CRM T7
retomada y verificada en .worktrees/crm-t7-cierre, rama wip/crm-t7-cierre,
base ec752fa. Esta carpeta original queda como resguardo, NO para seguir
desarrollando con dependencias antiguas. Se preservaron sus 27 archivos T7.
Nuevo worktree: audit0, 367 tests, lint/build API, 151 comparaciones y 36
desempates PostgreSQL aprobados. Entorno temporal limpio, sin WSL/Docker.
[Plan de cierre, tres bloques](./CIERRE_CRM_T7_2026-12-12.md).
Faltan operacion, E2E real y revision final; no commit/push ni activacion.
Audio/favicon/CSP separados, no se intercalan en este cierre.

AUDITORIA VIGENTE 2026-12-12 11:46:20-11:56:31 +01:00: inventario de lenguajes
y librerias, main ec752fa confirmado, Dependabot0 y npm completo/runtime0.
303 tests API repetidos pasan. Workspace CRM antiguo aun conserva dependencias
anteriores (audit36 nodos); no confundirlo con main. Identificados controles
a endurecer en descarga de favicon (bytes/timeout) y CSP inline; no se prueba
intrusion ni caida actual. [Informe completo](./AUDITORIA_SEGURIDAD_STACK_2026-12-12.md).
Solo auditoria/documentacion; sin cambios de codigo ni nuevas publicaciones.

AVANCE VIGENTE 2026-12-12 11:41:23 +01:00: SEG-DIC-T1..T5 TERMINADAS.
Commit ec752fad0ae5ba4c20190bcbffd74da19b4032f4 publicado en main. API GitHub
confirma SHA, cero alertas abiertas y #48/#49 fixed (sin descartes manuales).
[Recibo de publicacion T5](./SEG_DIC_T5_2026-12-12.md). Render pendiente de
ejecucion/confirmacion del usuario; push no equivale a despliegue verificado.
CRM/audio preservados y pausados. Para retomar, actualizar primero la base del
workspace CRM (aun24c48f2) sin perder su diff y revalidar sobre ec752fa.
Las notas de entrega pendiente de dias anteriores son historicas.

AVANCE VIGENTE 2026-12-11 22:08:26 +01:00: SEG-DIC-T4 COMPLETADA LOCAL.
Instalacion limpia con lifecycle normal; npm ls/auditorias completas/runtime0;
303 tests API, lint/builds y 81 E2E aprobados (1 skip intencional de tablet).
Test de promo corregido solo en su reloj de fixture, sin cambiar la aplicacion.
[Evidencia T4](./SEG_DIC_T4_2026-12-11.md). SOLO queda T5 autorizado.
Sin commit/push/despliegue. CRM/audio siguen pausados, originales intactos.

AVANCE VIGENTE 2026-12-11 16:45:20 +01:00: SEG-DIC-T3 completada LOCALMENTE
en .worktrees/security-20261205. Glob15.0.3, minimatch11.0.12, Jest30.5.2,
ts-jest29.4.15 y parser/plugin8.75.0. npm ls, audit completo/runtime0,
303 tests con cobertura, lint/builds y toolchain aprobados con npm10/Node22.
Resolver npm11 se uso temporalmente; no cambio global ni requisito de Render.
[Evidencia T3](./SEG_DIC_T3_2026-12-11.md). Siguiente T4; luego T5 autorizado.
No commit/push/despliegue; CRM/audio permanecen pausados e intactos.

AVANCE VIGENTE 2026-12-06 10:42:47 +01:00: SEG-DIC-T2 completada LOCAL.
En .worktrees/security-20261205, minimatch11.0.10, cross-spawn7.1.2 y
terser5.51.4 verificados; 303 tests API, lint API/web, builds y toolchain pasan.
Audit: cero high/critical; quedan 20 nodos moderados de glob (dos avisos), T3.
Runtime audit0. No commit/push/despliegue. CRM original intacto y pausado.
[Evidencia T2](./SEG_DIC_T2_2026-12-06.md). Siguiente SEG-DIC-T3 en ese worktree.

AVANCE VIGENTE 2026-12-05 20:17:03 +01:00: SEG-DIC-T1 completada.
Rama fix/security-20261205 en .worktrees/security-20261205, base main 24c48f2
reconfirmada. Sin CRM/env/node_modules en el nuevo worktree. Original intacto.
[Evidencia T1](./SEG_DIC_T1_2026-12-05.md). Siguiente SEG-DIC-T2 SOLO alli.
Sin instalaciones, commit/push ni despliegue. CRM/audio siguen pausados.

HOJA DE RUTA UNICA: [SEG-DIC-T1 a T5](../specs/seguridad-diciembre-2026.md),
actualizada con fechas de avisos, versiones, archivos, flujo, comandos y cierre.
GitHub reconfirmado hoy HTTP200: #48 alta, #49 moderada, main 24c48f2.
Preparacion terminada; siguiente accion SEG-DIC-T1, crear aislamiento desde ese
main sin CRM ni .env. Ninguna instalacion/commit/push/despliegue en esta fase.

ACTUALIZACION 2026-12-05: preparacion auditada 12:23:44-12:26:04 +01:00.
Usuario pide ultimas versiones generales. [Plan SEG-DIC-T1 a T5](../specs/seguridad-diciembre-2026.md).
Cross-spawn8 rompe APIs utilizadas por ESLint/execa; excepcion propuesta7.1.2.
Glob15 requiere pruebas y nuevo aviso incluye glob7 de Jest; no omitirlo.
Audit actual: 36 nodos afectados por 10 avisos raiz en cuatro paquetes; runtime0.
Sustituye conteos/rangos del 4, que quedan como evidencia historica. No nuevas
instalaciones, commit, push ni cambios de produccion. CRM/audio siguen pausados.

PRIORIDAD VIGENTE 2026-12-04: CRM T7 y audio T9 PAUSADOS por el usuario.
Auditar alertas actuales de GitHub sin mezclar el CRM local con seguridad.
[Checkpoint exacto de reanudacion](./CRM_PAUSA_2026-12-04.md).
GitHub confirma #48 minimatch alta y #49 glob moderada. npm detecta ademas
cross-spawn (critica/alta) y terser (moderada): cuatro paquetes raiz, siete
avisos, 22 nodos por propagacion. Auditoria --omit=dev: 0. No prueba ausencia
de otros riesgos ni estado del contenedor Render. Prioridad: seguridad aislada
desde main 24c48f2, sin incorporar CRM ni .env.
[Auditoria y plan de correccion](./AUDITORIA_SEGURIDAD_2026-12-04.md).
Los avances T7 fechados mas abajo son evidencia previa, no orden de continuar.

El usuario confirma el 18 que Render esta activo y funcional y que no ha
vuelto a caer desde el ultimo incidente. No existe una caida actual demostrada.
No confundir correcciones locales de dependencias con una incidencia de
produccion. Revision de Git, codigo pendiente y trazabilidad:
[auditoria de estado](./AUDITORIA_ESTADO_2026-11-18.md).

## Entrega de seguridad publicada

Commit 0d34e9f confirmado en main de GitHub. El usuario comunica despliegue
activo en Render; no se presenta como verificacion independiente del servidor.

- S1: minimatch moderno 11.0.4; API antigua preservada.
- S2: deepmerge sustituido por @stackline/deepmerge 1.1.2, con pruebas de
  contrato y contaminacion de prototipos. Es otro mantenedor, no un release
  oficial del paquete original; decision documentada en el informe S2.
- S3: glob 14.0.5 para el CLI; Jest conserva glob 7.2.3. Misma version de Nest.
- S4: Next/env/plugin 16.4.6; plugin declarado en la raiz donde ESLint lo usa.
- Comando reproducible: `npm run test:toolchain`.
- Primera auditoria del 18: runtime 0 y completa 50 nodos high por picomatch.
  Ultima consulta: ambas 0, tras retirada oficial del aviso; ver estado S5 abajo.
- No hay migraciones de BD, variables nuevas ni cambios en pedidos, precios,
  sesiones, UI o configuracion de impresoras.

Evidencia de instalacion limpia, lint, 303 tests API, 40 E2E y builds:
[informe del 17](./SEGURIDAD_HERRAMIENTAS_2026-11-17.md),
[S1](./VERIFICACION_S1_MINIMATCH.md), [S2](./VERIFICACION_S2_DEEPMERGE.md),
[S3](./VERIFICACION_S3_GLOB.md).
Las pruebas E2E usan API/pagos simulados; no prueban ventas reales ni memoria
del contenedor Render. Los scripts propios se ejecutan sobre archivos temporales.

## Orden activo aprobado el 2026-11-18

Cierre local 2026-11-19: ajuste npm y documentacion preparados para commit
local por instruccion del usuario, sin push. [Evidencia de cierre](./CIERRE_NPM_2026-11-19.md).
Tras crear ese commit, siguiente tarea: CRM T7; despues audio T9. Las notas
del 18 siguientes conservan la procedencia del ajuste, no ordenan reabrirlo.

Resultado posterior del 18: npm audit completo y runtime terminan con 0
avisos (exit 0), sin cambiar picomatch. El aviso oficial esta retirado;
se despeja la discrepancia local, pero no se afirma cierre remoto de Dependabot.
Se detecto y corrigio localmente un arbol incoherente de glob; esta correccion
aun no esta publicada. Ver [S3](./VERIFICACION_S3_GLOB.md) y
[S5](./VERIFICACION_S5_PICOMATCH.md). La discrepancia anterior permanece como
evidencia historica en el informe, no como estado vigente del indice.

Esta instruccion sustituye la propuesta anterior de retomar Herramientas-T11:

1. Seguridad-S5: resolver picomatch y probar la solucion.
2. Estabilidad-T7: optimizar paginacion del CRM existente, sin nuevas funciones.
3. Estabilidad-T9: liberar recursos del audio de cocina, sin cambiar avisos.

Se conservan los identificadores existentes para no crear otra numeracion T.
Herramientas-T11/T12/T13/T14 quedan pausadas. Reportes T6, favicon T8 y consumo
Render T5 no se intercalan como tareas nuevas de esta entrega.

```text
Secuencia: S5 diagnostico -> correccion compatible -> pruebas -> cierre local
           -> T7 CRM -> pruebas de identidad/SQL -> T9 audio -> pruebas de recursos

Decision: solucion segura de S5 disponible?
          si -> verificar -> pasa? si: continuar / no: corregir
          no -> documentar bloqueo y alternativas -> consultar al usuario
                (no saltar automaticamente a CRM ni llamar resuelta una mitigacion)
```

Herramientas y criterios detallados: [Seguridad-S5](../specs/seguridad-herramientas-desarrollo.md)
y [Estabilidad-T7/T9](../specs/estabilidad-produccion-fase2.md).
Trabajo local; cada resultado se informa antes de la siguiente pieza.
La autorizacion de subida de 0d34e9f no autoriza nuevos commits/push.

## Herramientas: estado conservado, trabajo pausado

Referencia: [evaluacion T10-T14](../specs/evaluacion-herramientas-proyecto.md).

| Identificador | Estado |
| --- | --- |
| Herramientas-T10 | Limpieza eslint-config-next publicada en e4a6a10 |
| Herramientas-T11 | Parcial: comparacion de compilacion; faltan arranque con BD aislada y ciclo completo de desarrollo |
| Herramientas-T12 | Propuesta parcial; conservar herramientas actuales hasta demostrar una sustitucion segura |
| Herramientas-T13 | Comparacion ESLint/Oxlint pendiente |
| Herramientas-T14 | Comparacion Jest/Vitest pendiente |
| Seguridad-S1-S4 | Publicadas en 0d34e9f; despliegue comunicado por el usuario |
| Seguridad-S5 | Aviso retirado; audit completo/runtime 0. Sin parche picomatch. Estado privado de Dependabot no comprobado |

No llamar a una tarea simplemente T11/T14 sin indicar su hoja: el antiguo plan
CRM reutiliza esa numeracion. Los scripts de experimentacion del compilador y
sus artefactos no se incluyen en esta entrega ni sustituyen build/dev/start.

## Otras tareas en espera

[Estabilidad fase 2](../specs/estabilidad-produccion-fase2.md): T5 metricas
Render, T6 reportes y T8 favicon quedan en espera. T7 CRM y T9 audio se retoman
despues de S5 por instruccion expresa del usuario. T1-T3 de estabilidad
fueron publicados en db21b48; el ahorro real requiere evidencias de Render.

## Publicacion y siguiente paso

AVANCE VIGENTE 2026-12-03 21:40:44 +01:00: desempate por ID aprobado por usuario
y probado en 36 comprobaciones, sin modificar pedidos/direcciones ni mezclar
clientes. PostgreSQL real: 151 comparaciones + desempates PASS; runner exit 0,
cluster temporal eliminado. UI existente Playwright: 9 passed, 1 skipped
(tablet se ejecuta en proyecto desktop), con API simulada. Capturas revisadas.
No equivale a E2E navegador-API-BD real ni a validacion Render.
Pendiente: preparar operacion/activacion real de collations y reparacion,
integracion E2E real y revision final antes de publicar. Flag sigue apagado;
sin commit/push/despliegue. [Detalle](./VERIFICACION_T7_CRM.md).

HISTORICO 2026-12-03 19:59:07 +01:00: servicio comprueba prerrequisitos
SQL/ICU antes de usar el lector; si falta configuracion o no coincide, usa
consulta anterior. CLI --check-sql read-only disponible. 367 tests API,
lint/build, 151 comparaciones y prueba nativa de configuracion incompatible
pasan. Render NO auditado ni configurado en esta ejecucion. Faltan desempate,
preparacion efectiva del servidor, politica de reparacion y pruebas UI.
[Evidencia](./VERIFICACION_T7_CRM.md). Sin commit/push/despliegue; T7 en curso.

HISTORICO 2026-12-03 19:49:55 +01:00: lector conectado al servicio con
CRM_GUEST_SQL_ENABLED=false por defecto. Activacion local probada, fallback
a consulta anterior ante indice incompleto; registrados sin cambios.
357 tests API, lint/build y comparaciones SQL del servicio pasan. No activar
en Render hasta verificar collations, desempate y pruebas de interfaz.
[Evidencia actual](./VERIFICACION_T7_CRM.md). Sin commit/push/despliegue.
T7 aun en curso; audio T9 sigue despues.

HISTORICO 2026-12-03 16:10:29 +01:00: mantenimiento del indice preparado
con lectura por defecto, destino explicito, lotes limitados, reanudacion y
comprobacion final. CLI real probado en BD temporal: PASS. 347 tests API,
151 comparaciones SQL, lint/build aprobados. Sin publicar ni ejecutar en Render.
[Operacion y pruebas](./T7_OPERACION_INDICE_CRM.md).
Pendientes: desempate, collations, conexion del lector a API con fallback y
politica de reparacion; despues interfaz. T7 no terminada; T9 despues.

HISTORICO 2026-12-03 10:20:10 +01:00: lector TypeScript sobre indice
persistente probado, con cobertura y pagina en una sola sentencia. Si falta un
invitado por indexar retorna null, nunca una pagina parcial. 151 comparaciones
SQL, 338 tests API, lint/build aprobados. Aun NO conectado al servicio HTTP.
Pendientes: aprobacion del desempate por ID, collations y operacion de
backfill/reparacion; despues conectar servicio y probar interfaz. Sin publicar.
[Evidencia actual](./VERIFICACION_T7_CRM.md). Audio sigue pendiente de T7.

HISTORICO 2026-12-03 10:07:15 +01:00: indice persistente, alta atomica, lotes acotados e
invalidacion de datos personales implementados y probados solo en local.
327 tests API, lint/build y PostgreSQL real aprobados, incluida concurrencia.
Consulta del CRM aun intacta. Falta integrar lectura/cobertura, reparacion de
indices invalidados, desempates y collations antes de cerrar T7.
[Persistencia y pruebas](./T7_PERSISTENCIA_CRM.md). Sin commit/push/despliegue.
Audio sigue despues de T7. Base temporal detenida y eliminada por el runner.

HISTORICO 2026-12-02: prototipo SQL CRM probado con 146 comparaciones,
1000/10000 invitados sinteticos y 10 muestras por volumen. No hay cambio del
servicio productivo ni schema/migracion. Faltan almacenamiento/backfill y
sincronizacion con altas/privacidad, decision de empate y validacion de ICU.
[Evidencia T7](./VERIFICACION_T7_CRM.md). T7 no esta lista para despliegue;
sin commit/push. Audio permanece despues de T7. Base temporal apagada/eliminada.
Los avances del 27/28 siguientes conservan la historia, no el estado vigente.

HISTORICO 2026-11-28: entorno PostgreSQL 16 nativo temporal probado en
Windows, sin WSL/Docker ni servicio. Migraciones existentes aplicadas en base
vacia aislada; dos ciclos y apagado/limpieza verificados. La falta de BD ya no
bloquea CRM. [Detalle](./POSTGRES_NATIVE_PRUEBAS.md).
Seguir con paridad/optimizacion SQL de T7; aun no implementada. Audio despues.
Sin commit/push, sin cambios en Render; las notas de falta de BD del 27 son
historicas y no deben tratarse como un bloqueo vigente.

CRM T7 iniciado por instruccion del usuario: 15 casos nuevos de referencia;
31 tests de las tres suites CRM y lint API aprobados. Sin cambiar consulta
productiva ni schema. Falta PostgreSQL de pruebas confirmado para la validacion
SQL; se solicito ese dato sin secretos en chat. [Informe T7](./VERIFICACION_T7_CRM.md).
No hay commit/push ni implementacion de audio en este paso.

ESTADO VIGENTE 2026-11-27 20:41:29 +01:00 (Europe/Madrid):
- Correccion Effect publicada en main en 24c48f2 el 26, push confirmado.
- API autenticada de GitHub: alerta 46 state=fixed;
  fixed_at=2026-11-26T10:48:03Z (fecha informada por GitHub, no hora de esta consulta).
- No hay correccion adicional pendiente de esa alerta. No se auditaron otras
  alertas en esta consulta puntual ni se consulto el panel Render.
- Falta confirmacion del usuario sobre despliegue de 24c48f2 en web/API.
- Siguiente tarea: Estabilidad-T7 (paginacion CRM); despues T9 (audio).
  Validacion SQL requiere PostgreSQL aislado; no usar produccion ni WSL/Docker.
- Migraciones de herramientas y tareas restantes siguen pausadas.

### Registro historico de preparacion y publicacion

Las notas siguientes conservan estados previos y no son pendientes actuales.

Autorizacion del usuario registrada el 26 a las 10:39:10 +01:00: crear commit
y subir a main la correccion de Effect y sus pruebas/documentacion. La hora
de verificacion anterior no cambia por esta edicion. Confirmar SHA remoto
tras push; el despliegue Render sigue a cargo del usuario. Sin nuevas variables
ni migraciones para este parche. El estado previo siguiente es historico.

Estado vigente del 26: Effect 3.22.5 corrige localmente la alerta 46; lint,
303 tests API, builds y test:toolchain aprobados; audit completo/runtime 0.
40 E2E e instalacion limpia aprobadas el 20 (no se atribuyen al dia 26).
Pendiente commit/push autorizado y cierre remoto, no pendiente implementacion.
Ninguna nueva variable o migracion. [Evidencia](./REVISION_ALERTA_46_2026-11-20.md).
Esta correccion de seguridad precede a CRM/audio; no se cambian prioridades.
Las notas siguientes conservan la situacion previa del 20.

Actualizacion del 20: 1e08b7c ya esta publicado y confirmado en main remoto.
El usuario se encarga del despliegue; no se declara desplegado ese SHA aun.
Se reviso la nueva alerta 46 (effect 3.21.0, high, parche 3.22.1), pendiente de
corregir y probar. [Informe](./REVISION_ALERTA_46_2026-11-20.md).
El cero de npm del 19 es evidencia historica, no resultado de esta revision.
Las notas de cierre local siguientes describen la situacion previa al push.

La entrega 0d34e9f ya esta en main y el usuario confirma su despliegue. No hay
que repetir ese despliegue por esta auditoria. El ajuste posterior de rangos
de glob y el nuevo control npm son locales; la autorizacion anterior no se
extiende automaticamente a otra publicacion. Render lo gestiona el usuario.
La entrega local se cierra en el commit que incluye el informe del 19; queda
pendiente su subida autorizada. Continuar en local con CRM T7 -> audio T9.
No retomar migraciones de herramientas ni investigaciones de caidas sin una
nueva instruccion o evidencia.
