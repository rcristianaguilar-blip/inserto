# Control de Stock de Insertos

Aplicacion web local para reemplazar el control manual de insertos en Excel. Permite consultar stock consolidado, registrar entradas y salidas, mantener historial trazable, importar datos desde Excel y revisar indicadores de inventario en dashboard.

## Estructura

- `index.html`: estructura de la aplicacion y las 5 secciones principales.
- `styles.css`: interfaz oscura industrial, responsive, tablas y formularios.
- `app.js`: logica de inventario, validaciones, persistencia, importacion, exportacion y dashboard.
- `supabase-config.js`: credenciales publicas del proyecto Supabase.
- `supabase-schema.sql`: script SQL para crear tablas y politicas en Supabase.
- `seed-data.js`: datos iniciales generados desde `CONTROL DE INSERTO.xlsx`.
- `tools/extract_excel_seed.py`: extractor para regenerar `seed-data.js` desde el Excel original.

## Ejecucion

1. Abra `index.html` en un navegador moderno.
2. Si Supabase esta configurado, los datos se guardan en la base compartida.
3. Si Supabase no esta configurado o no carga, la app usa `localStorage` como respaldo.
4. Para graficos, importacion XLSX y Supabase, el navegador debe poder cargar las librerias desde CDN.

## Configurar Supabase

1. Cree un proyecto en Supabase.
2. Abra `SQL Editor` en Supabase y ejecute todo el contenido de `supabase-schema.sql`.
3. En Supabase vaya a `Project Settings > API`.
4. Copie `Project URL` y `anon public key`.
5. Edite `supabase-config.js`:

```js
window.SUPABASE_CONFIG = {
  enabled: true,
  url: "https://su-proyecto.supabase.co",
  anonKey: "su-anon-public-key",
};
```

6. Abra `index.html` nuevamente. El indicador superior debe decir `Supabase conectado`.
7. Use la misma carpeta/configuracion en las demas computadoras, o publique estos archivos como sitio estatico.

Notas:

- La primera vez que Supabase este vacio, la app carga automaticamente los datos de `seed-data.js`.
- Los movimientos nuevos se guardan en `movimientos` y actualizan el stock en `insertos`.
- Si una computadora pierde conexion, la app guarda localmente y muestra una advertencia.

## Carga del Excel

1. Pulse `Importar Excel`.
2. Seleccione `CONTROL DE INSERTO.xlsx`.
3. Confirme la importacion.
4. En modo local, la app reemplaza el stock y el historial local con los datos de la primera hoja.
5. En modo Supabase, la app conserva movimientos ya registrados y agrega los movimientos historicos que no existan.

Reglas aplicadas:

- La hoja `STOCK` se convierte en stock consolidado actual.
- Las columnas mensuales se convierten en movimientos historicos tipo `Salida`.
- Los movimientos historicos usan dia 1 de cada mes.
- Los nuevos movimientos usan la fecha seleccionada por el usuario.

## Regenerar datos semilla

Ejecute desde la carpeta del proyecto:

```powershell
& 'C:\Users\MI PC\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' '.\tools\extract_excel_seed.py' 'C:\Users\MI PC\OneDrive\Desktop\CONTROL DE INSERTO.xlsx'
```

## Mejoras futuras recomendadas

- Agregar login de Supabase Auth, roles y autorizacion para ajustes especiales de stock.
- Registrar centro de costo, maquina, orden de produccion y responsable por movimiento.
- Configurar stock minimo por subfamilia o criticidad del inserto.
- Agregar respaldo automatico y exportacion programada del historial.
