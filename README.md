# Control de cuotas

Aplicación para la tesorería de una junta de vecinos. Tesorería accede con
usuarios de Supabase Auth autorizados; los vecinos consultan con su RUT y una
clave común. Los datos se guardan en tablas privadas y se accede a ellos mediante
las funciones correspondientes.

## Instalación inicial

1. En Supabase, abre **SQL Editor**, copia y ejecuta `supabase/cuotas.sql` una
   sola vez. Es una instalación nueva: no borra ni importa la tabla de prueba
   `tbl_personas`.
2. En **Authentication > Users**, crea un usuario con correo y contraseña
   para cada persona de tesorería. Desactiva el registro público de usuarios
   en la configuración de autenticación.
3. En **SQL Editor**, autoriza cada usuario cambiando el correo en la siguiente
   consulta. La respuesta debe indicar una fila insertada; si indica cero,
   comprueba que el correo y el usuario existen.

   ```sql
   insert into cuotas_privado.autorizados (usuario_id)
   select id from auth.users where email = 'correo@ejemplo.cl'
   on conflict do nothing;
   ```

4. Después de `portal_vecinos.sql`, ejecuta `supabase/editar_vecinos.sql` para
   habilitar la modificación de vecinos. También se debe ejecutar una vez en
   instalaciones existentes; no elimina datos.
5. Ejecuta `supabase/historial_vecino.sql` para habilitar el historial completo
   de pagos por vecino. También se debe ejecutar en instalaciones existentes.
6. Ejecuta `supabase/validar_rut.sql` para validar el RUT al guardar o cambiar
   vecinos. Luego ejecuta `supabase/formato_rut.sql` para estandarizar los RUT
   válidos como `12.345.678-5` y exigir ese formato en futuras altas y cambios.
   Los RUT inválidos quedan intactos; si la normalización detecta identidades
   duplicadas, la operación se revierte. En instalaciones existentes, actualiza
   también `portal_vecinos.sql` para permitir consultar RUT válidos más cortos.
7. Ejecuta `supabase/comprobante.sql` para exigir el número de comprobante en
   cada pago nuevo; luego vuelve a ejecutar `historial_vecino.sql` y
   `portal_vecinos.sql`. Los pagos anteriores quedan sin comprobante.
8. Ejecuta `supabase/exencion_cuotas.sql` después de los scripts anteriores.
9. Ejecuta `supabase/pagos_historicos.sql` para admitir pagos históricos con
   fecha desconocida y comprobantes repetidos entre pagos históricos.
10. Ejecuta `supabase/editar_pago.sql` para habilitar la modificación de pagos.
    También debe ejecutarse en instalaciones existentes; no cambia pagos.
11. Ejecuta `supabase/numero_socio.sql` para agregar el número de socio opcional y
    único. También debe ejecutarse en instalaciones existentes; no cambia datos.
   Para habilitar **Otros ingresos**, ejecuta `supabase/otros_ingresos.sql`
   después de `cuotas.sql`. Para **Egresos**, ejecuta `supabase/egresos.sql`.
   Para modificar o eliminar registros de ambos, ejecuta después
   `supabase/editar_ingresos_egresos.sql`.
12. Abre la página publicada e inicia sesión con ese usuario. Configura la cuota
   mensual para cada año necesario, registra los vecinos con su mes de inicio
   y registra los pagos.

Para quitar acceso a un usuario, elimina su fila de `cuotas_privado.autorizados`
desde el SQL Editor. No expongas contraseñas ni claves `service_role` o secretas.
Revisa las políticas de la antigua tabla `tbl_personas` por separado: este
script no las modifica.

## Acceso para vecinos con clave común

1. Ejecuta `supabase/portal_vecinos.sql` en SQL Editor después de `cuotas.sql`.
   Si ya estaba instalado el portal anterior, vuelve a ejecutar este archivo:
   reemplaza la función anterior y los accesos con cuentas individuales dejan
   de funcionar. Los pagos y vecinos registrados se conservan.
   El script requiere `pgcrypto` en el esquema `extensions` de Supabase.
2. Publica el sitio actualizado. Una persona autorizada de tesorería debe
   iniciar sesión y definir la primera clave desde **Inicio → Actualizar clave de acceso vecinos**.
   Después puede cambiarla cuando quiera desde el mismo lugar y comunicarla por
   el canal que elija. Solo tesorería puede cambiar la clave.
3. Cada vecino registrado ingresa su RUT y esa clave; no necesita una cuenta
   individual ni códigos. La clave se guarda como hash en la base de datos y
   permanece solo en la memoria de la página mientras se consulta.

Al cambiar la clave, la anterior deja de servir también para nuevas consultas
de páginas ya abiertas; los datos que ya están en pantalla siguen visibles
hasta cerrar la sesión o la página. Después de 20 claves incorrectas desde una
misma dirección en 15 minutos, se bloquean temporalmente las consultas desde
esa dirección. Este límite depende de que Supabase proporcione la dirección
del cliente en `cf-connecting-ip`; configura también límites de acceso externos
si el despliegue no proporciona una dirección fiable.

