# Estabilización de la portada pública de Mordida Tasty

- **Documentado:** 2026-12-18 09:57:27 +01:00 (Europe/Madrid).
- **Última actualización:** 2026-12-19 22:43:33 +01:00 (Europe/Madrid).
- **Auditoría/verificación realizada:** auditoría de portada del 2026-12-17, hora exacta de inicio y fin no registrada. El 2026-12-18 se contrastaron la base Git y las versiones de npm (ver registro). No se repitió la auditoría ni se ejecutaron pruebas funcionales al redactar este plan.
- **Base revisada:** `fix/crm-t7-integracion`, `13b1f7ce99c437bd16eb22358d331ecc775442fe`, coincidente con `origin/main` en la consulta. El worktree `/.worktrees/estabilizacion-ec752fa` del repositorio contiene capturas e informes locales previos que se deben preservar.
- **Estado:** T1 y T2 desplegadas según el usuario. T3 publicada (`ba4db03`); T4 publicada (`c0e1ac0`) y su comportamiento observado en producción tras el reinicio comunicado. T5 verificada en local, sin commit ni publicación. T6–T9 pendientes.
- **Alcance:** portada `/`, navegación pública relacionada y recorrido carta → carrito → checkout. Preparación técnica y de pruebas; sin cambios de código ni de dependencias en esta fase.

## Contexto

- La auditoría encontró que el aviso de cookies cubría acciones en móvil, la pausa de pedidos convivía con «Pedir ahora», el catálogo dependía de que cargaran los ajustes y los metadatos describían contenido predeterminado. También encontró barreras de navegación, exceso de desplazamiento móvil y texto provisional en `/privacidad`.
- Next.js, React, TypeScript y CSS forman la web. `apps/web/components/cookie-banner.tsx` ya gestiona el aviso y sus preferencias; `e2e/google-tag.spec.ts` comprueba el consentimiento; `e2e/mordida-fixtures.ts` y `e2e/mordida-smoke.spec.ts` sirven de referencia para los recorridos públicos.
- Durante la pausa se puede consultar la carta, añadir productos y consultar el carrito. Se bloquean la confirmación y el pago. La reapertura no envía pedidos automáticamente.
- Las nueve tareas siguen la secuencia acordada. T7 corresponde a **EST-12** del plan maestro; se ejecuta y se registra una sola vez. Este plan no cambia las prioridades del resto de estabilización.

## Objetivo

Mejorar la portada existente para que consultar la carta y usar el carrito en móvil y escritorio sea claro y accesible, y para que la posibilidad de finalizar el pedido refleje el estado real del servicio.

## Flujo

```text
SECUENCIA (orden temporal)
1. Cliente -> Portada: abre la web y puede acceder a la carta con el aviso visible.
2. Portada -> API pública: obtiene carta y ajustes; cada resultado se trata por separado.
3. Cliente -> Carrito: añade un producto disponible y revisa su selección.
4. Cliente -> Checkout: intenta finalizar.
5. Checkout -> API: valida el estado actual y las condiciones del pedido.
6. API -> Cliente: si puede continuar, muestra condiciones vigentes; si hay pausa,
   conserva el carrito e impide confirmar o iniciar el pago.
7. Cliente -> Checkout: al volver tras la reapertura, revisa y confirma expresamente.
```

```text
Abrir portada
  |
  +-- Sin decisión de cookies -> aviso visible; conserva acceso a la página
  |   (aceptar / solo necesarias / configurar).
  |
  +-- ¿Carta disponible? -- no --> error y Reintentar; si está vacía, estado vacío
  |         |
  |         sí (aunque fallen los ajustes)
  v
Consultar carta -> añadir disponibles -> consultar carrito
  |                                      |
  |                                      +-- Falla almacenamiento -> usar memoria
  v
Intentar finalizar
  |
  +-- Pausa o cierre -> explicar motivo; mostrar reapertura solo si se conoce
  +-- Estado desconocido -> explicar el fallo; reintentar sin asumir que está abierto
  +-- Disponible -> revalidar precio, disponibilidad y condiciones en la API
                       |
                       +-- Cambio o fallo -> informar y permitir corregir
                       +-- Todo válido -> confirmación expresa -> flujo de pago vigente

Si el servicio cambia entre abrir checkout y confirmar, manda la validación de la API.
```

## Restricciones

