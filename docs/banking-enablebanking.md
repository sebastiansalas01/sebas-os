# Wise Personal por Enable Banking · solo lectura

## Estado

Código en `server/banking/`, probado con un Enable Banking simulado y datos de prueba inventados. No hay conexión real todavía. La aplicación de Enable Banking aún no está registrada, y no hay sesión ni movimientos reales. La PWA de GitHub Pages no toca nada de esto: el servicio corre solo en el Mac, en `127.0.0.1`.

- Solo lectura: el cliente solo conoce `/application`, `/aspsps`, `/auth`, `/sessions` y `/accounts/{uid}/details|balances|transactions`. Los pagos no están implementados y cualquier otra ruta se rechaza antes de salir.
- La autorización pide `balances` y `transactions`, con `psu_type: personal`.
- Producción restringida: con "Activate by linking accounts", la aplicación solo puede leer las cuentas que vinculó su dueño. Enable Banking quita las demás.
- La sincronización automática y el panel de presupuesto no están implementados. Quedan bloqueados (`autoSync: false`, `readyForAutoSync: false`) hasta verificar movimientos y reembolsos en EUR, USD y GBP.

## Archivos fuera del repositorio

| Qué | Dónde | Permisos |
|---|---|---|
| Clave privada RSA de 4096 bits | `~/.config/sebas-os/enablebanking/private.pem` | 0600, directorio 0700, excluido de Time Machine |
| Certificado público (para subir) | `~/.config/sebas-os/enablebanking/public.crt` | 0644 |
| Configuración (`appId`, `redirectUrl`, `country`) | `~/.config/sebas-os/enablebanking/config.json` | 0600 |
| Sesiones y movimientos | `~/.local/share/sebas-os/banking/state.json` | 0600, directorio 0700 |

Ninguna de estas rutas está sincronizada con iCloud. El código se niega a guardar la clave o los datos dentro del repositorio, y a usar una clave legible por otros usuarios.

## Registro en Enable Banking (Control Panel)

1. Entra en https://enablebanking.com/cp/applications. Se entra con un enlace por correo.
2. Registra una aplicación nueva con `Environment = Production`.
3. Elige darle tu propia clave pública y sube `public.crt`. No uses la opción de generar la clave en el navegador.
4. En la URL de redirección pon `https://sebastiansalas01.github.io/sebas-os/banking-callback.html`. Es una página estática de GitHub Pages, con certificado válido. Solo acepta `code`, `state` y `error` con un formato estricto, borra la consulta de la barra de direcciones y pasa la respuesta a `http://localhost:8790/callback`, donde el Mac la canjea con su clave privada. El navegador trata `http://localhost` como contexto seguro, así que no aparece ningún aviso. La página no guarda ni envía nada a otro sitio, y el `code` no sirve sin la clave del Mac.

   Comprobado el 27-11-2026: Enable Banking rechaza `http://` ("unsupported scheme"). Con `https://localhost` y un certificado propio, Chrome muestra «La conexión no es segura» porque nadie de confianza firmó ese certificado. Por eso no se usa: no hay que ignorar avisos ni instalar certificados en el llavero.
5. Copia el `app_id` que devuelve el registro en `appId` del `config.json`.
6. Pulsa **Activate by linking accounts** y aprueba en Wise el acceso de solo lectura a tus cuentas.

## Después de autorizar

```bash
node server/banking/cli.mjs check          # la app responde y está activa
node server/banking/cli.mjs aspsps GB      # confirma el nombre y país de Wise
node server/banking/cli.mjs serve          # http://localhost:8790 → Conectar Wise
node server/banking/cli.mjs sync --days 90 # descarga manual
node server/banking/cli.mjs verify         # tabla EUR/USD/GBP sin importes
```

`verify` muestra cuentas, número de movimientos, cargos, abonos, pendientes, posibles reembolsos y el rango de fechas de cada divisa. No muestra importes, contrapartes ni identificadores. Los reembolsos se detectan por el texto del abono (refund, reembolso, devolución, reversal, chargeback). Antes de activar nada automático hay que confirmarlos a mano contra la app de Wise.

`node server/banking/cli.mjs revoke` cierra las sesiones en Enable Banking. Retirar el permiso en Wise es un paso aparte.

## Pruebas

