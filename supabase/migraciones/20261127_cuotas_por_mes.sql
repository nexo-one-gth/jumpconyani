-- Cobros Yani: cuotas por mes calendario y turnos habilitados por mes.
--
-- Antes cada cuota era un período de 30 días que arrancaba el día que la
-- alumna pagaba. Ahora:
-- - Yani "abre" cada mes (`meses`) y elige qué turnos se dan (`turnos_mes`).
-- - Al abrirlo se genera una cuota por cada suscripción activa de esos turnos
--   (`cuotas.periodo` = primer día del mes), con el monto de la suscripción.
--   Así el mes tiene desde el primer día lo que se espera cobrar, y el cierre
--   (esperado / cobrado / pendiente) sale directo.
-- - La cuota vence el día 10 del mes (`dia_vencimiento_cuota`).
-- - Se puede cobrar un mes que todavía no se abrió (pago adelantado): la cuota
--   se crea en el momento y al abrir el mes no se duplica.
--
-- Las tablas de cobros estaban vacías al aplicarla.

-- ---------- Ayudas ----------

create function mes_actual() returns date
language sql stable set search_path to '' as $$
  select date_trunc('month', (now() at time zone 'America/Argentina/Buenos_Aires'))::date;
$$;
comment on function mes_actual() is 'Primer día del mes en curso, en hora de Argentina.';

create function dia_vencimiento_cuota() returns integer
language sql immutable set search_path to '' as $$ select 10 $$;
comment on function dia_vencimiento_cuota() is 'Día del mes en que vence la cuota. Para cambiarlo, redefinir esta función (afecta a las cuotas que se generen desde ese momento).';

-- 2026-12-01 -> "diciembre 2026"
create function nombre_mes(p_periodo date) returns text
language sql immutable set search_path to '' as $$
  select (array['enero','febrero','marzo','abril','mayo','junio','julio','agosto',
                'septiembre','octubre','noviembre','diciembre'])[extract(month from p_periodo)::int]
         || ' ' || extract(year from p_periodo)::int;
$$;

-- ---------- Meses y turnos por mes ----------

create table meses (
  periodo date primary key check (extract(day from periodo) = 1),
  abierto_en timestamptz not null default now()
);
comment on table meses is 'Meses que Yani abrió. Abrir un mes = elegir qué turnos se dan y generar las cuotas de ese mes.';

create table turnos_mes (
  periodo date not null references meses(periodo) on delete cascade,
  turno_id uuid not null references turnos(id) on delete restrict,
  primary key (periodo, turno_id)
);
create index turnos_mes_turno_idx on turnos_mes (turno_id);
comment on table turnos_mes is 'Turnos que se dan en cada mes abierto. Solo las suscripciones de estos turnos generan cuota ese mes.';

alter table meses enable row level security;
alter table turnos_mes enable row level security;
create policy "admin gestiona meses" on meses for all to authenticated using (true) with check (true);
create policy "admin gestiona turnos_mes" on turnos_mes for all to authenticated using (true) with check (true);
revoke all on meses, turnos_mes from anon;

-- ---------- Cuotas por mes ----------

drop index if exists cuotas_alumna_idx;
drop index if exists cuotas_suscripcion_idx;
alter table cuotas drop constraint if exists cuotas_check;
alter table cuotas drop column vigente_desde;
alter table cuotas add column periodo date not null check (extract(day from periodo) = 1);
alter table cuotas add constraint cuotas_vence_check check (vence >= periodo);
alter table cuotas add constraint cuotas_suscripcion_periodo_key unique (suscripcion_id, periodo);
create index cuotas_periodo_idx on cuotas (periodo);
create index cuotas_alumna_idx on cuotas (alumna_id, periodo desc);
comment on table cuotas is 'Cuota de una suscripción en un mes (periodo = día 1). Se genera al abrir el mes o al cobrarla. Saldo = monto - suma de pagos. Vence el día dia_vencimiento_cuota().';

-- Genera las cuotas que falten de un mes abierto: una por suscripción activa de
-- alumna mensual activa, en los turnos habilitados ese mes. No pisa las que ya existen.
create function generar_cuotas(p_periodo date, p_alumna_id uuid default null, p_turno_id uuid default null)
returns integer
language plpgsql set search_path to 'public' as $$
declare
  v_cantidad integer;
