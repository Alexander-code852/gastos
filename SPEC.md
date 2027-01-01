# Spec: Presupuestos y gastos fijos — Gastos Hormiga

## Objetivo

Que el usuario (una persona, iPhone, pesos argentinos) sepa **antes de pasarse** cuánto le queda para gastar en el mes, y que no tenga que cargar a mano todos los meses lo que paga siempre (alquiler, servicios, suscripciones).

### Presupuestos
- Un monto mensual opcional **por categoría**, uno para **gastos hormiga** y uno **total del mes**. Se repiten igual todos los meses hasta que se cambien.
- Lo gastado cuenta todo lo del mes visible, cuotas incluidas (lo mismo que ya muestra "Por categoría").
- Estado de cada presupuesto: **bien** (< 80 %), **cerca** (80–100 %), **pasado** (> 100 %). Se ve con color y texto, no solo color.
- Al guardar un gasto que cruza el 80 % o el 100 % de su categoría, hormiga o total, el mensaje lo dice: "Te quedan $ 2.300 en Kiosco" / "Te pasaste $ 1.200 del presupuesto hormiga".
- La pantalla principal muestra cuánto queda del presupuesto total y cuánto por día hasta fin de mes.

### Gastos fijos
- Un gasto fijo tiene: nombre, monto, categoría, medio de pago y **día del mes** (1–31; si el mes es más corto, se usa el último día).
- Al abrir la app, por cada fijo activo se crea el gasto de cada mes que ya llegó a su día y todavía no se generó. Si la app no se abrió por dos meses, se crean los dos.
- El gasto creado es un gasto común: se edita o borra como cualquiera, lleva la etiqueta "fijo" y **borrarlo no hace que se vuelva a crear**.
- Al crear un fijo, la opción "Cargarlo también este mes" (activada por defecto) decide si el mes actual cuenta. Así no se duplica lo que ya cargaste a mano.
- Editar un fijo afecta solo a los meses que vienen. Pausarlo o borrarlo no toca los gastos ya creados.
- Se ve el total mensual de fijos.

### Navegación
La pantalla única ya es larga, así que se agrega una **barra de pestañas abajo**, como en las apps de iPhone: **Gastos** (lo actual), **Presupuestos**, **Fijos** y **Copia** (copia de seguridad y Excel).

### Gráficos mes a mes (agregado 2026-10-25)
- Nueva pestaña **Meses**, entre Presupuestos y Fijos. El rango termina en el mes elegido arriba y se puede ver **6 o 12 meses**.
- Arriba, dos números: **promedio por mes** y **mes más alto** del rango.
- **Columnas apiladas** por mes: gastos hormiga y resto, con una línea para el presupuesto total si existe. Las cuotas cuentan en el mes en que se pagan, igual que en el resto de la app.
- Tocar o enfocar una columna muestra el mes, el total, lo hormiga y el resto. Los mismos datos se pueden ver como tabla.
- Una **tabla por categoría** con este mes, el anterior y la diferencia (con flecha y signo, no solo color).
- Colores validados con el script de la skill dataviz: claro `#e0621f` / `#13a07a`, oscuro `#e2702f` / `#24a87c`.

## Supuestos
1. El presupuesto es el mismo todos los meses; no hay presupuestos distintos por mes.
2. El monto de un fijo es fijo; si un servicio vino distinto, se edita el gasto de ese mes.
3. Los fijos no tienen cuotas.
4. La copia de seguridad pasa a incluir presupuestos y fijos (formato versión 2), y "Restaurar" sigue aceptando copias de la versión 1.
5. Sin notificaciones: en iPhone requieren un servidor.

## Stack
HTML, CSS y JavaScript sin dependencias ni compilación. Datos en `localStorage`: `gastos.v1` (ya existe), `gastos.presupuestos` y `gastos.fijos`. Funciona sin internet mediante el service worker.