- Trabajar en local sobre la base de integración, preservando los archivos previos. Antes de empezar, verificar el estado del worktree, la base y que las URL de API y pagos apuntan a servicios locales, simulados o de prueba. No copiar credenciales de producción.
- Usar el diseño, los componentes y los scripts existentes. No añadir librerías para resolver con CSS o componentes ya disponibles. La revisión de una tarea en escritorio y móvil se hace antes de su commit. Publicación tras aprobación del usuario; despliegue en Render por el usuario, con verificación registrada aparte.
- **Versiones estables:** antes de incorporar o actualizar una dependencia o utilizar una herramienta de esta entrega, consultar el `latest` oficial de npm, confirmar que no sea preliminar y comprobar requisitos de Node, compatibilidad entre paquetes, configuración y cambios de versión mayor. Si una herramienta o librería existente está atrasada, preparar su actualización a la última estable en un cambio separado y probarla antes de usar esa actualización como base de la tarea. Si la última estable es incompatible, documentar el motivo y la alternativa para acordarla; no sustituirla silenciosamente por una beta o una versión anterior. No mezclar una actualización general del proyecto con una corrección de portada.
- Usar CSS y los componentes React/Next.js existentes para la interfaz; Playwright y Chrome para recorridos reproducibles; el lector de pantalla disponible y el teclado para comprobaciones manuales; Lighthouse como herramienta puntual, sin instalarlo en el proyecto. Lighthouse sirve para comparar LCP, CLS y TBT en el mismo entorno local; una ejecución de navegación no acredita INP real.
- Si se modifica el lockfile, registrar versiones y motivo, revisar el diff completo y validar con `npm ci`, `npm run test:toolchain`, lint, build y las pruebas afectadas. Mantener el requisito actual de Node 22 salvo que se acuerde una actualización separada.

Versiones resueltas en `package-lock.json` frente al `latest` oficial de npm consultado durante la preparación:

| Paquete | Base | Última estable consultada |
|---|---:|---:|
| `next` y `@next/eslint-plugin-next` | 16.4.6 | 16.5.3 |
| `react` y `react-dom` | 19.3.1 | 19.3.1 |
| `@playwright/test` | 1.64.1 | 1.66.1 |
| `typescript` | 5.9.3 | 7.1.2 |
| `eslint` | 9.39.5 | 10.17.0 |
| `@radix-ui/react-dialog` | 1.1.23 | 1.3.6 |
| `@radix-ui/react-switch` | 1.3.7 | 1.4.6 |
| `lucide-react` | 0.468.0 | 1.94.0 |
| `lighthouse` | Herramienta puntual, fuera del lockfile | 13.9.0 |

El entorno observado usa Node `22.19.0` y npm `10.9.3`. Las versiones consultadas son una referencia fechada, no una prueba de instalación ni de compatibilidad. TypeScript, ESLint y Lucide cruzan una versión mayor; revisar sus guías de migración antes de adoptar esas versiones.

## Fuera de alcance

- Rediseño integral, funcionalidades nuevas de venta y cambios en recibos, devoluciones, CRM o conciliación.
- Cambios de contenido en producción durante la revisión local. El texto definitivo de privacidad depende de los datos reales del titular y de la validación del responsable.

## Tareas

### T1: Aviso de cookies usable en móvil

- **Hacer:** partir del aviso existente. Antes de editar, reproducir el solapamiento sin consentimiento guardado a 320, 360 y 390 px. Compactar el aviso con CSS y darle espacio real en el diseño móvil, evitando que el panel en reposo se dibuje sobre las acciones. Mantener las tres opciones visibles y con foco; preservar el enlace a privacidad, el diálogo existente, el valor guardado y la configuración posterior. El diálogo abierto voluntariamente mantiene su comportamiento modal.
- **Archivos previstos:** `apps/web/app/globals.css`, `apps/web/components/cookie-banner.tsx`, `e2e/google-tag.spec.ts` si la cobertura existente no detecta el solapamiento.
- **Verify:** `npm run test:e2e -- e2e/google-tag.spec.ts` y `npm run lint -w @mordida/web`. En 320, 360 y 390 px y a 1440 px, abrir con sesión limpia, comprobar mediante un clic real que el acceso a la carta funciona sin cerrar el aviso y que WhatsApp e Instagram no quedan debajo del panel. Comprobar «Solo necesarias», aceptar, abrir y cerrar preferencias con teclado y recargar para verificar persistencia. Mostrar capturas comparables antes y después.

### T2: Estado del servicio y bloqueo de finalización