begin
  insert into cuotas (alumna_id, suscripcion_id, periodo, vence, monto)
  select s.alumna_id, s.id, p_periodo, p_periodo + (dia_vencimiento_cuota() - 1), s.monto
    from suscripciones s
    join alumnas a on a.id = s.alumna_id
    join turnos_mes tm on tm.turno_id = s.turno_id and tm.periodo = p_periodo
   where s.activa and a.activa and a.modalidad = 'mensual'
     and (p_alumna_id is null or s.alumna_id = p_alumna_id)
     and (p_turno_id is null or s.turno_id = p_turno_id)
  on conflict (suscripcion_id, periodo) do nothing;
  get diagnostics v_cantidad = row_count;
  return v_cantidad;
end $$;

-- ---------- Funciones que usa el panel ----------

-- Abre un mes con los turnos elegidos y genera sus cuotas. Devuelve cuántas cuotas generó.
create function abrir_mes(p_periodo date, p_turnos uuid[]) returns integer
language plpgsql set search_path to 'public' as $$
declare
  v_periodo date := date_trunc('month', p_periodo)::date;
  v_turno turnos;
begin
  if p_periodo is null then
    raise exception 'JCY: Elegí qué mes abrir.';
  end if;
  if exists (select 1 from meses where periodo = v_periodo) then
    raise exception 'JCY: % ya está abierto.', initcap(nombre_mes(v_periodo));
  end if;
  if coalesce(cardinality(p_turnos), 0) = 0 then
    raise exception 'JCY: Elegí al menos un turno para %.', nombre_mes(v_periodo);
  end if;
  for v_turno in select * from turnos where id = any(p_turnos) loop
    if not v_turno.activo then
      raise exception 'JCY: % está desactivado. Sacalo de la lista.', etiqueta_turno(v_turno);
    end if;
  end loop;
  if (select count(*) from turnos where id = any(p_turnos)) <> (select count(distinct t) from unnest(p_turnos) t) then
    raise exception 'JCY: Uno de los turnos ya no existe. Recargá la página.';
  end if;

  insert into meses (periodo) values (v_periodo);
  insert into turnos_mes (periodo, turno_id) select distinct v_periodo, t from unnest(p_turnos) t;
  return generar_cuotas(v_periodo);
end $$;

-- Habilita o deshabilita un turno en un mes ya abierto.
-- Habilitar genera las cuotas de sus alumnas; deshabilitar borra las cuotas sin pagos.
create function habilitar_turno_mes(p_periodo date, p_turno_id uuid, p_habilitado boolean) returns integer
language plpgsql set search_path to 'public' as $$
declare
  v_periodo date := date_trunc('month', p_periodo)::date;
  v_turno turnos;
  v_cantidad integer;
begin
  if not exists (select 1 from meses where periodo = v_periodo) then
    raise exception 'JCY: % todavía no está abierto.', initcap(nombre_mes(v_periodo));
  end if;
  select * into v_turno from turnos where id = p_turno_id;
  if not found then
    raise exception 'JCY: No encontramos ese turno. Recargá la página.';
  end if;

  if p_habilitado then
    if not v_turno.activo then
      raise exception 'JCY: % está desactivado. Activalo primero.', etiqueta_turno(v_turno);
    end if;
    insert into turnos_mes (periodo, turno_id) values (v_periodo, p_turno_id) on conflict do nothing;
    return generar_cuotas(v_periodo, null, p_turno_id);
  end if;

  if exists (
    select 1 from cuotas c join suscripciones s on s.id = c.suscripcion_id join pagos p on p.cuota_id = c.id
     where c.periodo = v_periodo and s.turno_id = p_turno_id
  ) then
    raise exception 'JCY: Ya hay alumnas que pagaron % de %. Borrá esos pagos o dejá el turno habilitado.',
      nombre_mes(v_periodo), etiqueta_turno(v_turno);
  end if;
  delete from cuotas c using suscripciones s
   where s.id = c.suscripcion_id and c.periodo = v_periodo and s.turno_id = p_turno_id;
  get diagnostics v_cantidad = row_count;
  delete from turnos_mes where periodo = v_periodo and turno_id = p_turno_id;
  return v_cantidad;
end $$;

-- "No viene este mes": saca una cuota que todavía no tiene pagos.
create function quitar_cuota(p_cuota_id uuid) returns void
language plpgsql set search_path to 'public' as $$
begin
  if exists (select 1 from pagos where cuota_id = p_cuota_id) then
    raise exception 'JCY: Esa cuota ya tiene pagos. Borrá los pagos primero.';
  end if;
  delete from cuotas where id = p_cuota_id;
  if not found then
    raise exception 'JCY: Esa cuota ya no existe. Recargá la página.';
  end if;