`tests/banking.test.cjs` cubre también la página de retorno: que solo deje pasar parámetros válidos, que vaya a un destino fijo y que su CSP cubra el script. Además cubre:

- El JWT: firma RS256 verificada con la clave pública, `kid`, `iss`, `aud` y tope de 24 horas.
- El bloqueo de pagos.
- El flujo completo de autorización y callback, con su `state` de un solo uso y el error del banco.
- La paginación, incluida una página vacía.
- Los movimientos sin duplicados y los reembolsos en las tres divisas.
- Los permisos 0600/0700.
- Que el servidor HTTP solo atienda a `localhost` y que escape lo que muestra.

`node server/banking/cli.mjs serve --mock` levanta el servicio con el banco simulado, para probar el flujo en el navegador.

## Sin verificar

- El nombre exacto de Wise en Enable Banking y sus países.
- Si Wise muestra cada divisa como una cuenta aparte.
- Cuántos días de historial da Wise.

## Bloqueo del retorno (27-11-2026)

La página de retorno en GitHub Pages queda **sin publicar**. Enable Banking devuelve `code` y `state` en la consulta de la URL, y el servidor de GitHub recibiría esos parámetros en su petición antes de que el JavaScript limpie la barra. La configuración local volvió a `https://localhost:8790/callback`, para que ningún flujo mande el código a un hosting público por error.

Lo que se comprobó:

- **Enable Banking rechaza `http://`**: el panel respondió «uses unsupported scheme» con `http://localhost`, así que el bucle local por http no sirve.
- **`https://localhost` sí se acepta**, pero con un certificado propio Chrome avisa «La conexión no es segura».
- **Los esquemas propios** (`sebasos://`) no figuran en la documentación, y por el error anterior probablemente también se rechazan. No se probaron.
- **No hay `response_mode` ni fragmento**: la documentación solo describe el código en la consulta.
- **No hay webhook de autorización AIS**: el único webhook es el de estado de pagos.
- **Los widgets no evitan la redirección**: el resultado sigue llegando por la redirección con `?code=`.
- **Canjear el código exige el JWT firmado** con la clave privada. El código caduca, aunque la documentación no dice en cuánto tiempo.

Salidas posibles para un retorno directo al Mac sin avisos:

1. **Un dominio propio que apunte a `127.0.0.1`**, por ejemplo `banca.<dominio>`, con un certificado público válido sacado de Let's Encrypt con el reto DNS-01. El navegador va directo al Mac por https sin avisos, y ningún hosting recibe el código: solo se resuelve el DNS. No toca el llavero del sistema. Hace falta un dominio y acceso a su DNS.
2. **Un certificado local de confianza (mkcert)**. Agrega una autoridad raíz al llavero, lo que cambia la confianza del sistema. Por eso se descarta.
3. **Preguntar a Enable Banking** (support.api@enablebanking.com) si aceptan `http://127.0.0.1` o un esquema propio para producción restringida.

## Retorno por dominio propio (14-12-2026)

Se eligió la salida 1. El retorno es `https://banca.inessevilla.com:8790/callback`:

- **DNS (Cloudflare, cuenta personal)**: `banca.inessevilla.com` es un registro A → `127.0.0.1`, solo DNS, sin proxy. Desde fuera no lleva a ningún sitio y ningún hosting recibe el `code`.
- **Certificado**: Let's Encrypt con reto DNS-01, hecho con certbot `--manual` (sin token de Cloudflare). Está en `~/.config/sebas-os/enablebanking/letsencrypt/live/banca.inessevilla.com/` y caduca el 14-03-2027. Para renovarlo hay que repetir el reto: certbot deja el valor en `acme/txt-pendiente`, se pone como TXT `_acme-challenge.banca` en Cloudflare y se crea `acme/listo`.
- **config.json**: `redirectUrl`, `tlsKey`, `tlsCert` apuntan ahí y `country` es `ES` (Enable Banking lista Wise en España, no en GB).
- **Código**: el servicio escucha por https cuando el retorno es https en su puerto, y acepta el `Host` del subdominio además de `localhost` (sigue protegido contra DNS rebinding para cualquier otro nombre).
- **Enable Banking**: la URL se añadió a las de retorno de la app. Siguen también `https://localhost:8790/callback` y la de GitHub Pages.
