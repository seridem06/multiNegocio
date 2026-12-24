# multiNegocio

Aplicación web para llevar varios negocios en un solo lugar. Cada negocio define sus propios campos y la app genera el formulario, la tabla, los cálculos y los totales.

## Funciones

- Cuentas con correo y contraseña (Firebase Authentication); cada usuario ve solo sus datos.
- Plantillas de Ventas, Inventario y Choferes, o negocio desde cero. Los campos se pueden editar después.
- Tipos de campo: texto, número, lista, fecha, calculado (× + − ÷), edad y estado de licencia.
- Registros: crear, editar, borrar con «Deshacer», buscar y ordenar.
- Importar desde Excel (copiar y pegar), CSV o JSON, con revisión previa. Exportar a CSV.
- Modo demo sin cuenta: los datos quedan solo en el navegador.

## Estructura

```
frontend/
├── index.html            # Estructura
├── styles.css            # Estilos
├── app.js                # Interfaz
├── logic.js              # Cálculos, validación, importar y exportar
├── store-firebase.js     # Datos en Firestore
├── store-demo.js         # Datos de ejemplo
├── auth.js               # Sesión
└── firebase-config.js    # Configuración del proyecto Firebase
firestore.rules           # Reglas de seguridad
tests/logic.test.mjs      # Pruebas
backend/                  # API Flask + SQLite anterior; la web actual NO la usa
```

## Ejecutar en local

```bash
cd frontend
python -m http.server 8080
```

Abre http://localhost:8080. No funciona abriendo `index.html` con doble clic, porque usa módulos de JavaScript.

## Pruebas

```bash
node --test tests/logic.test.mjs
```

## Reglas de Firestore

Publica el contenido de `firestore.rules` en Firebase Console → Firestore Database → Reglas. Sin ellas, los datos pueden quedar abiertos o la app puede recibir «permiso denegado».

## Desplegar en Vercel

`vercel.json` publica la carpeta `frontend`. En Vercel, *Root Directory* debe ser la raíz del repositorio. Agrega tu dominio en Firebase Console → Authentication → Settings → Authorized domains si más adelante usas inicio de sesión con proveedores externos.