## Comandos
```
Tests:    node --test app/*.test.mjs
Local:    npx -y http-server@14.1.1 app -p 8765 -c-1
Publicar: git push && git subtree push --prefix app origin gh-pages
```

## Estructura
```
app/logic.js          lógica pura (sin DOM): cálculos, validación, generación de fijos
app/app.js            pantallas principales y arranque
app/ui.js, comun.js   piezas de interfaz; persona, filtro y guardado con avisos
app/cargar.js         panel +
app/metas.js          metas en común
app/push.js           avisos al teléfono
app/calculos.js       tarjetas, vencimientos, viajes, comentarios, resumen, hallazgos, enlaces y voz (pura)
app/tarjetas.js, viajes.js, comentarios.js, resumen.js   sus pantallas
app/cuenta.js         contraseña y recuperación
app/copia.js, respaldo.js   copia cifrada; sus paneles y los del bloqueo
app/bloqueo.js        PIN, Face ID o huella
app/ticket.js         foto del ticket
app/formulario.js     piezas de los formularios
app/ajustes.js        ajustes, presupuestos, fijos, fuentes, reglas y copia
app/almacen.js        lectura y escritura en el teléfono
app/avisos.js         lee avisos y resúmenes (pura)
app/bandeja.js        Para revisar, reglas y duplicados (pura)
app/sync.js, nube.js  sincronización opcional entre dos teléfonos
app/demo.js           datos de muestra de ?demo=1
app/*.test.mjs        tests
supabase/             esquema, funciones entrada, avisar, cuenta y ticket, avisos programados y LEEME.md
.github/workflows/    latido: evita que Supabase pause el proyecto
app/index.html, style.css, sw.js, manifest.webmanifest, íconos
```

## Estilo
Igual que el código existente: funciones puras exportadas desde `logic.js`, DOM armado con `el()`, textos de interfaz en español rioplatense, comentarios solo para explicar el porqué.

```js
// Months whose day has arrived and were not generated yet; deleting a generated expense never brings it back.
export function fijosPendientes(fijos, hoy) { ... }
```

## Tests
- Cada función nueva de `logic.js` tiene tests en `logic.test.mjs` antes de conectarla a la interfaz: estados de presupuesto, cruces de 80 % y 100 %, generación de fijos (día 31 en febrero, varios meses pendientes, fijo pausado, sin duplicados) y lectura de copias v1 y v2.
- La interfaz se revisa en Edge a 375 px, en modo claro y oscuro, sin desborde horizontal.

## Límites
- **Siempre:** tests en verde antes de cada commit; subir `VERSION` en `sw.js` en cada publicación; nunca perder datos (escribir primero y actualizar la pantalla después, como ya hace `commit()`).
- **Preguntar antes:** agregar dependencias o cambiar dónde se guardan los datos.
- **Nunca:** borrar ni modificar gastos existentes al migrar; publicar con tests fallando.

## Criterios de éxito
- [x] Se puede definir, cambiar y quitar un presupuesto por categoría, uno hormiga y uno total.
- [x] Cada presupuesto muestra lo gastado, lo que queda o el exceso, y su estado.
- [x] Guardar un gasto que cruza el 80 % o el 100 % lo avisa en el mensaje.
- [x] Un fijo con día 31 genera el 28 o 29 en febrero.
- [x] Abrir la app después de dos meses sin usarla genera los dos meses que faltaban, sin duplicar.
- [x] Un gasto fijo borrado no vuelve a aparecer.
- [x] Una copia exportada y restaurada conserva gastos, presupuestos y fijos; una copia vieja (v1) se restaura sin error.
- [x] Los datos del usuario se mantienen después de actualizar.
- [x] Tests en verde y sin desborde a 375 px.

## Decisiones (aprobado 2026-10-25)
1. Barra de pestañas abajo: Gastos, Presupuestos, Fijos y Copia.
2. El presupuesto total y el de hormiga se muestran arriba en la pestaña Gastos (lo que queda y cuánto por día). La pestaña Presupuestos es para editarlos y ver el detalle por categoría.