- **Hacer:** distinguir abierto, cerrado por horario y pausa; durante pausa mostrar «Ver la carta», conservar el carrito y explicar el bloqueo. Revisar la validación autoritativa en la API antes de crear pedidos o iniciar pagos; reutilizarla y corregir cualquier entrada sin cobertura. Al reabrir, validar condiciones vigentes antes de una nueva confirmación expresa.
- **Archivos previstos:** `apps/web/components/menu-client.tsx`, `apps/web/app/checkout/page.tsx`, pruebas E2E del recorrido; solo tocar la validación de API y sus pruebas si se confirma una brecha.
- **Verify:** recorrido E2E abierto, cerrado y pausado; entrada directa a checkout; pausa después de abrirlo; reapertura con cambios de precio o disponibilidad. Confirmar que no se crea un pedido ni se inicia un pago durante la pausa, incluyendo una prueba de integración de la API. Cobros de prueba, si son necesarios, solo en Stripe Sandbox.
- **Verificación local del 2026-12-19 entre 15:24:19 y 15:34:46 +01:00 (Europe/Madrid):** lint y compilación API/web correctos; 396/396 pruebas API. Integración de los servicios reales con PostgreSQL 16.16 temporal: `node scripts/verify-postgres-native.mjs --service-pause` después de compilar la API. Se rechazaron pedidos en efectivo y tarjeta, inicio de pago de pedido reciente y total desactualizado. 16/16 ejecuciones E2E finales: cuatro recorridos, escritorio/móvil, dos repeticiones, Playwright 1.66.1, Stripe simulado. La primera corrida con esa versión detectó un timeout al confirmar envío en efectivo; se ajustó el bloqueo mientras se calcula el reparto. Capturas locales en `%TEMP%\opencode\portada-t2-20261219\final`.
- **Entrega:** al publicar, desplegar primero la API que acepta el nuevo campo opcional `expectedTotalCents` y después la web que lo envía; no hay migración ni cambios de dependencias. Para revertir, orden inverso. La pausa bloquea el inicio de pagos desde la aplicación; no revoca sesiones externas ya emitidas por Stripe antes de la pausa.

### T3: Carta y ajustes recuperables por separado

- **Hacer:** desacoplar la carga de `/menu` y `/settings/public`. Mantener la carta disponible si solo fallan los ajustes; indicar estado desconocido sin prometer que se puede comprar. Distinguir carga, carta vacía y error, y ofrecer «Reintentar» a la petición afectada.
- **Archivos previstos:** `apps/web/components/menu-client.tsx`, `e2e/menu-edge-states.spec.ts` y su fixture compartido si hace falta.
- **Verify:** `npm run test:e2e -- e2e/menu-edge-states.spec.ts`; simular cada fallo por separado, respuesta lenta, catálogo vacío y recuperación. El catálogo cargado permanece al reintentar los ajustes.
- **Verificación local 2026-12-19, 17:43–17:45:31 +01:00 (Europe/Madrid):** 12/12 casos en la suite de carta, lint y compilación web con salida 0. Con Playwright estable 1.66.1, 16/16 incluyendo las regresiones de pausa manual y cierre por horario (Chrome escritorio/móvil). Se retuvo cada respuesta antes de simular un fallo y se verificó que el reintento no volvía a solicitar el recurso sano. Capturas: `%TEMP%\opencode\portada-t3-20261219\estable`. Sin cambios de dependencias ni de API.

### T4: HTML inicial y metadatos coherentes

- **Revisión previa a publicación (2026-12-19 22:01:36–22:03:30 +01:00, Europe/Madrid):** sin bloqueos en el diff sobre `ba4db03`; lint y build web correctos. Suites de cookies, imágenes, carta y smoke: 58 pasaron y 4 combinaciones de ancho/dispositivo omitidas por diseño. Repetida la verificación de HTML sin JavaScript, edición del contenido del origen, ausencia de consultas duplicadas y recuperación independiente con errores HTTP reales en local. Sin comprobación del despliegue de T4 en Render.