end $$;

-- Cobro de la cuota de un mes. Si la cuota de ese mes no existe (mes sin abrir,
-- o alumna que se sumó después) se crea con el monto de la suscripción o el
-- que se indique. p_monto_cuota también sirve para ajustar el monto de una
-- cuota existente (por ejemplo, si arrancó a mitad de mes).
drop function if exists registrar_pago_cuota(uuid, integer, date, text, date, integer);
create function registrar_pago_cuota(
  p_suscripcion_id uuid, p_periodo date, p_monto integer, p_fecha_pago date, p_medio text,
  p_monto_cuota integer default null
) returns uuid
language plpgsql set search_path to 'public' as $$
declare
  v_periodo date := date_trunc('month', p_periodo)::date;
  v_susc suscripciones;
  v_cuota cuotas;
  v_pagado integer := 0;
  v_saldo integer;
  v_pago_id uuid;
begin
  if p_periodo is null then
    raise exception 'JCY: Elegí de qué mes es la cuota.';
  end if;
  if p_monto is null or p_monto <= 0 then
    raise exception 'JCY: Poné cuánto pagó.';
  end if;
  if p_medio not in ('efectivo', 'transferencia') then
    raise exception 'JCY: Elegí si pagó en efectivo o por transferencia.';
  end if;
  if p_fecha_pago is null or p_fecha_pago > current_date + 1 then
    raise exception 'JCY: La fecha del pago no puede ser futura.';
  end if;
  if p_monto_cuota is not null and p_monto_cuota <= 0 then
    raise exception 'JCY: La cuota tiene que ser mayor a cero.';
  end if;

  select * into v_susc from suscripciones where id = p_suscripcion_id for update;
  if not found then
    raise exception 'JCY: No encontramos ese turno de la alumna. Recargá la página.';
  end if;

  select * into v_cuota from cuotas where suscripcion_id = p_suscripcion_id and periodo = v_periodo for update;
  if not found then
    if not v_susc.activa then
      raise exception 'JCY: Ya no va a ese turno: no se le puede generar la cuota de %.', nombre_mes(v_periodo);
    end if;
    insert into cuotas (alumna_id, suscripcion_id, periodo, vence, monto)
    values (v_susc.alumna_id, p_suscripcion_id, v_periodo, v_periodo + (dia_vencimiento_cuota() - 1),
            coalesce(p_monto_cuota, v_susc.monto))
    returning * into v_cuota;
  else
    select coalesce(sum(monto), 0) into v_pagado from pagos where cuota_id = v_cuota.id;
    if p_monto_cuota is not null and p_monto_cuota <> v_cuota.monto then
      if p_monto_cuota < v_pagado then
        raise exception 'JCY: Ya pagó % de %: la cuota no puede ser menor.', formatear_pesos(v_pagado), nombre_mes(v_periodo);
      end if;
      update cuotas set monto = p_monto_cuota where id = v_cuota.id returning * into v_cuota;
    end if;
  end if;

  v_saldo := v_cuota.monto - v_pagado;
  if v_saldo <= 0 then
    raise exception 'JCY: La cuota de % ya está paga.', nombre_mes(v_periodo);
  end if;
  if p_monto > v_saldo then
    raise exception 'JCY: Le quedan % de la cuota de %. Revisá el monto.', formatear_pesos(v_saldo), nombre_mes(v_periodo);
  end if;

  insert into pagos (alumna_id, cuota_id, monto, fecha_pago, medio)
  values (v_susc.alumna_id, v_cuota.id, p_monto, p_fecha_pago, p_medio)
  returning id into v_pago_id;
  return v_pago_id;
end $$;

-- Borrar un pago ya no borra la cuota: la cuota del mes sigue existiendo (con saldo).
create or replace function anular_pago(p_pago_id uuid) returns void
language plpgsql set search_path to 'public' as $$
begin
  delete from pagos where id = p_pago_id;
  if not found then
    raise exception 'JCY: Ese pago ya no existe. Recargá la página.';
  end if;
end $$;

-- guardar_alumna: misma firma y validaciones; al final acomoda las cuotas desde el mes en curso.
create or replace function guardar_alumna(
  p_id uuid, p_nombre text, p_telefono text, p_notas text, p_modalidad text,
  p_monto_clase integer, p_suscripciones jsonb
) returns uuid
language plpgsql set search_path to 'public' as $$
declare
  v_id uuid := p_id;
  v_elem jsonb;
  v_turno turnos;
  v_dias text[];
  v_monto integer;
  v_turnos_elegidos uuid[] := '{}';
  v_mes date := mes_actual();
