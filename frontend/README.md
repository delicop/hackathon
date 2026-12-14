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
| `npm test` | Pruebas de los tiempos, la búsqueda, los textos, los momentos y las órdenes de voz |

## Variables de entorno

Se leen al compilar: si cambian en Amplify, hay que volver a desplegar.

| Variable | Valor |
|---|---|
| `VITE_USAR_PRUEBAS` | `true` usa los JSON de `src/api/pruebas/`; `false` llama a la API |
| `VITE_API_URL` | URL base de la API |
| `VITE_VIDEO_PRUEBAS` | Opcional, solo en desarrollo: dónde está `tramo.mp4` en su equipo (ver `.env.example`) |

Con datos de prueba aparece la etiqueta "Datos de prueba" en la cabecera. El video no está en el
repositorio: para verlo sin la variable, suba `tramo.mp4` desde la pantalla "Subir audiencia"; no
sale de su navegador. La voz y el informe solo funcionan con el servidor.

## Conectar con el servidor

En `.env.local`, con la dirección de AWS o, si enciende el backend en su equipo (ver
[`../README.md`](../README.md)), con `http://localhost:8000`:

```
VITE_USAR_PRUEBAS=false
VITE_API_URL=<dirección de la API>
```

## Pantallas

| Dirección | Qué es |
|---|---|
| `#/` | Qué hace el sistema y cómo se usa |
| `#/audiencias` | Lista de audiencias |
| `#/guia/{seccion}` | Guía de uso, una sección por página. `seccion` es opcional |
| `#/subir` | Subir el video y los PDF |
| `#/audiencias/{id}/{ventana}` | La audiencia: el video fijo y una ventana a la vez |

Las ventanas son `linea`, `resumen`, `diferencias`, `momentos`, `preguntar`, `transcripcion` y `notas`.
Desde 1200 píxeles de ancho, la transcripción y el chat quedan fijos en sus propias columnas.
Todas quedan montadas, para no perder el chat ni la búsqueda al cambiar. El informe se descarga desde la
cabecera.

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
  componentes/       el reproductor, cada ventana de la audiencia y las piezas que comparten
  voz/               la conversación por voz
  utilidades/        tiempos, búsqueda, rutas, carga de datos y textos de la pantalla
  index.css          todos los estilos; los colores están al comienzo
```

- El área del caso y las preguntas sugeridas vienen de la ruta 10 (`enfoque`). Si falla, el chat usa las
  generales de `src/utilidades/textos.js`.
- Las lecturas se repiten una vez si el fallo parece pasajero. Las preguntas, las notas y la voz, no.
- El micrófono se enciende solo con "Hablar" y se apaga con "Terminar", al cambiar de ventana o al cerrar
  la página. Mientras el video suena no escucha.

## Despliegue

Amplify Hosting conectado al repositorio, como monorepo con raíz `frontend` (ver `../amplify.yml`).