## Etapa 3: ícono, frecuentes y búsqueda (aprobado 2026-10-25)
- **Ícono:** nuevo ícono con la paleta del rediseño (verde `#12382b`, crema `#f4f1ea`, naranja hormiga), en 192, 512 (maskable, dibujo dentro del 80 % central) y 180 para iPhone.
- **Frecuentes:** arriba del formulario, hasta 4 botones con los gastos que más repetiste en los últimos 60 días (misma categoría, monto y medio de pago, al menos 2 veces; sin fijos ni compras en cuotas). Un toque lo guarda con la fecha de hoy y muestra el aviso con "Deshacer" y los avisos de presupuesto.
- **Búsqueda:** una lupa en Movimientos que busca en todos los meses por nota, categoría o medio de pago, sin importar mayúsculas ni acentos. Muestra los resultados agrupados por mes y el total encontrado; tocar uno lo edita.
- **Éxito:** tests de `frecuentes()` y `buscar()` en verde; sin desborde a 375 px en claro y oscuro; `VERSION` subida.

## Etapa 4: inflación e ingresos (aprobado 2026-10-25)
- **Inflación:** en Meses, un interruptor "Ajustar por inflación" (apagado por defecto, se recuerda) pasa cada mes a pesos del último mes con dato del INDEC: `monto × nivel(último) / nivel(mes)`. Los datos son la inflación mensual del INDEC, tomada de `api.argentinadatos.com/v1/finanzas/indices/inflacion`, que es público y no recibe datos del usuario. Se guardan en el teléfono y se renuevan cada 7 días. Sin conexión se usa lo guardado; sin nada guardado, el interruptor avisa y se apaga. Los meses posteriores al último dato no se ajustan.
- **Ingresos:** lista aparte (`gastos.ingresos`: monto, concepto, fecha). En Gastos, la tarjeta de arriba suma los ingresos del mes y "Te queda" o "Gastaste … más de lo que entró". Abajo del formulario, una tarjeta Ingresos para agregar, editar y borrar (con Deshacer). Si el mes no tiene ingresos y el anterior sí, el botón "Repetir los de <mes>" los copia (el día 31 pasa a 28 o 30 si hace falta).
- **Copia v3:** incluye los ingresos; las copias v1 y v2 se siguen restaurando.
- **Éxito:** tests de ajuste, repetición y copia v3; sin desborde a 375 px en claro y oscuro.

## Etapa 5: deslizar para borrar y detalle por categoría (aprobado 2026-10-25)
- **Deslizar:** en Movimientos, resultados de búsqueda e ingresos, deslizar una fila a la izquierda descubre un botón rojo "Borrar"; deslizarla más de la mitad borra directo. Siempre con "Deshacer". El botón gris desaparece; el rojo sigue disponible con teclado y VoiceOver (al enfocarlo, la fila se abre). Deslizar no dispara la edición.
- **Detalle:** tocar una categoría en "Por categoría" abre un panel desde abajo con el total del mes, la cantidad de gastos, un gráfico de los últimos 6 meses de esa categoría con su promedio y su presupuesto si existe, y los gastos del mes. Se cierra con la X, con Escape, tocando afuera o deslizando hacia abajo desde el encabezado. Si borrás o editás desde el panel, se actualiza.
- **Éxito:** sin desborde a 375 px en claro y oscuro; con "Reducir movimiento" el panel aparece sin animación.

