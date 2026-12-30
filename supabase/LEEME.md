# Conectar los dos teléfonos

La app funciona sola, sin nada de esto. Seguí estos pasos si querés que vos y tu pareja vean los mismos gastos, o que los avisos de pago lleguen a la app desde el iPhone. Lo hace **una sola persona, una sola vez**, desde una computadora.

Los nombres de los botones son los de Supabase a diciembre de 2026. Si alguno cambió, buscá el más parecido.

## 1. Crear el proyecto

1. Entrá a <https://supabase.com>, creá una cuenta y tocá **New project**.
2. Ponele un nombre (por ejemplo `gastos`), generá una contraseña para la base y guardala. La app no te la va a pedir nunca.
3. Elegí la región más cercana (São Paulo) y el plan gratuito. Si pregunta por la **Data API**, dejala activada.
4. Esperá un par de minutos a que termine de crearse.

Usá un proyecto nuevo, solo para esto.

## 2. Instalar la base de datos

1. En el menú de la izquierda, abrí **SQL Editor** y una consulta nueva.
2. Abrí el archivo `esquema.sql`, copiá **todo** y pegalo.
3. Tocá **Run**. Si te advierte que hay operaciones destructivas, aceptá: solo reemplaza sus propios permisos y no borra datos.
4. Abajo tiene que decir `Listo: el esquema quedó instalado.`

Podés volver a ejecutarlo cuando quieras sin perder nada. **Si tu proyecto es de antes de la versión 28 de la app**, ejecutalo de nuevo: agrega tarjetas, viajes, comentarios, copias y recuperación de contraseña. La versión anterior de la app sigue andando con el esquema nuevo. El orden importa: **primero el esquema y las funciones, después publicar la app**. Con la app nueva y el esquema viejo no se pierde nada, pero lo cargado deja de subir hasta que lo ejecutes.

## 3. Permitir las cuentas sin mail de confirmación

Supabase viene configurado para confirmar cada cuenta por mail, pero su servicio de correo incluido solo les escribe a los miembros del proyecto y manda 2 mails por hora. A tu pareja no le llegaría.

1. Abrí **Authentication** y después **Sign In / Providers**.
2. Fijate que **Allow new users to sign up** esté activado.
3. Entrá a **Email**, desactivá **Confirm email** y guardá.

## 4. Copiar los dos datos para la app

En **Settings → API Keys** (o con el botón **Connect**, arriba):

- **URL del proyecto:** es parecida a `https://abcdefgh.supabase.co`
- **Clave pública:** se llama **Publishable key** y empieza con `sb_publishable_`

> **Nunca pegues la clave secreta** en la app, en un atajo ni en un chat. Es la que empieza con `sb_secret_` (o la antigua `service_role`). Con esa clave se puede leer y borrar todo. La app la rechaza si la reconoce.

Si tu proyecto solo muestra una clave `anon`, también sirve, pero Supabase la va a retirar a principios de 2027. Conviene crear una publicable.

## 5. Conectar los teléfonos

**En el primer teléfono:**

1. Abrí **Ajustes → Compartir con tu pareja**.
2. Pegá la URL y la clave pública.
3. Registrate con tu mail y una contraseña.
4. Tocá **Crear hogar** y pedí un código. Vale una hora y se usa una sola vez.

**En el segundo teléfono:**

1. Abrí la misma pantalla y pegá la misma URL y la misma clave.
2. Registrate con **otro mail**.
3. Tocá **Tengo un código** y escribilo. **No toques "Crear hogar"** en este teléfono.

**Cuando los dos estén conectados**, volvé a **Authentication → Sign In / Providers** y desactivá **Allow new users to sign up**. Así nadie más puede crear cuentas en tu proyecto.

## 6. Recibir avisos (opcional)

Hace falta para que un atajo del iPhone mande a la app el texto de un pago.

### Desde el panel

1. Abrí **Edge Functions → Deploy a new function → Via Editor**.
2. Poné de nombre exactamente `entrada`.
3. Borrá el código de ejemplo, pegá todo `functions/entrada/index.ts` y tocá **Deploy function**.
4. Entrá a la función, buscá en sus detalles la opción de verificar el JWT (**Verify JWT**) y **desactivala**. El atajo no inicia sesión: se identifica con su token.

Si después actualizás la función, revisá que esa opción siga desactivada.

### Por línea de comandos (alternativa)

Con Node instalado, desde la carpeta que contiene `supabase/`:

```
npx supabase login
npx supabase functions deploy entrada --project-ref TU_PROYECTO --no-verify-jwt --use-api
```

`TU_PROYECTO` es la primera parte de la URL (`abcdefgh`).

### Probarla

En la app, abrí **Fuentes**, copiá la dirección de entrada y creá un token. Se muestra una sola vez. Si creás otro, el anterior deja de funcionar. Cada persona crea el suyo, y así la app sabe quién pagó.

```
curl -X POST "https://abcdefgh.supabase.co/functions/v1/entrada" \
  -H "x-token: TU_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"texto":"Pagaste $ 1.500 en Kiosco"}'
```

