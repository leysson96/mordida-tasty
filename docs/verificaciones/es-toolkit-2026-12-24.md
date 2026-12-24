# Actualización de es-toolkit

Redacción: 2026-12-24 10:04:59 +01:00 (Europe/Madrid). Verificación local:
2026-12-24 10:00:52–10:04:59 +01:00. Base: `5911197`, rama `fix/crm-t7-integracion`.
Estado: parche local en `package-lock.json`; sin commit, push ni despliegue.

`npm audit` señaló una alerta alta, GHSA-mc5p-3gj7-h877 / CVE-2026-144776,
en `es-toolkit >=1.26.0 <1.53.1`. El aviso público de GitHub identifica el
procesamiento de opciones de plantillas como origen del riesgo. El proyecto
instalaba `1.52.0` a través de `@mordida/web → recharts@3.10.1`, usado en
reportes. No se verificó explotación ni se confirmó que el código vulnerable
reciba datos externos en esta aplicación.

Se actualizó solo la entrada de `es-toolkit` a `1.54.0`, estable de npm,
compatible con el rango `^1.39.3` de Recharts. `npm ci`, `npm ls --all`,
lint y build web correctos; `npm audit`: 0 vulnerabilidades notificadas.
E2E de reportes: 2 pruebas correctas (escritorio y móvil, fin 10:04:33 +01:00).
No se ejecutó la suite completa de toolchain. Sin cambios de API ni migraciones.

Actualización documental: 2026-12-24 10:09:28 +01:00 (Europe/Madrid).
La API privada devolvió 401. Las capturas aportadas por el usuario muestran la
alerta Dependabot #54 abierta en `package-lock.json`, con el mismo GHSA y CVE,
gravedad alta (8,1/10) y primera versión corregida `1.53.1`. Confirman la
coincidencia; no acreditan un ataque, despliegue ni cierre de la alerta.
No se repitieron las pruebas locales en esta actualización documental.
Aviso público: https://github.com/advisories/GHSA-mc5p-3gj7-h877

## Cierre operativo

Verificación y edición de cierre: 2026-12-24 10:14:53 +01:00 (Europe/Madrid).
La API autenticada de GitHub confirmó `state: fixed` para Dependabot #54,
con `fixed_at: 2026-12-24T09:11:09Z` y `dismissed_at: null`. El parche
`46d0198` se verificó en `origin/main`; `npm audit` volvió a informar de cero
vulnerabilidades. El usuario confirmó el despliegue en Render; no se verificó
el identificador del despliegue desde el panel de Render.
