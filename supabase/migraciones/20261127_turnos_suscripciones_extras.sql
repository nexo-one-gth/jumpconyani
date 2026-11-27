-- Cobros Yani: turnos fijos con cupo y precio, suscripciones por turno (cada una
-- con sus cuotas y su vencimiento), extras (eventos e indumentaria) y motivo de baja.
--
-- Reemplaza a `inscripciones` (una fila por día+horario escritos a mano) por
-- `turnos` + `suscripciones`. Las tablas de cobros estaban vacías al aplicarla.
-- Aplicada en el proyecto jumpconyani (pksutvuidmjkwhrvokvv) el 27/11/2026.

-- ---------- Limpieza del modelo anterior ----------

drop trigger if exists cupo_inscripciones on inscripciones;
drop trigger if exists cupo_alumnas on alumnas;
drop function if exists trigger_cupo_inscripcion();
drop function if exists trigger_cupo_alumna();
drop function if exists verificar_cupo_alumna(uuid);
drop function if exists guardar_alumna(uuid, text, text, text, text, uuid, integer, jsonb);
drop function if exists registrar_pago(uuid, integer, date, text, date, integer);
drop table if exists inscripciones;

-- ---------- Alumnas ----------

alter table alumnas drop column if exists paquete_id;
alter table alumnas alter column telefono set not null;
alter table alumnas add constraint alumnas_telefono_check check (length(trim(telefono)) > 0);
alter table alumnas add column motivo_baja text;
comment on column alumnas.monto_acordado is 'Solo alumnas libres: precio de la clase suelta. Las mensuales pagan por suscripción.';
comment on column alumnas.telefono is 'Celular para el WhatsApp. En Kids es el de la madre o el padre.';
comment on table alumnas is 'Alumnas de Yani (seguimiento de cobros). Baja = activa false con motivo opcional (se conserva el historial). Solo admin.';

-- ---------- Turnos ----------