Tiene que responder `{"ok":true}`. En la próxima sincronización, el gasto aparece en la app como pendiente. Un cobro ("Recibiste $ 1.500 de Juan") queda directo como ingreso, si es claro. En el atajo va lo mismo: método POST, el encabezado `x-token` y un JSON con el campo `texto`.

Entran hasta 200 avisos por día por persona, y los textos de más de 2.000 letras se cortan.

## 7. Avisos en el teléfono (opcional)

Le avisan a cada uno cuando el otro carga un gasto compartido, cuando se pasan de un presupuesto compartido y cuando llega un aviso de pago o de cobro desde el atajo.

1. Si la base ya estaba instalada de antes, volvé a ejecutar `esquema.sql` entero (paso 2). No borra datos.
2. Generá las claves, con Node instalado, desde la carpeta que contiene `supabase/`:

   ```
   node supabase/claves-avisos.mjs
   ```

   Muestra dos líneas. La privada es secreta: no la pegues en la app ni en un chat. Las claves se generan **una sola vez**: si las cambiás, cada teléfono tiene que apagar y volver a activar los avisos.
3. En Supabase, abrí **Edge Functions → Secrets** y agregá tres:

   | Nombre | Valor |
   |---|---|
   | `VAPID_PUBLIC_KEY` | la primera línea, sin el nombre ni el `=` |
   | `VAPID_PRIVATE_KEY` | la segunda, igual |
   | `VAPID_CONTACTO` | `mailto:` y tu mail, por ejemplo `mailto:vos@ejemplo.com`. Lo ven Apple y Google, por si hay un problema con los envíos. |

4. Creá una función llamada exactamente `avisar`, con el código de `functions/avisar/index.ts`, igual que en el paso 6. **Desactivá Verify JWT**: la función controla por su cuenta quién la llama.
5. Si ya tenías la función `entrada`, reemplazá su código por el actual para que también avise.
6. En cada teléfono, abrí **Ajustes → Avisos en este teléfono**, tocá **Activar avisos** y mandate uno de prueba.

**En iPhone** hace falta iOS 16.4 o más nuevo y tener la app agregada a la pantalla de inicio: en Safari, **Compartir → Agregar a inicio**. Hay que activarlos con la app abierta desde ese ícono.

Por línea de comandos, el paso 4 es:

```
npx supabase functions deploy avisar --project-ref TU_PROYECTO --no-verify-jwt --use-api
```

Hasta 100 avisos por día para cada hogar.

## 8. Avisos de vencimientos y resumen del mes (opcional)

Avisa el día antes y el mismo día de cada vencimiento, a quien le toca pagar, y el día 1 que está listo el resumen del mes. Lo hace el servidor, a las 9 y a las 13 de Argentina, sin que nadie abra la app.

1. Tiene que andar el paso 7. Si la función `avisar` es de antes, reemplazá su código por el actual.
2. En `avisos-programados.sql`, cambiá `TU_PROYECTO` por la primera parte de la dirección de tu proyecto.
3. Ejecutalo entero en el SQL Editor. Activa `pg_cron` y `pg_net`, que vienen con Supabase, y crea una clave interna que no se muestra.

Para ver si corrió: `select status, start_time from cron.job_run_details order by start_time desc limit 5;`. Para apagarlo: `select cron.unschedule('gastos-avisos');`.

Los avisos de una tarjeta no dicen el monto, y no cuentan los gastos privados, porque el servidor no los tiene.

## 9. Cambiar y recuperar la contraseña

Sin mail de por medio. Creá una función llamada exactamente `cuenta`, con el código de `functions/cuenta/index.ts`, igual que en el paso 6, y **desactivá Verify JWT**. No lleva secretos propios.

```
npx supabase functions deploy cuenta --project-ref TU_PROYECTO --no-verify-jwt --use-api
```

- **Código de recuperación:** aparece al crear la cuenta, y se puede crear otro en **Ajustes → Compartir con tu pareja → Contraseña y acceso**. En la base queda solo su huella: si se pierde, no se puede volver a ver.
- **Con ayuda de la pareja:** desde su teléfono crea un código que sirve una vez durante 30 minutos. Le pide su propia contraseña, y a vos te llega un aviso. Cada uno puede apagar esta ayuda para su cuenta; volver a prenderla pide la contraseña.
- **Si perdiste un teléfono:** cambiá la contraseña. Cierra las otras sesiones y ese teléfono deja de recibir avisos. Creá también otro token en **Fuentes**: el del atajo no cambia solo.

Hay un límite de intentos por hora, y la respuesta es la misma si el mail no existe.

## 10. Leer la foto de un ticket (opcional, con costo)

La foto la lee Claude, de Anthropic. Hace falta una cuenta con crédito en <https://platform.claude.com>, aparte de cualquier plan de Claude.

1. Creá ahí una clave y, si podés, ponele un límite de gasto mensual.
2. En Supabase, **Edge Functions → Secrets**, agregá `ANTHROPIC_API_KEY` con esa clave. **No la pegues en la app ni en un chat.**
3. Creá la función `ticket` con el código de `functions/ticket/index.ts`, sin Verify JWT.