begin
  if coalesce(trim(p_nombre), '') = '' then
    raise exception 'JCY: Falta el nombre.';
  end if;
  if coalesce(trim(p_telefono), '') = '' then
    raise exception 'JCY: Falta el celular.';
  end if;
  if p_modalidad not in ('mensual', 'libre') then
    raise exception 'JCY: Elegí si paga cuota mensual o libre.';
  end if;
  if coalesce(p_monto_clase, 0) < 0 then
    raise exception 'JCY: El precio de la clase no puede ser negativo.';
  end if;
  if p_modalidad = 'mensual' and coalesce(jsonb_array_length(p_suscripciones), 0) = 0 then
    raise exception 'JCY: Elegí al menos un turno.';
  end if;

  if p_modalidad = 'mensual' then
    for v_elem in select * from jsonb_array_elements(p_suscripciones) loop
      select * into v_turno from turnos where id = (v_elem->>'turno_id')::uuid;
      if not found then
        raise exception 'JCY: Uno de los turnos ya no existe. Recargá la página.';
      end if;
      if v_turno.id = any(v_turnos_elegidos) then
        raise exception 'JCY: Elegiste % dos veces.', etiqueta_turno(v_turno);
      end if;
      v_turnos_elegidos := v_turnos_elegidos || v_turno.id;
      select coalesce(array_agg(d), '{}') into v_dias from jsonb_array_elements_text(v_elem->'dias') d;
      if cardinality(v_dias) = 0 then
        raise exception 'JCY: Elegí qué días viene a %.', etiqueta_turno(v_turno);
      end if;
      v_monto := (v_elem->>'monto')::integer;
      if v_monto is null or v_monto <= 0 then
        raise exception 'JCY: Poné cuánto paga por mes en %.', etiqueta_turno(v_turno);
      end if;
    end loop;
  end if;

  if v_id is null then
    insert into alumnas (nombre, telefono, notas, modalidad, monto_acordado)
    values (trim(p_nombre), trim(p_telefono), nullif(trim(p_notas), ''), p_modalidad, coalesce(p_monto_clase, 0))
    returning id into v_id;
  else
    update alumnas set
      nombre = trim(p_nombre),
      telefono = trim(p_telefono),
      notas = nullif(trim(p_notas), ''),
      modalidad = p_modalidad,
      monto_acordado = coalesce(p_monto_clase, 0),
      actualizada_en = now()
    where id = v_id;
    if not found then
      raise exception 'JCY: No encontramos a esa alumna. Recargá la página.';
    end if;
  end if;

  update suscripciones set activa = false
   where alumna_id = v_id and activa and not (turno_id = any(v_turnos_elegidos));

  if p_modalidad = 'mensual' then
    insert into suscripciones (alumna_id, turno_id, dias, monto, activa)
    select v_id, (e->>'turno_id')::uuid,
           array(select jsonb_array_elements_text(e->'dias')), (e->>'monto')::integer, true
      from jsonb_array_elements(p_suscripciones) e
    on conflict (alumna_id, turno_id) do update
      set dias = excluded.dias, monto = excluded.monto, activa = true;
  end if;

  -- Cuotas desde el mes en curso (las de meses anteriores no se tocan):
  -- 1) los turnos que dejó pierden las cuotas que todavía no pagó;
  delete from cuotas c using suscripciones s
   where s.id = c.suscripcion_id and s.alumna_id = v_id and not s.activa
     and c.periodo >= v_mes
     and not exists (select 1 from pagos p where p.cuota_id = c.id);
  -- 2) si cambió lo que paga, las cuotas sin pagos toman el monto nuevo;
  update cuotas c set monto = s.monto
    from suscripciones s
   where s.id = c.suscripcion_id and s.alumna_id = v_id and s.activa
     and c.periodo >= v_mes and c.monto <> s.monto
     and not exists (select 1 from pagos p where p.cuota_id = c.id);
  -- 3) los turnos nuevos suman su cuota en los meses ya abiertos.
  perform generar_cuotas(m.periodo, v_id) from meses m where m.periodo >= v_mes;

  return v_id;
end $$;

-- guardar_turno: misma firma. Al subir el precio, también actualiza las cuotas
-- sin pagos desde el mes en curso. Al desactivar, lo saca de los meses que vienen.
create or replace function guardar_turno(
  p_id uuid, p_nombre text, p_dias text[], p_horario text, p_cupo integer,
  p_precio integer, p_activo boolean, p_actualizar_montos boolean default false
) returns uuid
language plpgsql set search_path to 'public' as $$
declare
  v_id uuid := p_id;
  v_anterior turnos;
