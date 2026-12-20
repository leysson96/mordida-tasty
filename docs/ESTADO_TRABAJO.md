# Estado de trabajo

Ultima edicion documental: 2026-12-20 11:35:04 +01:00 (Europe/Madrid).
Motivo: ajuste visual de Portada-T5 solicitado tras revisar la portada.
Norma obligatoria: [documentacion y trazabilidad](./NORMA_DOCUMENTACION.md).

Actualizado: 2026-12-13. Este indice prevalece para el estado y el orden de
trabajo; los informes fechados conservan la evidencia historica, no son una
autorizacion para publicar ni una garantia de estado actual de Render.

## Estado operativo y auditoria actual

**Portada publica:** [plan de nueve tareas y evidencia de T1](../specs/estabilizacion-portada-publica.md).
Portada-T1 publicada el 2026-12-19 15:07:29 +01:00 (Europe/Madrid):
push y `git ls-remote --heads origin main` confirmaron `e9c6115`.
Verificacion publica 15:07:40 +01:00: `/` y su CSS devolvieron HTTP 200,
sin detectar la regla nueva en esa respuesta. A las 15:07:56 +01:00,
GitHub no mostraba estados ni despliegues para el SHA. Posteriormente el usuario
confirmo el despliegue en Render (hora de despliegue no registrada).
Portada-T2: commit `a8a79e3` a las 16:25:57 +01:00 del 2026-12-19;
push y `git ls-remote --heads origin main` confirmados a las 16:26:01 +01:00.
El usuario confirma despliegue y reinicio de API y web en Render; hora del
despliegue no registrada. A las 17:43 +01:00 el agente comprobo HTTP 200
en portada y `/health`, sin pedidos de prueba ni acreditacion del SHA por HTTP.
Portada-T3 aprobada por el usuario y publicada el 2026-12-19 a las 18:34:51
+01:00: push y `git ls-remote --heads origin main` confirmaron `ba4db03`.
Sin confirmacion de Render para T3. Portada-T4 verificada sobre esa base y
commiteada como `c0e1ac0` a las 22:03:48 +01:00. Push y `git ls-remote`
confirmaron el SHA en `origin/main` a las 22:03:52 +01:00 del 2026-12-19.
El usuario comunica reinicio de Render (hora exacta no registrada). El agente
verifico el 2026-12-19 a las 22:32:12 +01:00 que `/`, `/health` y
`/settings/public` respondieron HTTP 200. El HTML inicial contenia nueve
tarjetas y el titulo comercial activo; el nombre y la descripcion del JSON-LD
Restaurant coincidieron con los ajustes publicos. Comportamiento de T4
observado en produccion; el SHA desplegado no se verifico en Render.
Portada-T5 verificada sobre `c0e1ac0`, commit `a0578e5` del 2026-12-19
22:43:48 +01:00. Push y `git ls-remote --heads origin main` confirmados a las
22:43:52 +01:00. Render pendiente de confirmacion, solo web. Pruebas en la spec.
T7 se coordina con EST-12. Este registro no modifica las prioridades operativas.
Correccion local sobre `a0578e5`: retirar el boton de pausa/reanudacion que
aparecia bajo «Promos activas». La seleccion manual con flechas o indicadores
detiene la rotacion. Sustituye la decision visual anterior de T5. Verificacion
2026-12-20 11:33:51–11:35:04 +01:00: lint, build web y 14 E2E de carta y
promociones correctos. Sin commit ni publicacion del ajuste.

PRIORIDAD 2026-12-13 19:21:45 +01:00 (Europe/Madrid):
EST-06 desplegada en `f75eb57` (confirmado por usuario; agente comprobo rutas publicas HTTP 200).
EST-07A completado en `98aba15` (main y rama de estabilizacion).
- Migracion `20261213171643_stripe_receipt_delivery` aplicada en Render (confirmada en logs por el usuario).
- Endpoint `POST /admin/recover-receipts` ejecutado una vez en produccion el 2026-12-13 19:00–19:05 +01:00 (Europe/Madrid) desde consola de navegador con sesion de administrador autenticada (2FA).
- Resultado: `recovered: 0, failed: 17` (sin recibos pendientes por recuperar).
- Endpoint temporal revertido y eliminado en commit `98aba15`.
CRM T7 completado e integrado a main 2026-12-13 20:07:23 +01:00 (Europe/Madrid).
- Rama `wip/crm-t7-cierre` fusionada sobre `main` (db8bd07) en rama `fix/crm-t7-integracion`.
- Fallo EST-02-CRM corregido: race condition en test E2E de invitados.
- 6 pruebas E2E de CRM pasadas (5 desktop + 1 mobile).
- 397 pruebas API pasadas, build y lint OK.
- Pendiente: usuario decide despliegue de la rama integrada en Render.
Evidencia `.worktrees/estabilizacion-ec752fa/docs/verificaciones/EST-07.md`.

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