## Etapa 6: un + profesional, íconos y calendario (aprobado 2026-10-25)
- **Botón +:** círculo más grande con sombra suave y un anillo; al abrir el panel gira y queda como ×. Sigue arriba de la barra de pestañas.
- **Panel de carga, rehecho:**
  - Arriba, un selector **Gasto | Ingreso**. Los ingresos se cargan y editan desde acá; el formulario suelto de la tarjeta Ingresos desaparece (la tarjeta queda como lista, con "Repetir los de <mes>").
  - El monto, grande y centrado, se escribe con un **teclado numérico propio** (1–9, 0, coma, borrar y **+**), así el teclado del iPhone no tapa el panel. Acepta sumas: "1500+800" muestra "= $ 2.300" y guarda 2.300. Con teclado físico se sigue pudiendo escribir.
  - **Categorías en grilla con íconos** (4 por fila); las hormiga llevan el punto naranja. Las categorías propias muestran su inicial.
  - **Fecha en chips:** Hoy · Ayer · Otro día (este abre el calendario del sistema).
  - Medio de pago, cuotas, nota y "Es un gasto hormiga" quedan, más compactos.
  - El botón de guardar queda fijo abajo y dice el monto: "Agregar $ 2.300".
  - Al editar un gasto aparece además **"Repetir hoy"**, que lo copia con la fecha de hoy.
- **Íconos en toda la app:** los mismos íconos de categoría en Movimientos, Por categoría, frecuentes y el panel de detalle.
- **Calendario del mes:** en Gastos, una tarjeta con los días del mes en 7 columnas, más oscuro cuanto más gastaste ese día (escala validada con la skill dataviz, se entiende también sin color porque tocar el día muestra el monto). Tocar un día con gastos muestra su total y lleva a ese día en Movimientos.
- **Éxito:** tests de `evaluarMonto()` (sumas, comas, puntos de miles, entradas inválidas) y de `gastoPorDia()`; un ingreso cargado desde el + aparece en el saldo; sin desborde a 375 px en claro y oscuro; con "Reducir movimiento" no hay animaciones; `VERSION` subida.
- **Fuera de alcance:** notificaciones, metas de ahorro, sincronizar entre teléfonos.

## Etapa 7: cuotas que vienen, categoría automática y panel + compacto (aprobado 2026-10-25)
- **Cuotas que vienen:** en Gastos, una tarjeta (solo si hay compras en cuotas sin terminar) con el total que falta pagar y una fila por cada mes siguiente al actual: mes, cuántas compras y cuánto. Tocar un mes lleva a ese mes. Los montos salen de `parteCuota`, igual que en el resto de la app.
- **Categoría automática:** la nota pasa arriba de las categorías. Al escribirla, si coincide con notas de gastos anteriores (sin importar mayúsculas ni acentos; igual, o que empiece así con 3 letras o más), se elige la categoría más usada con esa nota (empate: la más reciente) y se avisa "Categoría según tus gastos anteriores". Si tocaste una categoría a mano en ese panel, no se cambia. La nota sugiere notas ya usadas mientras escribís (`<datalist>`).
- **Panel compacto:** categorías en una sola fila que se desliza de costado, ordenadas por cuántas veces las usaste en los últimos 90 días; medios de pago también en una fila; teclado más bajo en pantallas de menos de 700 px de alto.
- **Éxito:** tests de `cuotasPendientes`, `sugerirCategoria`, `notasUsadas` y `ordenarCategorias`; en 375 × 667 (iPhone SE) se ven la nota, la fila de categorías y el teclado sin desplazar; claro y oscuro; `VERSION` subida.

