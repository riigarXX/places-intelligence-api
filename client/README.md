# Prospect Radar

Aplicación web para **encontrar futuros clientes** entre los negocios locales de una zona. Muestra sobre un mapa los negocios que devuelve la [Places Intelligence API](../README.md), que está en la raíz de este repositorio, puntúa cuáles son mejor oportunidad comercial y permite hacerles seguimiento.

Vue 3 · TypeScript · Vite · MapLibre GL JS · Vitest. Mapa base de [OpenFreeMap](https://openfreemap.org/), sin claves de API.

## Puesta en marcha

Requisitos: **Node.js 22.18 o superior** (probado con Node 24) y npm.

### 1. Arrancar la API

En la raíz del repositorio:

```bash
npm install
npm run data:download -- espana   # solo la primera vez
npm run dev                       # http://localhost:3000
```

La API debe admitir `bbox`, `lat`/`lng`, `address` y `radius` en `/api/v1/national`. Si el servidor ya estaba arrancado con una versión anterior, reinícialo; si no, fallará al mover el mapa o al buscar.

### 2. Arrancar la aplicación

En la carpeta `client`:

```bash
npm install
npm run dev                       # http://localhost:5173
```

El servidor de desarrollo reenvía `/api` y `/health` a `http://localhost:3000`. Para usar otra dirección, copia `.env.example` a `.env` y cambia `API_PROXY_TARGET`.

## Funciones

La pestaña «Empresas» muestra, sobre el mapa y en una lista, las empresas de la zona que estés mirando (`GET /api/v1/national`, hasta 300 por petición).

### Qué zona se muestra

- **Toda España**: al abrir la aplicación, las 300 empresas principales del país con el mapa encuadrado en la península y Baleares.
- **Zona visible**: al acercar, alejar o desplazar el mapa se piden las empresas de lo que se ve, 0,6 s después de que se detenga. Si alejas hasta que cabe toda la península, vuelven las 300 nacionales. Solo cuentan los movimientos hechos por ti: seleccionar una empresa, encuadrar una búsqueda o redimensionar la ventana no recargan nada.
- **Alrededor de un punto**, con un **radio** de 50 m a 5 km: escribe una calle o dirección y pulsa «Buscar empresas» (no se busca mientras escribes), usa «Usar mi ubicación», o pulsa «Elegir en el mapa» y haz clic donde quieras. El punto marcado se puede arrastrar. Sin dirección ni punto, «Buscar empresas» usa el centro del mapa. Si después mueves el mapa, se pasa a la zona visible.
- El botón **Toda España**, junto al filtro de categoría, vuelve al listado nacional desde cualquier otra zona.

Mientras llega una zona nueva siguen a la vista los datos anteriores. Una zona que no se ha consultado antes puede tardar unos segundos por las consultas DNS, y la primera carga nacional, hasta un minuto. Si alguna empresa aparece «Sin comprobar», suele completarse al repetir la búsqueda. La API limita las peticiones por minuto: si se supera, la aplicación espera y pide entonces la última zona.

### Lista y mapa

- Cada empresa muestra la ficha completa: puesto, nombre, categoría, dirección, provincia, teléfono, email, web, redes sociales y ciberseguridad. El contador indica cuántas se muestran del total de España, de la zona visible o del entorno de la dirección.
- El apartado **Ciberseguridad** muestra los proveedores detectados y su tipo (Correo seguro, Protección web o Monitorización DMARC), con la evidencia al pasar el ratón. «No detectado» significa que la comprobación no ha encontrado ninguno, no que la empresa carezca de protección; «No se pudo comprobar», que no hay resultado.
- En el mapa, el color de cada marcador indica la ciberseguridad: azul **Detectado**, naranja **No detectado** y gris hueco **Sin comprobar**. La leyenda «Ciberseguridad (según DNS)» cuenta las empresas visibles (tras el filtro de texto) en cada estado, y la ficha emergente muestra la provincia y los proveedores. Los leads guardados aparecen cuadrados con contorno violeta. La selección está sincronizada entre mapa y lista.
- El filtro por **categoría** vuelve a pedir la zona actual a la API; el filtro de **texto** (nombre, dirección, provincia, categoría o proveedor de ciberseguridad) actúa solo sobre lo ya recibido.
- **Exportación a CSV** de las empresas visibles, con provincia, ciberseguridad y una columna por red social.

Si la API no tiene datos nacionales, la aplicación indica el comando para descargarlos.

### Puntuación de oportunidad

Cada lead recibe una **puntuación de 0 a 100**, visible en «Mis leads» y en su ficha del mapa:

| Señal | Puntos |
|---|---|
| Sin web registrada (se le puede vender web o presencia digital) | 50 |
| Tiene teléfono | 20 |
| Tiene email | 15 |
| Cercanía, proporcional al radio buscado (solo leads guardados con la antigua búsqueda cercana, que tienen distancia) | 0-15 |

Nivel **alto** desde 70, **medio** desde 40 y **bajo** por debajo. «Sin web» significa que la fuente de datos no tiene ninguna registrada: conviene comprobarlo antes de contactar.

### Seguimiento de leads

- Guarda negocios como leads con estado **Nuevo, Contactado, Interesado, Cliente o Descartado** y notas libres.
- Vista «Mis leads» con recuento por estado; en ella el mapa muestra tus leads, coloreados por oportunidad. Los leads guardados se distinguen también en la lista de empresas.
- La provincia, las redes sociales y la ciberseguridad no se guardan con el lead.
- **Exportación a CSV** (leads, o las empresas visibles), lista para Excel: UTF-8 con BOM, separador `;` y protección contra inyección de fórmulas. Por esa protección, los textos que empiezan por `=`, `+`, `-` o `@` (como los teléfonos con prefijo) llevan un apóstrofo delante.

Los leads se guardan **solo en el navegador** (`localStorage`): no se sincronizan entre equipos y se pierden si borras los datos del sitio. Exporta a CSV para tener copia.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo. |
| `npm run build` | Comprueba los tipos y compila a `dist/`. |
| `npm run preview` | Sirve la versión compilada, con el mismo reenvío a la API. |
| `npm start` | Servidor de producción: sirve `dist/` y reenvía a la API con la clave. |
| `npm test` | Tests unitarios. |
| `npm run typecheck` | Solo la comprobación de tipos. |

## Producción

**La web es pública y la API, privada.** El servidor de `server/` (Node, sin dependencias) sirve `dist/` y reenvía las peticiones a la API añadiendo la cabecera `X-API-Key`. La clave vive solo en el servidor: no está en el código compilado ni llega al navegador.

- Solo reenvía `GET /api/v1/national`, `GET /api/v1/categories` y `GET /health`. El resto de `/api` responde `404`.
- No reenvía ninguna cabecera del navegador, tampoco un `X-API-Key` suyo.
- Limita las peticiones a `/api` por IP del visitante.
- Espera hasta 90 s a la API, para tolerar su arranque en frío, y conserva su código de estado y `Retry-After`.
- `GET /healthz` comprueba la web sin llamar a la API.

Al ser la web pública, cualquiera puede consultar esas tres rutas a través de ella, dentro del límite por IP. La clave protege el resto de la API y se puede revocar sin tocar el código.

| Variable | Por defecto | Descripción |
|---|---|---|
| `API_URL` | obligatoria | URL de la API, con `https://` en Internet. |
| `API_KEY` | obligatoria | Una de las claves de `API_KEYS` de la API (solo una). |
| `PORT` | `8080` | Puerto HTTP. Render lo asigna solo. |
| `RATE_LIMIT_MAX` | `60` | Peticiones a `/api` por visitante y ventana. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Ventana del límite. |
| `TRUST_PROXY_HOPS` | `0` | Proxies delante de la web. Con `0` se ignora `X-Forwarded-For`. |
| `UPSTREAM_TIMEOUT_MS` | `90000` | Tiempo máximo de espera a la API. |

El servidor lee estas variables del entorno, no de `.env`. Para probarlo en local, con la API arrancada con `API_KEYS`:

```bash
npm run build
API_URL=http://localhost:3000 API_KEY=la-clave-de-la-api npm start   # http://localhost:8080
```

```powershell
npm run build
$env:API_URL = "http://localhost:3000"; $env:API_KEY = "la-clave-de-la-api"; npm start
```

Con Docker, desde esta carpeta:

```bash
docker build -t prospect-radar .
docker run --rm -p 8080:8080 -e API_URL=https://tu-api.onrender.com -e API_KEY=la-clave-de-la-api prospect-radar
```

## Despliegue en Render

La web es un segundo servicio, `prospect-radar`, junto a la [API](../README.md#despliegue-en-render). Antes de empezar, sube los cambios del repositorio y ten a mano, del servicio de la API:

- su URL (p. ej. `https://places-intelligence-api.onrender.com`);
- el valor de `API_KEYS`, en su pestaña **Environment**. Si contiene varias claves separadas por comas, usa solo una.

### 1. Ampliar el límite de la API

La API admite 60 peticiones por minuto **por IP**, y todas las de la web le llegan desde la IP del servidor web: sin cambiarlo, todos los visitantes compartirían esas 60.

En el servicio de la API: **Environment > Add Environment Variable**, `RATE_LIMIT_MAX` = `600`, y **Save Changes** (se vuelve a desplegar). Cada visitante sigue limitado a 60 por la web. Si esperas más de unos 10 visitantes muy activos a la vez, súbelo más.

### 2a. Crear el servicio con el Blueprint

Úsalo si la API ya se creó con el Blueprint, o si vas a crear los dos servicios desde cero. Si creaste la API **a mano**, usa la opción 2b: un Blueprint nuevo crearía una segunda API.

- **Ya tienes el Blueprint:** en el [panel de Render](https://dashboard.render.com/), abre **Blueprints**, entra en el tuyo y pulsa **Manual Sync** (si no se ha sincronizado solo). Aparece el servicio `prospect-radar`. Render no pide las variables marcadas con `sync: false` al actualizar un Blueprint: abre `prospect-radar` > **Environment**, añade `API_URL` y `API_KEY`, y pulsa **Save Changes**. El primer despliegue puede fallar por no tenerlas; se arregla con este paso (si no se relanza solo, **Manual Deploy > Deploy latest commit**).
- **Desde cero:** **New > Blueprint**, conecta el repositorio y, cuando pida `API_URL` y `API_KEY`, escribe `https://places-intelligence-api.onrender.com` y `pendiente`. Cuando se haya creado la API, copia su URL real y su clave en el **Environment** de `prospect-radar` y guarda.

### 2b. Crear el servicio a mano

1. **New > Web Service** y conecta el repositorio.
2. Rellena:

   | Campo | Valor |
   |---|---|
   | Name | `prospect-radar` |
   | Language | **Docker** |
   | Branch | `main` |
   | Region | Frankfurt |
   | Root Directory | `client` |
   | Dockerfile Path | el valor por defecto (el `Dockerfile` de `client`) |
   | Instance Type | Free |

3. En **Environment Variables**, añade:

   | Variable | Valor |
   |---|---|
   | `API_URL` | La URL de la API |
   | `API_KEY` | La clave de la API |
   | `TRUST_PROXY_HOPS` | `1` |
   | `RATE_LIMIT_MAX` | `60` |

4. En **Advanced**, pon **Health Check Path** = `/healthz`.
5. Pulsa **Deploy Web Service**.

No definas `PORT`.

### 3. Comprobar

1. `https://<tu-web>.onrender.com/healthz` responde `{"status":"ok"}`.
2. `https://<tu-web>.onrender.com/health` muestra el estado de la API (`"provider":"overture"`).
3. Abre la web: deben aparecer el mapa y las empresas.

Si las empresas no cargan, mira **Logs** en `prospect-radar`: el servidor avisa si la API rechaza la clave (`API_KEY`), si redirige (`API_URL`) o si aplica su límite (paso 1).

### 4. Ajustar la IP del visitante

Justo después de desplegar, abre la web desde tu navegador y busca en los logs:

```text
Primera petición con X-Forwarded-For: 3 entradas (TRUST_PROXY_HOPS=1).
```

Pon en `TRUST_PROXY_HOPS` el número de entradas que indique. Si es menor, varios visitantes se contarán como uno (la IP de un proxy de Render) y verán antes el límite. No pongas un número mayor: permitiría saltarse el límite falseando la cabecera.

### Plan gratuito

Los dos servicios se suspenden tras 15 minutos sin tráfico y comparten las horas gratuitas mensuales. La primera visita puede tardar alrededor de un minuto en abrir la web y otro en recibir datos, mientras arranca la API; el indicador muestra «API sin conexión» hasta entonces. Si una búsqueda falla en ese rato, repítela.

## Estructura

```text
server/           servidor de producción: estáticos, reenvío a la API y límite de peticiones
src/
  api/            cliente HTTP y validación de respuestas
  domain/         lógica pura: zonas del mapa, puntuación, leads, CSV, enlaces seguros, geometría
  composables/    estado de Vue: empresas, leads, categorías, estado de la API
  components/     interfaz
  config/         mapa base y colores
  styles/         estilos (punto de entrada: index.css)
tests/            tests unitarios
```

- **Mapa base** (claro u oscuro) y colores del círculo: `src/config/map.ts`.
- **Colores de marcadores** y estados: `src/config/tiers.ts`.

## Datos, atribución y privacidad

La atribución que devuelve la API (`meta.attribution`) se muestra siempre al pie, junto con la del mapa base: es obligatoria por la licencia de los datos y no debe quitarse. Antes de contactar con un negocio, ten en cuenta la normativa de protección de datos y de comunicaciones comerciales que te aplique.