- **Hacer:** tras T3, cargar en servidor los datos públicos iniciales necesarios y usar el mismo contenido activo en HTML, título, descripción, Open Graph y JSON-LD. Evitar duplicar solicitudes cuando ya se tiene el dato y documentar cómo se refleja una edición de administración (estrategia de frescura y comportamiento si falla la API). Mantener los fallos independientes.
- **Archivos previstos:** `apps/web/app/page.tsx`, `apps/web/app/layout.tsx` y `apps/web/components/menu-client.tsx`; reutilizar el cliente público en `apps/web/lib/api.ts` según corresponda.
- **Verify:** `npm run build -w @mordida/web`; inspeccionar la respuesta HTTP local y comprobar que el catálogo y los metadatos reflejan los datos activos, antes y después de una edición. Probar también el fallo de cada origen. Para una carga de servidor usar un origen HTTP local; interceptar solo en el navegador no cubre esa petición. Ejecutar Lighthouse antes y después contra builds locales comparables, con la misma red, dispositivo, catálogo y consentimiento.
- **Frescura y fallos:** `/` se renderiza por petición con datos públicos sin caché persistente. Página y metadatos comparten la lectura de ajustes de esa petición; la cabecera de portada y la carta reutilizan los datos al hidratar. La siguiente petición refleja las ediciones guardadas (las vistas previas almacenadas por terceros tienen su propia caché). Límite de espera del servidor: 2,5 s por origen, en paralelo. Si uno falla, se entrega el otro; el navegador puede recuperar el que falta. Si no se obtienen los ajustes para el HTML, los metadatos usan una descripción neutra.
- **Verificación local 2026-12-19, 18:34:51–18:39:53 +01:00 (Europe/Madrid), base `ba4db03`:** lint y build web correctos (`ƒ /`); 30/30 pruebas de carta y smoke en móvil/escritorio. Con build de producción y origen HTTP en loopback: HTML sin JS con productos, título, descripción, Open Graph y JSON-LD activos; edición del contenido del origen visible sin recompilar. Un GET por recurso en servidor y ninguno repetido durante la hidratación. Se simuló HTTP 503 en cada origen y se verificó recuperación. Playwright 1.66.1 para comprobaciones de SSR; capturas y script en `%TEMP%\opencode\portada-t4`. No se editó la tienda real.
- **Lighthouse 13.9.1, laboratorio móvil local:** pasadas individuales aisladas antes/después, mismo catálogo, origen, Chrome y consentimiento nuevo: puntuación 91→93, LCP 2,55→2,24 s, CLS 0,149→0,149, TBT 45→18 ms. Una pasada adicional concurrente con E2E dio TBT 267 ms; no se usa como comparación aislada. Son muestras, no métricas de producción. Sin migraciones, dependencias nuevas del proyecto ni cambios en la API. Despliegue de T4 solo web; para revertir, volver a la versión web T3.

### T5: Accesibilidad de navegación y promociones

- **Revisión previa a publicación (2026-12-19 22:41:38–22:43:33 +01:00, Europe/Madrid):** lint y compilación web correctos; 52 E2E pasaron y 4 combinaciones de pantalla se omitieron por diseño. Se repitió el recorrido de teclado, foco, selección, pausa/reanudación y movimiento reducido con lector virtual en escritorio y móvil. Sin prueba de audio con lector nativo.

- **Hacer:** añadir «Saltar al contenido», usar botones de categoría con estado de selección anunciado, dar nombres específicos a las acciones de producto y ofrecer pausa/reanudación persistente del carrusel, con pausa al recibir foco y respeto a movimiento reducido.
- **Archivos previstos:** `apps/web/components/menu-client.tsx`, `apps/web/app/globals.css` y el layout público si el enlace se integra antes de la cabecera.
- **Verify:** navegar solo con teclado y comprobar foco, salto al contenido, selección y nombres con lector de pantalla. Con varias promociones verificar que no avanzan mientras haya foco o una pausa manual, que se pueden reanudar y que el movimiento reducido evita la rotación automática. Ejecutar el smoke de portada.
- **Verificación local del 2026-12-19, 22:35:05–22:39:37 +01:00 (Europe/Madrid):** lint y build web correctos; 32/32 E2E (smoke, estados de carta y precio promocional). En Chrome a 390 y 1440 px, dos promociones simuladas: salto con Tab/Enter, categorías con selección única, acciones con nombre de producto, pausa por foco, pausa manual al salir, reanudación, avance manual y movimiento reducido. Playwright 1.66.1 y lector virtual Guidepup 0.33.0 en entorno temporal: se comprobaron nombres y estado expuestos; sin prueba auditiva manual con lector nativo. Capturas, transcripciones y recorrido en `%TEMP%\opencode\portada-t5`. Solo web, sin cambios de dependencias del proyecto ni migraciones.

### T6: Carta más cerca en móvil