No uses una contraseña que proteja otras cuentas. Cualquier persona que conozca
la clave y el RUT de otro vecino puede consultar sus pagos y deudas; no hay
privacidad entre vecinos. Si se divulga la clave, cámbiala y comunica la nueva
a todos.

## Funcionamiento

- En Vecinos, tesorería puede descargar un archivo Excel con ID, nombre, RUT y
  mes de inicio de cobro y condición de pago. El archivo contiene datos personales; guárdalo y
  compártelo con cuidado.
- La opción **No paga cuota** exime al vecino de todos los meses, incluso los
  anteriores. Sus pagos existentes y su historial se conservan; no se aceptan
  nuevos pagos mientras esté exento. Al desmarcarla vuelven a calcularse sus
  cuotas desde el inicio, considerando los pagos registrados. No vincula
  automáticamente a integrantes de una misma vivienda.
- Tesorería puede corregir nombre, RUT y mes de inicio en el listado de vecinos.
  Cambiar el mes puede alterar la deuda y no reasigna pagos existentes. No se
  permite fijarlo después de un mes con pagos vigentes aplicados.
- Al ingresar o cambiar un RUT se valida su formato y dígito verificador; la
  validación no comprueba la identidad de la persona ni la existencia del RUT.
- Los importes son pesos chilenos enteros. Cada año tiene una cuota mensual
  común. No se puede modificar un monto anual si existen aplicaciones de pagos
  para ese año, incluso si esos pagos fueron anulados.
- Los meses de 2019 y 2020 no se cobran y no generan deuda. Los pagos
  históricos que ya se aplicaron a esos meses se conservan sin reasignarlos.
  Para instalaciones existentes, ejecuta `supabase/no_cobro_pandemia.sql`
  después de los demás scripts.
- Ejecuta `supabase/redistribuir_pagos.sql` después de `no_cobro_pandemia.sql`
  para recalcular todos los
  pagos vigentes del vecino desde su mes de inicio, en orden numérico de
  comprobante. Los pagos sin comprobante se ubican por fecha; sin fecha se
  dejan al final. Ante comprobantes no numéricos, repetidos o fechas ambiguas,
  se solicita revisar los datos. Al abrir la modificación y al cambiar la fecha
  o el monto se calcula la propuesta automáticamente. Si no alcanza el último
  año configurado, se informa el error y hay que configurar las cuotas necesarias
  o ajustar manualmente. La vista previa muestra el antes y después de
  cada pago y se verifica nuevamente al guardar. Los pagos de 2019 y 2020 se
  reasignan a meses cobrables al redistribuirlos. Se conserva el ajuste manual
  del pago seleccionado.
- **Valor Cuota** muestra el monto configurado para el año actual y la lista
  de valores registrados por año; permite configurar cuotas de otros años. Si
  no existe un monto para el año actual, se informa en pantalla.
- **Otros ingresos** registra certificados de residencia (con folio), fondos
  concursables e interés de libreta de ahorro, con fecha, descripción y monto.
  Ejecuta nuevamente `supabase/otros_ingresos.sql` para habilitar el nuevo tipo
  en instalaciones existentes. El listado y su total son
  independientes de las cuotas y no modifican pagos ni deuda de los socios.
  Los certificados con monto cero se muestran como nulos; no suman al total.
  Los ingresos se muestran en páginas de 20; el número de cada fila indica
  su posición en el orden actual, no su identificador.
  Para habilitarlo en instalaciones existentes, ejecuta `otros_ingresos.sql`
  y luego `editar_ingresos_egresos.sql`. Este último requiere que también se
  haya ejecutado `egresos.sql`.
- **Egresos** registra fecha, número de comprobante, descripción y monto. Su
  listado y total son independientes de las cuotas y de los ingresos.
  Los listados de ingresos y egresos se ordenan pulsando sus encabezados;
  vuelve a pulsar para invertir el orden.
  Ambos listados permiten modificar y eliminar con confirmación; los registros
  eliminados quedan fuera de los totales y se conserva una auditoría privada.
- **Comprobantes** lista los pagos con número de comprobante, incluidos los
  anulados y los números repetidos, y permite descargar el listado en Excel.
  Los encabezados permiten ordenar el listado y el Excel seguirá ese orden.
  El botón **Repetidos** muestra los números de pagos vigentes asociados a
  distintos vecinos; no considera pagos anulados.