## Etapa 8: ritmo del mes, gastos en dólares y cierre de mes (aprobado 2026-10-25)
- **Ritmo del mes** (solo el mes actual): compara lo que llevás gastado con la parte del mes que ya pasó. Cuenta solo los gastos **variables**: los fijos y las cuotas se pagan en un día puntual y harían parecer que vas rápido el día 1. La referencia es el presupuesto total menos los fijos y cuotas del mes; sin presupuesto, el promedio de gasto variable de los últimos 3 meses con gastos; sin ninguno de los dos, no se muestra. Estado: "vas rápido" si lo usado supera lo esperado por más de 10 puntos, "vas holgado" si está más de 10 por debajo, si no "vas al ritmo". Se ve en la tarjeta de arriba como una barra con una marca en el día de hoy, más una línea de texto con números.
- **Dólares:** en el panel +, tocar el signo "$" lo cambia a "US$". Aparecen chips MEP, Blue, Oficial y Tarjeta con la cotización de venta del día (dolarapi.com: público, sin datos del usuario, guardado 1 hora). La cotización se puede corregir a mano, y si no hay conexión se usa la última guardada. Se guarda el monto en pesos (para que todo lo demás siga igual) más `usd`, `cotizacion` y `tipoDolar`. En la lista se ve "US$ 20 a $ 1.565". La copia de seguridad los conserva.
- **Cierre de mes:** los primeros 7 días de cada mes, arriba en Gastos, una tarjeta con el mes anterior: total y diferencia con el mes previo (flecha y porcentaje), la categoría que más subió y lo que se fue en hormiga. Botón "Ver Meses" y × para cerrarla (no vuelve hasta el mes siguiente). No aparece si el mes anterior no tuvo gastos.
- **Éxito:** tests de `referenciaRitmo`, `ritmoMes`, `leerDolares`, `cierreMes` y de la copia con dólares; claro y oscuro a 375 px; `VERSION` subida.

## Etapa 9: gastos de a dos (aprobado 2026-12-29)
- **Personas:** cada gasto tiene dueño (`de`: `a`, `b` o `ab`), quien pagó (`pago`) y, si es compartido, qué porcentaje le toca a `a` (`parte`). El saldo dice quién le debe a quién y cuenta también lo que uno pagó y era solo del otro. "Saldar cuentas" registra un pago. Filtros: Los dos, Yo, Pareja y Compartido; "Yo" es lo propio más la parte de lo compartido.
- **Migración:** lo que ya estaba queda como de la persona de este teléfono y pagado por ella. Abrir la app no reescribe nada; al primer cambio quedan guardados los datos nuevos, y los anteriores, tal como estaban, en `gastos.antesDePareja`.
- **Pantallas:** barra Inicio, Gastos, +, Compartido y Meses. Presupuestos, fijos, categorías, reglas, fuentes y copia se abren desde Ajustes (los dos círculos de arriba). Cambia a propósito la navegación de las etapas anteriores.
- **Para revisar:** los avisos pegados, compartidos, importados o recibidos por el servidor se leen y se resuelven con un toque. Tres respuestas iguales seguidas crean la regla del comercio. Un aviso repetido, rechazado, de ingreso o en dólares sin cotización nunca se anota solo. Los códigos de seguridad se tapan al leerlos.
- **Dos teléfonos (opcional):** sin servidor todo funciona igual. Con Supabase propio (`supabase/LEEME.md`), cada uno entra con su cuenta y la pareja se une con un código. Gana el último cambio de cada registro.
- **Copia v5:** agrega dueño, pagos, reglas, pendientes, presupuestos de cada uno y personas. Las v1 a v4 se siguen restaurando.
- **Claves nuevas:** `gastos.limites`, `gastos.hogar`, `gastos.pagos`, `gastos.reglas`, `gastos.pendientes`, `gastos.sync`, `gastos.yo`, `gastos.nube`. `gastos.presupuestos` queda sin tocar.
- **Éxito:** tests de `pareja`, `bandeja`, `avisos` y `sync` en verde; claro y oscuro sin desborde a 375 px; copias v1, v2, v3 y v5 restauradas en el navegador; `VERSION` subida.
- **Falta probar:** un proyecto real de Supabase, un atajo real y avisos reales de bancos.
- **Fuera de alcance:** conexión directa con bancos o Mercado Pago, más de dos personas.