```
npx supabase functions deploy ticket --project-ref TU_PROYECTO --no-verify-jwt --use-api
```

Usa Claude Haiku 5.5. Con sus precios de diciembre de 2026 da alrededor de **US$ 0,001 por foto** (una estimación, no una medición). Si no lee bien, el secreto `TICKET_MODELO` permite elegir otro, por ejemplo `claude-sonnet-5-6`, que sale unas 16 veces más. Hay un tope de 30 fotos por día para cada hogar y de 100 para todo el proyecto.

La foto se achica en el teléfono, pasa por la función y no se guarda. Sin la clave, la app dice "Falta configurar la lectura de tickets" y todo lo demás anda igual.

## Si algo falla

| Qué ves | Qué hacer |
|---|---|
| "Le falta el esquema" | Repetí el paso 2, con el archivo entero. |
| "No acepta la clave" | Copiá de nuevo la clave pública del paso 4. Tiene que ser del mismo proyecto que la URL. |
| "Falta confirmar el mail" | La cuenta se creó antes del paso 3. Desactivá **Confirm email**, borrá esa cuenta en **Authentication → Users** y registrala de nuevo. |
| "El proyecto no acepta cuentas nuevas" | Activá **Allow new users to sign up**, registrate y volvé a desactivarlo. |
| "Ese código no sirve" | Pedí uno nuevo. Después de 10 códigos equivocados hay que esperar una hora. |
| "Tu cuenta ya está en un hogar" al usar un código | Los dos tocaron "Crear hogar". Mirá abajo. |
| La función responde 401 y menciona un JWT | Desactivá **Verify JWT** en esa función (pasos 6 y 7). |
| "Está en el paso 7 de LEEME.md" al activar avisos | Falta la función `avisar` o alguno de sus tres secretos. |
| El aviso de prueba no llega | Fijate que el teléfono no esté en modo Concentración o No molestar. Si sigue igual, apagá los avisos y activalos de nuevo. |
| La función responde "El token no es válido" | Creá un token nuevo en Fuentes y cambialo en el atajo. |
| La función responde 502 | Falta el paso 2, o el proyecto está en pausa. |
| Olvidaste la contraseña | Usá **Me olvidé la contraseña** (paso 9). Si no tenés código ni la ayuda de tu pareja: borrá la cuenta en **Authentication → Users**, registrate de nuevo y uníte con un código que genere tu pareja. Recuperás tu lugar. |

**Los dos crearon un hogar.** En el SQL Editor, ejecutá esto con el mail de quien se tiene que unir, y después usá el código:

```sql
delete from privado.miembros
where usuario = (select id from auth.users where email = 'mail@ejemplo.com');
```

Sus gastos siguen en su teléfono.

## Plan gratuito

Alcanza de sobra para dos personas. Eso sí: Supabase **pausa los proyectos gratuitos con poca actividad durante 7 días**. Si usan la app todos los días, no debería pasar.

Por si no la usan una semana, el repositorio trae `.github/workflows/latido.yml`: cada 3 días GitHub le hace una consulta mínima a la base, con la clave pública. Si tu proyecto es otro, cambiá ahí la dirección y la clave. Supabase no promete que con eso alcance, pero cuenta como actividad de la base.

**GitHub apaga las tareas programadas de un repositorio público después de 60 días sin cambios en él.** Avisa por mail. Se vuelve a prender en la pestaña **Actions**, eligiendo "Latido de Supabase" y **Enable workflow**.

Si se pausa, la app sigue andando en cada teléfono, pero no comparte ni recibe avisos. Los avisos que manden los atajos durante la pausa se pierden. Para reactivarlo, entrá a supabase.com, elegí el proyecto y tocá **Resume project**. Tenés hasta un año para hacerlo.

El plan gratuito no es una copia de seguridad: activá la copia automática en la app, o guardá una en un archivo cada tanto.

## Qué se guarda y quién lo ve

Los gastos quedan en tu proyecto de Supabase. Solo pueden leerlos las dos cuentas del hogar, y quien tenga acceso al panel del proyecto.

**Lo que marcás "Solo yo lo veo" nunca llega al servidor en forma legible.** Queda en ese teléfono y en sus copias de seguridad. La **copia automática** (Ajustes) sí lo sube, cifrado en el teléfono con una frase que solo sabés vos: ni tu pareja ni quien administra el proyecto la pueden abrir, y si te olvidás la frase, tampoco vos. Sin esa copia ni una en un archivo, si perdés el teléfono, se pierde. Si algo ya se había compartido y después lo marcás privado, se borra del otro teléfono, pero tu pareja pudo haberlo visto antes. Si el gasto entró por el atajo, su aviso pasó por el servidor: al marcarlo privado, ese aviso se vacía. Los avisos de pago que esperan en Para revisar los lee solo quien pagó, aunque quien tenga acceso al panel del proyecto también puede verlos.

Lo que se borra en la app queda vacío en la base, solo con su identificador, para que el otro teléfono también lo borre.
