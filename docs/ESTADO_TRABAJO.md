# Estado de trabajo

Ultima edicion documental: 2026-12-11 22:11:36 +01:00 (Europe/Madrid).
Motivo: usuario autoriza publicar exclusivamente el parche de seguridad de diciembre.
Verificacion T4: 2026-12-11 16:50:02-22:08:26 +01:00, con esperas/reanudaciones.
Control previo T5 iniciado 22:11:36 +01:00: main remoto 24c48f2, lock igual a T4.
Norma obligatoria: [documentacion y trazabilidad](./NORMA_DOCUMENTACION.md).

Actualizado: 2026-12-11. Este indice prevalece para el estado y el orden de
trabajo; los informes fechados conservan la evidencia historica, no son una
autorizacion para publicar ni una garantia de estado actual de Render.

## Estado operativo y auditoria actual

PRIORIDAD VIGENTE: SEG-DIC-T1/T2/T3/T4 completadas localmente; T5 autorizada
por el usuario y preparada para commit/push a main. No afirmar despliegue por
ese push: Render lo gestiona el usuario. [Plan](../specs/seguridad-diciembre-2026.md)
y [verificacion final](./SEG_DIC_T4_2026-12-11.md).
Audit completo/runtime0, grafo valido, 303 tests API y 81 E2E aprobados con
un skip intencional; lint/builds aprobados. Pruebas API/pagos simulados en E2E.
El parche NO incluye optimizacion CRM T7, codigo de negocio, schema ni .env.
CRM/audio pausados, preservados en el workspace original separado. Tras cerrar
la publicacion, retomar su checkpoint local y revalidar sobre la nueva base.
Las notas de noviembre siguientes son historicas, no incidencias actuales.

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