- **Hacer:** compactar hero y tarjetas y acercar categorías y productos, conservando el acceso a promociones y la carga diferida de imágenes secundarias.
- **Archivos previstos:** `apps/web/app/globals.css`, `apps/web/components/menu-client.tsx`.
- **Verify:** con el mismo catálogo, viewport y consentimiento comparar la posición vertical del primer producto y la altura de su tarjeta antes y después. Verificar a 320, 390 y 1440 px que no hay desbordamiento horizontal y se puede añadir un producto. Ejecutar el smoke y `npm run test:e2e -- e2e/image-delivery.spec.ts`.

### T7: Carrito resistente (EST-12)

- **Hacer:** proteger lectura, interpretación y escritura del almacenamiento del carrito. Si falla, mantener la selección en memoria durante la sesión, avisar cuando no pueda persistirse y conservar la compatibilidad con datos existentes.
- **Archivos previstos:** `apps/web/components/cart-provider.tsx` y pruebas del recorrido de carrito.
- **Verify:** probar carrito guardado válido, datos inválidos, lectura denegada y escritura fallida. Añadir, actualizar y consultar sigue siendo posible en la pestaña; no se promete persistencia tras recargar si el navegador no pudo guardar.

### T8: Pulido editorial

- **Hacer:** revisar erratas y repeticiones del menú y de «Nosotros». Identificar el origen de cada texto para corregir datos editables en administración local o textos fijos en su componente.
- **Archivos previstos:** según el origen identificado; los cambios de contenido se preparan en datos locales y se registran aparte de los cambios de código.
- **Verify:** cotejar el texto aprobado con la portada y carta local en escritorio y móvil. Registrar los cambios de administración que deban aplicarse después de forma independiente.

### T9: Privacidad y pie de página

- **Hacer:** preparar el pie público con enlaces a privacidad, condiciones y aviso legal. Sustituir el borrador de `/privacidad` solo cuando el responsable confirme los datos reales del titular y valide el texto. La preparación del pie no depende de esos datos; publicar el texto definitivo sí.
- **Archivos previstos:** `apps/web/app/privacidad/page.tsx`, el punto de montaje del pie público y sus estilos. Revisar los destinos `/condiciones` y `/aviso-legal`.
- **Verify:** en local comprobar destinos, acceso por teclado y apertura de preferencias desde privacidad. Antes de dar por cerrada T9, comprobar que no queda el texto provisional y registrar la aprobación del responsable.

## Done (validación final)

- [ ] Cada T tiene evidencia local: base, hora y zona, comandos y resultado, capturas o recorrido cuando corresponda.
- [ ] Pasan `npm run lint`, `npm run build` y `npm run test:e2e`; `npm test` cuando se modifique API y `npm run test:toolchain` cuando cambien dependencias. Se registran por separado las comprobaciones manuales.
- [ ] El usuario revisó las entregas en escritorio y móvil y autorizó los commits y la publicación correspondientes. Registrar SHA publicado y confirmación de Render por separado cuando ocurran.
- [ ] Se comprobaron estado pausado, compra bloqueada, conservación del carrito y revalidación; el texto legal cuenta con su validación propia.

| Fecha y hora (Europe/Madrid) | Acción | Evidencia y resultado |
|---|---|---|
| 2026-12-18 09:56:53 +01:00 | Contraste de base | `git status --short --branch` y `git ls-remote --heads origin main`: rama de integración en `13b1f7c`, coincidente con `main`; capturas e informes locales previos. No acredita Render. |
| 2026-12-18 09:57:05–09:57:27 +01:00 | Consulta de dependencias | `package-lock.json` y `https://registry.npmjs.org/<paquete>/latest`. Resultados en la tabla. No se instaló, actualizó ni probó ningún paquete durante la preparación. |
| 2026-12-19 13:51:51–13:52:15 +01:00 | Reproducción local T1 | Regresión de solapamiento: falló a 320, 360 y 390 px con la CSS anterior; pasó a 1440 px. |
| 2026-12-19 13:52:36–13:54:47 +01:00 | Verificación T1 | Suite `e2e/google-tag.spec.ts`: 20 pasaron, 4 combinaciones ancho/proyecto omitidas por diseño; lint web y build web con salida 0. Misma suite con Playwright estable 1.66.1 y lint con ESLint estable 10.17.0 en entorno temporal, sin cambios de lockfile. Capturas y logs locales: `%TEMP%\opencode\portada-t1-20261219`. Comprobación del agente en Chrome y datos simulados, pendiente de revisión visual del usuario. Reversión: revertir el commit de Portada-T1. |