create table turnos (
  id uuid primary key default gen_random_uuid(),
  nombre text, -- null para los turnos comunes; "Kids" para los de chicos
  dias text[] not null check (
    cardinality(dias) > 0
    and dias <@ array['lunes','martes','miercoles','jueves','viernes','sabado','domingo']
  ),
  horario text not null check (horario ~ '^\d{2}:\d{2}$'),
  cupo integer not null default 13 check (cupo between 1 and 50),
  precio integer check (precio is null or precio > 0), -- null = todavía sin precio cargado
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
comment on table turnos is 'Grilla fija de clases (se repite cada semana). Yani la ajusta mes a mes desde /admin/turnos: cupo y precio por turno. Desactivar = deja de darse, se conserva el historial.';

-- ---------- Suscripciones ----------

create table suscripciones (
  id uuid primary key default gen_random_uuid(),
  alumna_id uuid not null references alumnas(id) on delete cascade,
  turno_id uuid not null references turnos(id) on delete restrict,
  dias text[] not null check (cardinality(dias) > 0),
  monto integer not null check (monto > 0),
  activa boolean not null default true,
  creada_en timestamptz not null default now(),
  unique (alumna_id, turno_id)
);
create index suscripciones_turno_idx on suscripciones (turno_id);
comment on table suscripciones is 'Turno al que va una alumna mensual, con los días que viene y lo que paga por mes. Cada una tiene sus cuotas y vence por separado. Las activas de alumnas activas ocupan cupo del turno.';

-- ---------- Cuotas por suscripción ----------

alter table cuotas add column suscripcion_id uuid not null references suscripciones(id) on delete cascade;
create index cuotas_suscripcion_idx on cuotas (suscripcion_id, vigente_desde desc);
comment on table cuotas is 'Período de 30 días de una suscripción. Se crea al registrar el primer pago del período (registrar_pago_cuota). Saldo = monto - suma de pagos.';

-- ---------- Extras ----------

create table extras (
  id uuid primary key default gen_random_uuid(),
  alumna_id uuid not null references alumnas(id) on delete cascade,
  tipo text not null check (tipo in ('evento', 'indumentaria')),
  concepto text not null check (length(trim(concepto)) > 0),
  monto integer not null check (monto > 0),
  fecha date not null default current_date,
  creado_en timestamptz not null default now()
);
create index extras_alumna_idx on extras (alumna_id);
comment on table extras is 'Cargos aparte de la cuota: participación en eventos o indumentaria/productos. Se pagan en `pagos` (extra_id), con pagos parciales. No está conectado al módulo de eventos del sitio.';

alter table pagos add column extra_id uuid references extras(id) on delete cascade;
alter table pagos add constraint pagos_un_destino check (cuota_id is null or extra_id is null);
create index pagos_extra_idx on pagos (extra_id);
comment on table pagos is 'Pagos recibidos. cuota_id = cuota de una suscripción; extra_id = extra; ambos null = clase suelta.';

-- ---------- Acceso: solo el usuario autenticado ----------

alter table turnos enable row level security;
alter table suscripciones enable row level security;
alter table extras enable row level security;
create policy "admin gestiona turnos" on turnos for all to authenticated using (true) with check (true);
create policy "admin gestiona suscripciones" on suscripciones for all to authenticated using (true) with check (true);
create policy "admin gestiona extras" on extras for all to authenticated using (true) with check (true);
revoke all on turnos, suscripciones, extras from anon;

-- ---------- Ayudas ----------

-- "L-M-V 19:30" o "Kids · M-J 18:30" (como lo anota Yani: en L-M-V la M es miércoles).
create function etiqueta_turno(p_turno turnos) returns text
language sql stable set search_path to 'public' as $$
  select coalesce(nullif(trim(p_turno.nombre), '') || ' · ', '')
    || (select string_agg(upper(left(d.dia, 1)), '-' order by d.orden)
          from unnest(array['lunes','martes','miercoles','jueves','viernes','sabado','domingo'])
               with ordinality as d(dia, orden)
         where d.dia = any(p_turno.dias))
    || ' ' || p_turno.horario;
$$;

-- Revisa que ningún día del turno tenga más alumnas mensuales activas que el cupo.
create function verificar_cupo_turno(p_turno_id uuid, p_bajando_cupo boolean default false) returns void
language plpgsql set search_path to 'public' as $$
declare
  v_turno turnos;
  v_dia text;
  v_ocupados integer;
begin
  select * into v_turno from turnos where id = p_turno_id;
  foreach v_dia in array v_turno.dias loop
    select count(*) into v_ocupados
      from suscripciones s join alumnas a on a.id = s.alumna_id
     where s.turno_id = p_turno_id and s.activa and a.activa and a.modalidad = 'mensual'
       and v_dia = any(s.dias);
    if v_ocupados > v_turno.cupo then
      if p_bajando_cupo then
        raise exception 'JCY: % ya tiene % alumnas el %. Para bajar el cupo a % primero pasá a alguien a otro turno.',
          etiqueta_turno(v_turno), v_ocupados, replace(v_dia, 'miercoles', 'miércoles'), v_turno.cupo;
      end if;
      raise exception 'JCY: % ya tiene los % lugares ocupados el %. Elegí otro turno o dá de baja a alguien primero.',
        etiqueta_turno(v_turno), v_turno.cupo, replace(v_dia, 'miercoles', 'miércoles');
    end if;
  end loop;
end $$;

-- ---------- Triggers ----------

create function trigger_suscripcion() returns trigger
language plpgsql set search_path to 'public' as $$
declare
  v_turno turnos;
begin
  if not new.activa then
    return new;
  end if;
  select * into v_turno from turnos where id = new.turno_id;
  if not (new.dias <@ v_turno.dias) then
    raise exception 'JCY: Elegiste un día que no es de %.', etiqueta_turno(v_turno);
  end if;
  if not v_turno.activo and (tg_op = 'INSERT' or not old.activa or old.turno_id <> new.turno_id) then
    raise exception 'JCY: % está desactivado. Elegí otro turno.', etiqueta_turno(v_turno);
  end if;
  perform verificar_cupo_turno(new.turno_id);
  return new;
end $$;

create constraint trigger cupo_suscripciones
  after insert or update on suscripciones
  deferrable initially immediate
  for each row execute function trigger_suscripcion();

create function trigger_alumna_cupo() returns trigger
language plpgsql set search_path to 'public' as $$
declare
  v_turno turnos;
begin
  if new.activa and new.modalidad = 'mensual'
     and (not old.activa or old.modalidad <> 'mensual') then
    for v_turno in
      select t.* from suscripciones s join turnos t on t.id = s.turno_id
       where s.alumna_id = new.id and s.activa
    loop
      if not v_turno.activo then
        raise exception 'JCY: Iba a % y ese turno ya no se da. Cambiale el turno en la ficha y después reactivala.',
          etiqueta_turno(v_turno);
      end if;
      perform verificar_cupo_turno(v_turno.id);
    end loop;
  end if;
  return new;
end $$;

create trigger cupo_alumnas
  after update of activa, modalidad on alumnas
  for each row execute function trigger_alumna_cupo();

create function trigger_turno() returns trigger
language plpgsql set search_path to 'public' as $$
declare
  v_cantidad integer;
begin
  if old.activo and not new.activo then
    select count(*) into v_cantidad
      from suscripciones s join alumnas a on a.id = s.alumna_id
     where s.turno_id = new.id and s.activa and a.activa;
    if v_cantidad > 0 then
      raise exception 'JCY: Todavía hay % alumna(s) en este turno. Pasalas a otro turno o dalas de baja antes de desactivarlo.', v_cantidad;
    end if;
  end if;
  if new.dias is distinct from old.dias and exists (
    select 1 from suscripciones s where s.turno_id = new.id and s.activa and not (s.dias <@ new.dias)
  ) then
    raise exception 'JCY: Hay alumnas que vienen un día que le estás sacando al turno. Cambiales los días primero.';
  end if;
  if new.cupo < old.cupo then
    perform verificar_cupo_turno(new.id, true);
  end if;
  return new;
end $$;

create trigger validar_turnos
  after update on turnos
  for each row execute function trigger_turno();

-- ---------- Funciones que usa el panel ----------

create function guardar_turno(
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

  -- El aumento corre desde la próxima cuota: las cuotas ya creadas guardan su monto.
  -- Solo se actualiza a quienes pagaban el precio anterior (no a las que tienen un precio especial).
  if p_actualizar_montos and v_anterior.precio is not null and p_precio is not null
     and p_precio <> v_anterior.precio then
    update suscripciones set monto = p_precio
     where turno_id = v_id and activa and monto = v_anterior.precio;
  end if;

  return v_id;
end $$;

-- p_suscripciones: [{ "turno_id": uuid, "dias": ["lunes", ...], "monto": 36000 }, ...]
-- Las suscripciones que no vienen en la lista se desactivan (se conservan sus cuotas).
create function guardar_alumna(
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

  -- Validar cada suscripción antes de tocar nada.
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

  return v_id;
end $$;

-- Cobro de la cuota de una suscripción. Si hay saldo pendiente, el pago lo completa
-- primero; si no, abre una cuota nueva de 30 días. Si renueva antes de vencer, la
-- cuota nueva arranca cuando vence la anterior; si renueva tarde, el día que paga.
create function registrar_pago_cuota(
  p_suscripcion_id uuid, p_monto integer, p_fecha_pago date, p_medio text,
  p_vigente_desde date default null, p_monto_cuota integer default null
) returns uuid
language plpgsql set search_path to 'public' as $$
declare
  v_susc suscripciones;
  v_cuota cuotas;
  v_saldo integer;
  v_monto_cuota integer;
  v_desde date;
  v_pago_id uuid;
begin
  if p_monto is null or p_monto <= 0 then
    raise exception 'JCY: Poné cuánto pagó.';
  end if;
  if p_medio not in ('efectivo', 'transferencia') then
    raise exception 'JCY: Elegí si pagó en efectivo o por transferencia.';
  end if;
  if p_fecha_pago is null or p_fecha_pago > current_date + 1 then
    raise exception 'JCY: La fecha del pago no puede ser futura.';
  end if;

  select * into v_susc from suscripciones where id = p_suscripcion_id for update;
  if not found then
    raise exception 'JCY: No encontramos ese turno de la alumna. Recargá la página.';
  end if;

  select * into v_cuota from cuotas where suscripcion_id = p_suscripcion_id order by vigente_desde desc limit 1;
  if v_cuota.id is not null then
    select v_cuota.monto - coalesce(sum(monto), 0) into v_saldo from pagos where cuota_id = v_cuota.id;
  end if;

  if v_cuota.id is not null and v_saldo > 0 then
    if p_monto > v_saldo then
      raise exception 'JCY: Le quedan % de la cuota actual. Registrá ese monto y después cobrale la cuota siguiente.', formatear_pesos(v_saldo);
    end if;
    insert into pagos (alumna_id, cuota_id, monto, fecha_pago, medio)
    values (v_susc.alumna_id, v_cuota.id, p_monto, p_fecha_pago, p_medio)
    returning id into v_pago_id;
    return v_pago_id;
  end if;

  v_monto_cuota := coalesce(p_monto_cuota, v_susc.monto);
  if v_monto_cuota is null or v_monto_cuota <= 0 then
    raise exception 'JCY: Poné cuánto es la cuota del mes.';
  end if;
  if p_monto > v_monto_cuota then
    raise exception 'JCY: Pagó más que la cuota (%). Revisá el monto.', formatear_pesos(v_monto_cuota);
  end if;

  v_desde := coalesce(
    p_vigente_desde,
    case when v_cuota.id is not null and v_cuota.vence > p_fecha_pago then v_cuota.vence else p_fecha_pago end
  );
  if v_cuota.id is not null and v_desde < v_cuota.vigente_desde then
    raise exception 'JCY: La cuota nueva no puede empezar antes que la anterior (%).', to_char(v_cuota.vigente_desde, 'DD/MM');
  end if;

  insert into cuotas (alumna_id, suscripcion_id, vigente_desde, vence, monto)
  values (v_susc.alumna_id, p_suscripcion_id, v_desde, v_desde + 30, v_monto_cuota)
  returning * into v_cuota;

  insert into pagos (alumna_id, cuota_id, monto, fecha_pago, medio)
  values (v_susc.alumna_id, v_cuota.id, p_monto, p_fecha_pago, p_medio)
  returning id into v_pago_id;
  return v_pago_id;
end $$;

-- Clase suelta (alumnas libres).
create function registrar_pago_clase(p_alumna_id uuid, p_monto integer, p_fecha_pago date, p_medio text)
returns uuid
language plpgsql set search_path to 'public' as $$
declare
  v_pago_id uuid;
begin
  if p_monto is null or p_monto <= 0 then
    raise exception 'JCY: Poné cuánto pagó.';
  end if;
  if p_medio not in ('efectivo', 'transferencia') then
    raise exception 'JCY: Elegí si pagó en efectivo o por transferencia.';
  end if;
  if p_fecha_pago is null or p_fecha_pago > current_date + 1 then
    raise exception 'JCY: La fecha del pago no puede ser futura.';
  end if;
  if not exists (select 1 from alumnas where id = p_alumna_id) then
    raise exception 'JCY: No encontramos a esa alumna. Recargá la página.';
  end if;
  insert into pagos (alumna_id, monto, fecha_pago, medio)
  values (p_alumna_id, p_monto, p_fecha_pago, p_medio)
  returning id into v_pago_id;
  return v_pago_id;
end $$;

create function guardar_extra(
  p_id uuid, p_alumna_id uuid, p_tipo text, p_concepto text, p_monto integer, p_fecha date
) returns uuid
language plpgsql set search_path to 'public' as $$
declare
  v_id uuid := p_id;
  v_pagado integer;
begin
  if p_tipo not in ('evento', 'indumentaria') then
    raise exception 'JCY: Elegí si es un evento o indumentaria.';
  end if;
  if coalesce(trim(p_concepto), '') = '' then
    raise exception 'JCY: Escribí qué es (por ejemplo "Masterclass diciembre" o "Conjunto").';
  end if;
  if p_monto is null or p_monto <= 0 then
    raise exception 'JCY: Poné cuánto sale.';
  end if;

  if v_id is null then
    if not exists (select 1 from alumnas where id = p_alumna_id) then
      raise exception 'JCY: No encontramos a esa alumna. Recargá la página.';
    end if;
    insert into extras (alumna_id, tipo, concepto, monto, fecha)
    values (p_alumna_id, p_tipo, trim(p_concepto), p_monto, coalesce(p_fecha, current_date))
    returning id into v_id;
    return v_id;
  end if;

  select coalesce(sum(monto), 0) into v_pagado from pagos where extra_id = v_id;
  if p_monto < v_pagado then
    raise exception 'JCY: Ya pagó % de este extra: el monto no puede ser menor.', formatear_pesos(v_pagado);
  end if;
  update extras set tipo = p_tipo, concepto = trim(p_concepto), monto = p_monto, fecha = coalesce(p_fecha, fecha)
   where id = v_id;
  if not found then
    raise exception 'JCY: Ese extra ya no existe. Recargá la página.';
  end if;
  return v_id;
end $$;

create function borrar_extra(p_id uuid) returns void
language plpgsql set search_path to 'public' as $$
begin
  if exists (select 1 from pagos where extra_id = p_id) then
    raise exception 'JCY: Este extra tiene pagos cargados. Borrá los pagos primero.';
  end if;
  delete from extras where id = p_id;
  if not found then
    raise exception 'JCY: Ese extra ya no existe. Recargá la página.';
  end if;
end $$;

create function registrar_pago_extra(p_extra_id uuid, p_monto integer, p_fecha_pago date, p_medio text)
returns uuid
language plpgsql set search_path to 'public' as $$
declare
  v_extra extras;
  v_saldo integer;
  v_pago_id uuid;
begin
  if p_monto is null or p_monto <= 0 then
    raise exception 'JCY: Poné cuánto pagó.';
  end if;
  if p_medio not in ('efectivo', 'transferencia') then
    raise exception 'JCY: Elegí si pagó en efectivo o por transferencia.';
  end if;
  if p_fecha_pago is null or p_fecha_pago > current_date + 1 then
    raise exception 'JCY: La fecha del pago no puede ser futura.';
  end if;

  select * into v_extra from extras where id = p_extra_id for update;
  if not found then
    raise exception 'JCY: Ese extra ya no existe. Recargá la página.';
  end if;
  select v_extra.monto - coalesce(sum(monto), 0) into v_saldo from pagos where extra_id = p_extra_id;
  if v_saldo <= 0 then
    raise exception 'JCY: Ese extra ya está pago.';
  end if;
  if p_monto > v_saldo then
    raise exception 'JCY: Le quedan % de este extra. Revisá el monto.', formatear_pesos(v_saldo);
  end if;

  insert into pagos (alumna_id, extra_id, monto, fecha_pago, medio)
  values (v_extra.alumna_id, p_extra_id, p_monto, p_fecha_pago, p_medio)
  returning id into v_pago_id;
  return v_pago_id;
end $$;

-- Las funciones corren con los permisos de quien llama (RLS aplica): solo el usuario autenticado.
revoke all on function etiqueta_turno(turnos) from public, anon;
revoke all on function verificar_cupo_turno(uuid, boolean) from public, anon;
revoke all on function trigger_suscripcion() from public, anon;
revoke all on function trigger_alumna_cupo() from public, anon;
revoke all on function trigger_turno() from public, anon;
revoke all on function guardar_turno(uuid, text, text[], text, integer, integer, boolean, boolean) from public, anon;
revoke all on function guardar_alumna(uuid, text, text, text, text, integer, jsonb) from public, anon;
revoke all on function registrar_pago_cuota(uuid, integer, date, text, date, integer) from public, anon;
revoke all on function registrar_pago_clase(uuid, integer, date, text) from public, anon;
revoke all on function guardar_extra(uuid, uuid, text, text, integer, date) from public, anon;
revoke all on function borrar_extra(uuid) from public, anon;
revoke all on function registrar_pago_extra(uuid, integer, date, text) from public, anon;
grant execute on function etiqueta_turno(turnos), verificar_cupo_turno(uuid, boolean),
  guardar_turno(uuid, text, text[], text, integer, integer, boolean, boolean),
  guardar_alumna(uuid, text, text, text, text, integer, jsonb),
  registrar_pago_cuota(uuid, integer, date, text, date, integer),
  registrar_pago_clase(uuid, integer, date, text),
  guardar_extra(uuid, uuid, text, text, integer, date),
  borrar_extra(uuid),
  registrar_pago_extra(uuid, integer, date, text)
  to authenticated;

-- ---------- Grilla vigente (noviembre 2026). Precios: los carga Yani desde /admin/turnos. ----------

insert into turnos (nombre, dias, horario, cupo) values
  (null,   array['lunes','miercoles','viernes'], '14:00', 13),
  (null,   array['lunes','miercoles','viernes'], '19:30', 13),
  (null,   array['martes','jueves'],             '09:00', 13),
  (null,   array['martes','jueves'],             '15:00', 13),
  ('Kids', array['lunes','miercoles','viernes'], '18:30', 10),
  ('Kids', array['martes','jueves'],             '18:30', 10);