- **Pagos por Año → Excel Oficial Tesorería** descarga una hoja con el formato de socio, nombre, RUT,
  inicio, año y meses del listado oficial, y otra con el detalle de pagos,
  importes y anulaciones. Usa los meses realmente registrados, no recalcula ni
  importa datos; varios comprobantes se separan con `/`. Incluye años sin cobro
  y pagos anteriores al inicio si existen. Las observaciones del Excel original
  no se importan y el ingreso se muestra como mes/año porque el sistema no
  guarda el día exacto. Para habilitarlo, ejecuta `supabase/exportar_cuotas.sql`
  una vez en Supabase después de `numero_socio.sql` y `pagos_historicos.sql`.
- Desde **Comprobantes** se puede ingresar o corregir la fecha de un pago
  vigente sin cambiar sus montos ni sus meses aplicados. Requiere
  `supabase/editar_pago.sql`; los pagos anulados no se pueden modificar.
- Si la cuota mensual fue siempre de $1.000, ejecuta una vez
  `supabase/cuota_unica_1000.sql` después de registrar vecinos. Completa con
  ese monto los años faltantes desde el primer inicio de cobro hasta el año
  actual, sin reemplazar montos que ya estén configurados.
- Los pagos parciales o adelantados se aplican a las cuotas pendientes más
  antiguas desde el mes de inicio. Si faltan años o el monto excede las cuotas
  configuradas, se rechaza el pago completo; no se guarda saldo a favor.
- Al anular un pago se conserva su historial y se liberan sus aplicaciones;
  las aplicaciones de otros pagos no se reasignan. El siguiente pago cubre
  primero las cuotas que vuelvan a quedar pendientes.
- En **Registrar pago** se puede buscar por comprobante y modificar un pago
  vigente, incluso si hay comprobantes históricos repetidos. Es posible editar
  la fecha y asignar manualmente montos a los meses; si se cambian importes o
  meses, su suma debe coincidir con el total. La edición permite superar la
  cuota mensual, afecta la deuda y no modifica otros pagos. Solo los pagos
  históricos pueden quedar sin fecha. Cada cambio conserva un registro privado
  de los valores anteriores, nuevos, usuario y fecha.
- En tesorería, **Registrar pago** y **Pagos Por Vecino** son opciones
  separadas del menú. El historial muestra todos los pagos del vecino seleccionado,
  incluidos los anulados, con independencia del año seleccionado en el tablero.
  Cada comprobante muestra por separado los meses y el monto aplicado a cada uno;
  los meses se distribuyen en filas según el tamaño de pantalla.
  La búsqueda por comprobante consulta todos los vecinos y años, muestra también
  los anulados y encuentra coincidencias parciales sin distinguir mayúsculas.
- **Historia de pagos** permite seleccionar un vecino y consultar sus cuotas
  desde el ingreso hasta el mes actual con la misma presentación del portal:
  mes de inicio registrado, saldo, comprobantes y estado mensual. El sistema no
  guarda el día de inscripción. También muestra los meses futuros con pagos
  vigentes, sin incluirlos en la deuda hasta hoy. Para mostrarlos en el portal
  de vecinos, vuelve a ejecutar `supabase/portal_vecinos.sql` en Supabase.
  Los pagos anulados no se suman.
- **Pagos por Año** presenta a todos los vecinos y los doce meses de un
  año, con comprobante y fecha de cada pago vigente aplicado. Los pagos anulados
  se consultan en los otros historiales. Una celda vacía no implica deuda.
  Los comprobantes sin fecha permiten abrir directamente el diálogo para ingresar
  la fecha. **Pagos por mes** descarga un Excel de pagos vigentes por fecha de
  pago: cada pago se cuenta una sola vez por su monto completo, sin importar las
  cuotas a las que se aplicó. Excluye pagos anulados y pagos sin fecha.
  **Descargar informe** genera otro Excel imprimible con encabezado de tesorería,
  folio, nombre, ingreso y total para el mes seleccionado, con los mismos pagos.
  No inventa folios anulados ni incorpora pagos sin fecha.
  El monto recaudado suma los importes vigentes aplicados a los meses del año,
  aunque el pago se haya realizado en otro año.
  La vista consulta el historial de cada vecino al abrirse y permite cambiar de
  año de 2014 a 2027 sin volver a consultarlo; en pantallas pequeñas se desplaza
  horizontalmente. El botón **Excel Oficial Tesorería** descarga todos los años.
- Los pagos históricos pueden tener fecha desconocida y un comprobante repetido.
  Cuando no hay fecha registrada, esta se muestra en blanco.
  Los pagos nuevos siguen exigiendo fecha y comprobante único entre ellos.
  Los meses pagados anteriores al inicio de cobro se muestran en el historial
  sin generar cuotas ni deuda antes de ese inicio.
- El saldo mostrado corresponde al año completo, incluidos meses futuros.
  La sesión de tesorería se mantiene solo en memoria de la página.

Para modificar el exportador Excel, ejecuta `npm ci` y después
`npm run build:excel`; publica el archivo generado `exportar-vecinos.js`.