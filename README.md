# Cube in Store QA

Aplicación web interna para registrar y revisar pruebas de nuevas versiones de Cube in Store.

## Funciones previstas

- Versiones probadas y resumen por estado.
- Casos editables por áreas: artículos, clientes, pedidos, recepción, casillas, entrega y cifras.
- Las 53 pruebas del catálogo ampliado incluyen pasos y resultados esperados orientativos, editables y pendientes de validar con el funcionamiento real de Cube in Store. En catálogos ya guardados se completan una sola vez los campos vacíos de las pruebas reconocidas, sin sobrescribir textos existentes ni modificar pruebas eliminadas. Las operaciones de cobro, contratos, caja o stock deben comprobarse con datos ficticios en un entorno de pruebas autorizado.
- Marca las pruebas básicas en el catálogo para incluirlas automáticamente en las versiones nuevas. Cambiar esta selección no añade ni elimina pruebas de versiones ya creadas.
- Desde cada versión puedes añadir pruebas existentes del catálogo o crear una nueva, que también quedará guardada en el catálogo para reutilizarla. Una prueba nueva puede marcarse como básica para futuras versiones.
- Las pruebas pueden tener subpruebas, también anidadas en varios niveles. Se crean desde el catálogo o al crear una prueba en una versión, y se pueden añadir subpruebas a grupos existentes desde el catálogo.
- El catálogo organiza las subpruebas en desplegables. El buscador encuentra pruebas por código, nombre, área, pasos o resultado esperado y abre sus grupos para mostrar las coincidencias.
- Al seleccionar una prueba principal o un grupo en una versión, se añaden sus subpruebas pendientes dentro de ella, sin duplicar ni modificar las ya registradas. Cada prueba tiene su propio estado; una subprueba seleccionada por separado aparece de forma independiente mientras no se añada su prueba principal. Una prueba principal marcada como básica incorpora también sus subpruebas en las versiones nuevas.
- El checklist de cada versión y sus subpruebas se abren mediante desplegables. El estado calculado es «OK» si todas las pruebas son correctas, «No OK» si hay fallos o bloqueos, «Pendiente» si quedan pruebas pendientes sin fallos y «Sin pruebas» si está vacío. El estado manual de la versión se mantiene independiente.
- En versiones puedes buscar por número, fecha o novedades y filtrar por el estado manual: «En curso», «Validada» o «Con incidencias».
- Se pueden borrar versiones o pruebas de una versión con confirmación; al borrar una prueba principal se eliminan también sus subpruebas de esa versión. Estas operaciones eliminan sus resultados y no se pueden deshacer.
- Al borrar del catálogo una prueba o grupo se conservan sus resultados históricos y se pueden recuperar sus pruebas y subpruebas durante 30 días desde «Pruebas eliminadas». Pasado el plazo dejan de ser recuperables; los datos necesarios para mostrar resultados históricos se conservan.
- Ejecuciones asociadas a versión, tienda y persona que prueba.
- Incidencias y mejoras con seguimiento.
- Flujo operativo: recepción -> casilla asignada -> localización -> entrega.

## Datos

La primera versión utiliza datos locales de demostración mediante `localStorage`. La hoja [Cube in Store QA - Database](https://docs.google.com/spreadsheets/d/1Qg-5yhGcQo9aquzES0EhXV20yRBpW6w_a8DuKSZRM1E/edit) ya está asociada como referencia en `src/services/sheetsAdapter.ts`. La sincronización se realizará mediante un endpoint aprobado, sin secretos en el frontend.

## Desarrollo

```sh
npm install
npm run dev
```

## Google Sheets

La hoja asociada usa las pestañas `versions`, `test_cases`, `executions` e `incidents`. `apps-script/Code.gs` contiene el endpoint de sincronización con las columnas esperadas.

Para activarlo:

1. Crear o abrir el proyecto de Apps Script vinculado a `Cube in Store QA - Database`.
2. Copiar `apps-script/Code.gs`.
3. Implementar como aplicación web, ejecutando como el propietario y limitando el acceso al público interno autorizado.
4. Pegar la URL terminada en `/exec` en **Configuración → Integraciones**.

El frontend envía únicamente los datos de QA; no almacena tokens ni secretos. Hasta que se active el endpoint, los datos continúan en `localStorage`.