## Etapa 10: mejoras de a dos (pedido 2026-12-30)
- **Privados:** un gasto o ingreso propio, pagado por uno mismo, se puede marcar "Solo yo lo veo". No sale del teléfono: no se sincroniza y el servidor lo rechaza si llega. Si antes era visible, se borra del otro teléfono. No aprende reglas y se lleva el aviso del que salió. Consecuencias: "Los dos" puede dar distinto en cada teléfono, y lo privado solo se recupera con una copia de ese teléfono. La copia de la otra persona deja afuera lo privado.
- **Según ingresos:** tercera forma de dividir, para la pareja o para un gasto. Es el porcentaje de lo que entró a cada uno en el mes del gasto, redondeado y entre 1 y 99. Queda guardado en el gasto (`parte`, con `porIngresos`), y un ingreso cargado después no lo cambia. Si falta el ingreso de uno, avisa y divide a la mitad. Los ingresos privados no cuentan, para que el porcentaje no los delate.
- **Compartido:** lista del mes con quién pagó y cuánto le toca a cada uno, e historial de pagos que se pueden borrar y deshacer.
- **Alias:** cada persona guarda alias, CVU o CBU (con control de dígitos). Quien debe lo ve al saldar y lo copia junto con el monto. No hay enlace a Mercado Pago: no se encontró uno documentado.
- **Metas en común:** nombre, monto, fecha opcional y aportes de cada uno. No son gastos ni cambian el saldo. Borrar una meta borra sus aportes, con Deshacer.
- **Avisos al teléfono:** Web Push con claves propias. Se piden solo desde Ajustes. Avisa lo compartido y los presupuestos compartidos; un presupuesto personal nunca avisa a la pareja. El aviso de Para revisar le llega a quien pagó, sin monto. Cargas viejas, gastos fijos y la primera subida no avisan.
- **Personas:** nombre y foto (cuadrada de 160 px, guardada en el teléfono y sincronizada). El nombre reemplaza a "Pareja" en toda la app.
- **Pantallas anchas:** desde 760 px, barra lateral; desde 1000 px, barra con nombres y dos columnas. En el teléfono no cambia. Arriba, junto a los círculos, un engranaje abre Ajustes.
- **Ícono:** dos círculos que se superponen (azul, violeta y verde agua), en 192, 512 y 180, con el dibujo dentro del 80 % central.
- **Copia v6:** agrega privados, metas, aportes, alias y fotos. Las v1 a v5 se siguen restaurando.
- **Claves nuevas:** `gastos.metas` y `gastos.aportes`.
- **Éxito:** tests en verde; cada mejora probada en el navegador, con dos teléfonos contra un servidor simulado; sin desborde entre 320 y 1600 px; `VERSION` subida.
- **Falta probar:** un envío real por Apple o Google, un proyecto real de Supabase y un iPhone.

## Etapa 11: cobros que se anotan solos (pedido 2026-12-30)
- **Qué hace:** la plata que entra, detectada al pegar o compartir un aviso, importar un resumen o por el atajo, queda directo como ingreso de quien la recibió, con fecha, concepto (quién la mandó, "Sueldo" o el motivo) y el rayito. No pasa por Mío, Compartido o De la pareja.
- **Se corrige fácil:** aviso con Deshacer, que lo manda a Para revisar (no lo pierde ni lo anota otra vez). "Se anotaron solos", en Para revisar, muestra lo último, con una × para borrar.
- **Pregunta en vez de anotar:**
  - si el remitente parece la pareja (nombre o alias) o el monto está a menos del 5 % de lo que debe: "Es para saldar" registra un pago entre los dos;
  - si parece plata propia (nombre propio, entre cuentas propias, rescate, plazo fijo): se descarta, o se elige "No anotar más los de…", que queda en Reglas;
  - préstamos, dólares, sin monto, con dos montos, solicitudes, promociones, y "tu pago" o "tu transferencia" acreditados a otro;
  - si puede estar repetido con otro cobro, un ingreso cargado a mano o un pago entre los dos.
