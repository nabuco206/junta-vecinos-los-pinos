-- Ejecutar solo en una base de prueba después de cuotas.sql y portal_vecinos.sql.
begin;
insert into auth.users(id, email) values ('00000000-0000-0000-0000-000000000001', 'tesorero@example.invalid');
insert into cuotas_privado.vecinos(id, nombre, rut, inicio) overriding system value
values (1, 'Ana', '12.345.678-K', date_trunc('month', current_date)::date),
       (2, 'Otro vecino', '11.111.111-1', date_trunc('month', current_date)::date);
insert into cuotas_privado.aranceles(anio, monto)
values (extract(year from current_date)::integer, 1000),
       (extract(year from current_date)::integer + 1, 1000);
insert into cuotas_privado.clave_portal(unica, hash)
values (true, extensions.crypt('clave-prueba', extensions.gen_salt('bf', 4)));
insert into cuotas_privado.pagos(id, vecino_id, monto, fecha, creado_por, comprobante, anulado_en)
overriding system value values
  (1, 1, 1500, current_date, '00000000-0000-0000-0000-000000000001', '100', null),
  (2, 1, 1000, current_date, '00000000-0000-0000-0000-000000000001', '101', now()),
  (3, 2, 1000, current_date, '00000000-0000-0000-0000-000000000001', '102', null);
insert into cuotas_privado.aplicaciones(pago_id, mes, monto) values
  (1, make_date(extract(year from current_date)::int + 1, 1, 1), 1000),
  (1, make_date(extract(year from current_date)::int + 1, 3, 1), 500),
  (2, make_date(extract(year from current_date)::int + 1, 2, 1), 1000),
  (3, make_date(extract(year from current_date)::int + 1, 4, 1), 1000);
set local role anon;
do $$
declare resultado jsonb; anio integer := extract(year from current_date)::integer;
begin
  resultado := public.vecino_mis_cuotas(anio, '12345678K', 'clave-prueba');
  if (resultado->>'deuda_hasta_hoy')::int <> 1000 then
    raise exception 'La deuda hasta hoy fue alterada: %', resultado;
  end if;
  if not exists (
    select 1 from jsonb_array_elements(resultado->'cuotas') c
    where c->>'mes' = make_date(anio + 1, 1, 1)::text
      and (c->>'pagado')::int = 1000 and c->'comprobantes' = '["100"]'::jsonb
  ) or not exists (
    select 1 from jsonb_array_elements(resultado->'cuotas') c
    where c->>'mes' = make_date(anio + 1, 3, 1)::text and (c->>'pagado')::int = 500
  ) then raise exception 'Faltan pagos futuros: %', resultado; end if;
  if exists (
    select 1 from jsonb_array_elements(resultado->'cuotas') c
    where c->>'mes' in (make_date(anio + 1, 2, 1)::text, make_date(anio + 1, 4, 1)::text)
  ) then raise exception 'Se muestran pagos anulados o de otro vecino'; end if;
  resultado := public.vecino_mis_cuotas(anio, '12345678K', 'incorrecta');
  if resultado->>'codigo' <> 'credenciales' or resultado ? 'cuotas' then
    raise exception 'Se mostraron datos con clave incorrecta';
  end if;
end;
$$;
rollback;
