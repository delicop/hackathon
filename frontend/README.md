# Frontend — Audiencia al Minuto

React + Vite. Consume exactamente [`../CONTRATO_API.md`](../CONTRATO_API.md).

## Correr en local

```
npm install
cp .env.example .env.local   # ajustar valores
npm run dev
```

| Comando | Para qué |
|---|---|
| `npm run dev` | Desarrollo |
| `npm run build` | Compilar a `dist/` |
| `npm run lint` | Revisar el código |
| `npm test` | Pruebas de los tiempos y de la búsqueda |

## Variables de entorno

Se leen al compilar: si cambian en Amplify, hay que volver a desplegar.

| Variable | Valor |
|---|---|
| `VITE_USAR_PRUEBAS` | `true` usa los JSON de `src/api/pruebas/`; `false` llama a la API |
| `VITE_API_URL` | URL base de la API |
| `VITE_VIDEO_PRUEBAS` | Opcional, solo en desarrollo: dónde está `tramo.mp4` en su equipo (ver `.env.example`) |

Con datos de prueba aparece la etiqueta "Datos de prueba" en la cabecera. El video no está en el
repositorio: para verlo sin la variable, suba `tramo.mp4` desde la pantalla "Subir audiencia"; no
sale de su navegador.

## Conectar con el backend local

Encienda el backend como explica [`../docs/ESTADO.md`](../docs/ESTADO.md) y ponga en `.env.local`:

```
VITE_USAR_PRUEBAS=false
VITE_API_URL=http://localhost:8000
```

## Pantallas

| Dirección | Qué es |
|---|---|
| `#/` | Qué hace el sistema, cómo se usa y su alcance |
| `#/audiencias` | Lista de audiencias |
| `#/guia/{seccion}` | Guía de uso. `seccion` es opcional |
| `#/subir` | Subir el video y los PDF |
| `#/audiencias/{id}/{pestana}` | La audiencia. `pestana`: `linea`, `diferencias`, `preguntar` o `transcripcion` |

Mientras la audiencia se analiza, esa misma dirección muestra el avance y se actualiza sola.

En la barra del video cada marca es un hecho y cada rombo, una diferencia a revisar. El filtro de la
línea de tiempo también decide qué marcas se ven y por cuáles pasan "Hecho anterior" y "Hecho
siguiente".

## Carpetas

```
src/
  api/cliente.js     una función por cada ruta del contrato
  api/pruebas/       la API imitada en memoria
  pantallas/         Inicio, Audiencias, Guia, Subir y Audiencia
  componentes/       reproductor y su regla, línea de tiempo, diferencias, chat y transcripción
  utilidades/        tiempos, búsqueda, rutas, carga de datos y textos de la pantalla
  index.css          todos los estilos; los colores están al comienzo
```

El área del caso y las preguntas sugeridas vienen de la ruta 10 (`enfoque`). Si falla, el chat usa las
generales de `src/utilidades/textos.js`.

Las marcas y los tipos se explican una sola vez, en `componentes/Leyenda.jsx`; la guía y la ayuda de la
audiencia la comparten.

## Despliegue

Amplify Hosting conectado al repositorio, como monorepo con raíz `frontend` (ver `../amplify.yml`).