- **Reintegros y devoluciones:** igual que antes, no son ingreso.
- **Resúmenes:** un crédito cuyo texto no dice qué es va a revisar, porque puede ser una devolución.
- **En Fuentes:** "Anotar solos los cobros" (encendido) y "Que los vea solo yo" (apagado: son visibles como cualquier ingreso). Las dos opciones son de cada teléfono. Los privados no cuentan en la división por ingresos, y el porcentaje guardado en cada gasto no cambia.
- **Datos:** `auto`, `origen` y `hora` en ingresos; `cobro` y `solo` en pendientes; reglas con `tipo: "ingreso"` y `de: "no"`. La copia sigue en versión 6. El servidor no necesita distinguir el tipo: solo cambió el texto del aviso al teléfono.
- **Éxito:** tests de `cobros` en verde; cada caso probado en el navegador; `VERSION` subida.
- **Falta probar:** avisos de cobro reales, un atajo real y un Supabase real.

## Etapa 12: acceso, vencimientos, tarjetas, viajes y carga por voz (pedido 2026-12-30)
- **Contraseña:** cambiarla con la sesión abierta; código de recuperación (20 letras y números, en el servidor solo su huella); ayuda de la pareja con un código de un uso y 30 minutos, que se puede apagar. Con límite de intentos y sin revelar si un mail existe. Cambiarla cierra las otras sesiones, anula el código que haya pedido la pareja, olvida los teléfonos que recibían avisos (el que está en uso se vuelve a anotar) y avisa. El token del atajo no cambia: la app lo recuerda. Volver a permitir la ayuda pide la contraseña, y la app muestra cuándo la pareja pidió un código.
- **Copia automática:** una por día al abrir la app, últimas 5, por persona. Se cifra en el teléfono (AES-GCM, llave derivada con PBKDF2 de una frase). La frase no se guarda. En un teléfono nuevo se pide antes de pisar nada; restaurar solo suma, también lo que fue visible y después se marcó privado; puede traer de vuelta algo privado borrado después de esa copia. Si falla 3 días, avisa en Inicio. Frase olvidada: las copias no se pueden abrir.
- **Bloqueo:** opcional. PIN de 4 a 8 números, y Face ID o huella si el dispositivo lo ofrece. Al abrir y al volver después de 0, 1, 5 o 30 minutos. Salidas: contraseña de la cuenta si hay sesión; sin cuenta, quitarlo en 24 horas según el reloj del teléfono. Es un freno de acceso, no cifra lo guardado.
- **Vencimientos:** cada fijo "se debita solo" (como siempre) o "lo pagamos a mano" (`aPagar`, guardado con `activo: false` para que un teléfono con la versión 27 no lo anote solo; pausado queda `aMano`). Los de a mano aparecen en Inicio 10 días antes y se anotan al marcarlos pagados, con el id `fijo:AAAA-MM`, que impide duplicarlos. "Ya lo cargué aparte" los saltea. El servidor avisa el día antes y el mismo día a quien paga.
- **Tarjetas:** nombre, de quién, cierre y vencimiento. Cada gasto con crédito guarda `tarjeta`; con una sola tarjeta, o si el aviso trae los últimos 4 números, se elige sola. Los gastos anteriores no se tocan: hay un botón para sumarlos. Pagar el resumen no crea otro gasto. No calcula impuestos ni intereses.
- **Viajes y eventos:** nombre, fechas y presupuesto opcional. Al cargar un gasto se propone solo si la fecha cae adentro. Las compras en cuotas cuentan enteras. Borrarlo no borra gastos.
- **Comentarios:** hasta 300 letras, solo en gastos compartidos. Marca de "nuevo" en la fila y aviso al otro. Se van con el gasto.
- **El mes de a dos:** pantalla con total, quién puso más, saldo, qué subió y bajó, hormiga y metas. Los mismos números en los dos teléfonos: lo privado queda afuera. Tarjeta en Inicio los primeros 7 días y aviso el día 1. Reemplaza el cierre de mes de la etapa 8.
- **Hallazgos ("Para mirar"):** hasta 3 frases calculadas. Necesitan dos meses anteriores con datos y, en el mes en curso, estar en el día 10 o después. Dicen qué, cuánto y contra qué, nunca por qué. No cuentan fijos ni cuotas.
- **Metas en dólares:** `moneda: "USD"`. Un aporte en pesos se convierte a la cotización elegida y queda fijo. Nunca se suman con las de pesos.
- **Enlace y voz:** `?monto=&nota=&de=&tipo=`, `?anotar=4800 en café`, `&guardar=1` y `?nuevo=gasto|ingreso`. En iPhone los enlaces abren Safari, con otros datos, así que Siri manda "Anotar: …" a la función `entrada` y se anota al abrir la app. Lo que no se entiende queda en Para revisar.
- **Atajo para la pareja:** se pega el enlace de iCloud en Fuentes y el otro lo instala. Solo se aceptan enlaces de icloud.com/shortcuts.
- **Foto del ticket:** la app la achica, la función `ticket` la lee con Claude y completa el panel +. Nunca se guarda sola, ni la foto. 30 por día por hogar y 100 en total por proyecto.
- **Latido:** tarea de GitHub cada 3 días para que el plan gratuito de Supabase no se pause.
- **Datos:** claves nuevas `gastos.tarjetas`, `gastos.viajes` y `gastos.comentarios`; copia en versión 7 (las 1 a 6 se siguen restaurando).
- **Éxito:** tests en verde; cada mejora probada en el navegador, en claro y oscuro, sin desborde entre 320 y 1280 px; permisos de la base en PGlite; recorrido contra el servidor real con cuentas de prueba; `VERSION` subida.
- **Falta probar:** un iPhone (Face ID, atajos y Siri), la lectura de un ticket real (falta la clave) y un aviso programado que llegue a un teléfono.