begin
  if coalesce(cardinality(p_dias), 0) = 0 then
    raise exception 'JCY: Elegí qué días se da el turno.';
  end if;
  if p_horario is null or p_horario !~ '^\d{2}:\d{2}$' then
    raise exception 'JCY: Poné el horario, por ejemplo 19:30.';
  end if;
  if p_cupo is null or p_cupo < 1 or p_cupo > 50 then
    raise exception 'JCY: El cupo tiene que ser un número entre 1 y 50.';
  end if;
  if p_precio is not null and p_precio <= 0 then
    raise exception 'JCY: El precio tiene que ser mayor a cero (o dejalo vacío si todavía no lo sabés).';
  end if;

  if v_id is null then
    insert into turnos (nombre, dias, horario, cupo, precio, activo)
    values (nullif(trim(p_nombre), ''), p_dias, p_horario, p_cupo, p_precio, coalesce(p_activo, true))
    returning id into v_id;
    return v_id;
  end if;

  select * into v_anterior from turnos where id = v_id for update;
  if not found then
    raise exception 'JCY: No encontramos ese turno. Recargá la página.';
  end if;

  update turnos set
    nombre = nullif(trim(p_nombre), ''),
    dias = p_dias,
    horario = p_horario,
    cupo = p_cupo,
    precio = p_precio,
    activo = coalesce(p_activo, true),
    actualizado_en = now()
  where id = v_id;

  -- Solo se actualiza a quienes pagaban el precio anterior (no a las que tienen un precio especial).
  if p_actualizar_montos and v_anterior.precio is not null and p_precio is not null
     and p_precio <> v_anterior.precio then
    update cuotas c set monto = p_precio
      from suscripciones s
     where s.id = c.suscripcion_id and s.turno_id = v_id and s.activa and s.monto = v_anterior.precio
       and c.periodo >= mes_actual() and c.monto = v_anterior.precio
       and not exists (select 1 from pagos p where p.cuota_id = c.id);
    update suscripciones set monto = p_precio
     where turno_id = v_id and activa and monto = v_anterior.precio;
  end if;

  -- Desactivado (trigger_turno ya verificó que no tiene alumnas): deja de figurar en los meses que vienen.
  if not coalesce(p_activo, true) then
    delete from turnos_mes where turno_id = v_id and periodo >= mes_actual();
  end if;

  return v_id;
end $$;

-- Baja: se borran las cuotas sin pagos de los meses que vienen (la del mes en
-- curso queda: si se va a mitad de mes, Yani decide si la cobra o la quita).
-- Reactivación: suma las cuotas de los meses abiertos desde el mes en curso.
create function trigger_alumna_cuotas() returns trigger
language plpgsql set search_path to 'public' as $$
begin
  if old.activa and not new.activa then
    delete from cuotas c
     where c.alumna_id = new.id and c.periodo > mes_actual()
       and not exists (select 1 from pagos p where p.cuota_id = c.id);
  elsif not old.activa and new.activa then
    perform generar_cuotas(m.periodo, new.id) from meses m where m.periodo >= mes_actual();
  end if;
  return new;
end $$;

create trigger cuotas_alumnas
  after update of activa on alumnas
  for each row execute function trigger_alumna_cuotas();

-- ---------- Permisos ----------

revoke all on function mes_actual() from public, anon;
revoke all on function dia_vencimiento_cuota() from public, anon;
revoke all on function nombre_mes(date) from public, anon;
revoke all on function generar_cuotas(date, uuid, uuid) from public, anon;
revoke all on function abrir_mes(date, uuid[]) from public, anon;
revoke all on function habilitar_turno_mes(date, uuid, boolean) from public, anon;
revoke all on function quitar_cuota(uuid) from public, anon;
revoke all on function registrar_pago_cuota(uuid, date, integer, date, text, integer) from public, anon;
revoke all on function trigger_alumna_cuotas() from public, anon;
grant execute on function mes_actual(), dia_vencimiento_cuota(), nombre_mes(date),
  generar_cuotas(date, uuid, uuid), abrir_mes(date, uuid[]), habilitar_turno_mes(date, uuid, boolean),
  quitar_cuota(uuid), registrar_pago_cuota(uuid, date, integer, date, text, integer)
  to authenticated;