## Etapa 13: rediseño 2, cuentas y plan (pedido 2027-01-01)
- **Diseño:** neutros y un azul; celeste para la pareja y ámbar solo para avisar. Tipografía Geist. Listas sin cajas. Claro y oscuro por igual. Pestañas: Inicio, Gastos, De a dos y Plan; Ajustes y Cuentas desde Inicio (en pantalla ancha, en la barra lateral).
- **Cuentas:** se anota el saldo una vez y se mueve con lo que se carga desde ese momento. Sin conexión con bancos. El crédito no descuenta hasta pagar el resumen. Hay traspasos (no son gasto), compra de dólares, ajuste de saldo y cuentas que solo ve su dueño.
- **Qué cuenta se mueve:** cada gasto e ingreso guarda su cuenta. Si no la tiene, sale de la habitual entre las que existían en ese momento (`creada`, que no cambia al ajustar). Borrar una cuenta la deja anotada con `borrada`, para que sus movimientos no caigan en otra. Las que solo ve uno viajan marcadas `solo:`.
- **Libre hasta el cobro:** saldo en pesos, menos lo que falta pagar antes del próximo cobro, menos lo apartado para metas (solo las marcadas "en nuestras cuentas"). Sin cuentas cargadas no se muestra: no se inventan números.
- **Cuotas:** de 1 a 60, por el total o por el valor de cada una. `previas` guarda las que ya estaban pagas al cargar la compra; no cuentan en el resumen, los meses ni el saldo entre los dos.
- **Plan:** agenda de 30 días, límites, metas, tarjetas, fijos sugeridos y "¿Lo compramos?" (estimación con el promedio de los últimos meses).
- **Lista de compras:** compartida, recuerda precios y se convierte en un gasto.
- **Datos:** cuentas, traspasos, compras y día de cobro van en `ajustes` con ids `cuenta|`, `traspaso|`, `compra|` y `plan|`. El servidor no cambia y la versión 28 los ignora.
- **Repaso visual (v31):** un solo tamaño para filas y montos; el total del día solo si hubo más de un gasto; las guías de Fuentes van plegadas; las cuotas iguales de meses seguidos se muestran en un renglón; borrar siempre en rojo.
- **Éxito:** tests en verde; cada pantalla usada en el navegador, en claro y oscuro, sin desborde entre 320 y 1600 px.
- **Falta probar:** un iPhone real y dos teléfonos reales con Supabase.
