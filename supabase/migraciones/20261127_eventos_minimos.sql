-- Cobros Yani: eventos mínimos vinculados a los extras de las alumnas.
--
-- El módulo de eventos viejo (tabla `eventos` con flyer, profesoras, sponsors
-- y página pública) se ocultó del panel y del sitio; sus tablas quedan sin
-- tocar. Los eventos nuevos son internos y van en `eventos_cobro`: nombre,
-- dirección, fecha, hora, valor y transporte opcional (salida, cupo, valor).
--
-- Un extra tipo evento puede apuntar a uno de estos eventos (`extras.evento_id`)
-- y marcar si va en el transporte (`extras.con_transporte`), que ocupa un lugar
-- del cupo. Una alumna se anota una sola vez por evento.
--
-- Migración solo aditiva: la versión publicada de la app sigue funcionando.

create table eventos_cobro (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (length(trim(nombre)) > 0),
  direccion text not null check (length(trim(direccion)) > 0),
  fecha date not null,
  hora text check (hora is null or hora ~ '^\d{2}:\d{2}$'),
  valor integer not null check (valor >= 0),
  transporte boolean not null default false,
  transporte_salida text,
  transporte_cupo integer check (transporte_cupo is null or transporte_cupo between 1 and 200),
  transporte_valor integer check (transporte_valor is null or transporte_valor >= 0),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (not transporte or (transporte_cupo is not null and transporte_valor is not null))
);
create index eventos_cobro_fecha_idx on eventos_cobro (fecha desc);
comment on table eventos_cobro is 'Eventos internos para cobrar a las alumnas (masterclasses, salidas). Reemplaza en el panel al módulo de eventos viejo (tabla eventos).';

alter table eventos_cobro enable row level security;
create policy "admin gestiona eventos_cobro" on eventos_cobro for all to authenticated using (true) with check (true);
revoke all on eventos_cobro from anon;

alter table extras add column evento_id uuid references eventos_cobro(id) on delete restrict;
alter table extras add column con_transporte boolean not null default false;
alter table extras add constraint extras_evento_es_tipo_evento check (evento_id is null or tipo = 'evento');
alter table extras add constraint extras_transporte_con_evento check (not con_transporte or evento_id is not null);
create unique index extras_alumna_evento_key on extras (alumna_id, evento_id) where evento_id is not null;
create index extras_evento_idx on extras (evento_id) where evento_id is not null;

-- Crear o editar un evento. Al editar, el nombre y la fecha se copian a los
-- extras de las anotadas (sus montos no cambian: pueden tener pagos).
create function guardar_evento_cobro(
  p_id uuid, p_nombre text, p_direccion text, p_fecha date, p_hora text, p_valor integer,
  p_transporte boolean, p_transporte_salida text, p_transporte_cupo integer, p_transporte_valor integer
) returns uuid
language plpgsql set search_path to 'public' as $$
declare
  v_id uuid := p_id;
  v_con_transporte integer;
begin
  if coalesce(trim(p_nombre), '') = '' then
    raise exception 'JCY: Poné el nombre del evento.';
  end if;
  if coalesce(trim(p_direccion), '') = '' then
    raise exception 'JCY: Poné la dirección.';
  end if;
  if p_fecha is null then
    raise exception 'JCY: Elegí la fecha.';
  end if;
  if p_hora is not null and p_hora !~ '^\d{2}:\d{2}$' then
    raise exception 'JCY: Poné la hora, por ejemplo 14:30.';
  end if;
  if p_valor is null or p_valor < 0 then
    raise exception 'JCY: Poné cuánto sale (0 si es gratis).';
  end if;
  if coalesce(p_transporte, false) then
    if p_transporte_cupo is null or p_transporte_cupo < 1 or p_transporte_cupo > 200 then
      raise exception 'JCY: Poné el cupo del transporte.';
    end if;
    if p_transporte_valor is null or p_transporte_valor < 0 then
      raise exception 'JCY: Poné cuánto sale el transporte (0 si está incluido).';
    end if;
  end if;

  if v_id is null then
    insert into eventos_cobro (nombre, direccion, fecha, hora, valor, transporte, transporte_salida, transporte_cupo, transporte_valor)
    values (trim(p_nombre), trim(p_direccion), p_fecha, p_hora, p_valor, coalesce(p_transporte, false),
            case when p_transporte then nullif(trim(p_transporte_salida), '') end,
            case when p_transporte then p_transporte_cupo end,
            case when p_transporte then p_transporte_valor end)
    returning id into v_id;
    return v_id;
  end if;

  perform 1 from eventos_cobro where id = v_id for update;
  if not found then
    raise exception 'JCY: Ese evento ya no existe. Recargá la página.';
  end if;
  select count(*) into v_con_transporte from extras where evento_id = v_id and con_transporte;
  if not coalesce(p_transporte, false) and v_con_transporte > 0 then
    raise exception 'JCY: Hay % anotada(s) en el transporte. Sacalas del transporte antes de quitarlo.', v_con_transporte;
  end if;
  if coalesce(p_transporte, false) and p_transporte_cupo < v_con_transporte then
    raise exception 'JCY: Ya hay % anotadas en el transporte: el cupo no puede ser menor.', v_con_transporte;
  end if;

  update eventos_cobro set
    nombre = trim(p_nombre),
    direccion = trim(p_direccion),
    fecha = p_fecha,
    hora = p_hora,
    valor = p_valor,
    transporte = coalesce(p_transporte, false),
    transporte_salida = case when p_transporte then nullif(trim(p_transporte_salida), '') end,
    transporte_cupo = case when p_transporte then p_transporte_cupo end,
    transporte_valor = case when p_transporte then p_transporte_valor end,
    actualizado_en = now()
  where id = v_id;

  update extras set concepto = trim(p_nombre), fecha = p_fecha where evento_id = v_id;
  return v_id;
end $$;

-- Borrar un evento solo si nadie está anotada.
create function borrar_evento_cobro(p_id uuid) returns void
language plpgsql set search_path to 'public' as $$
begin
  if exists (select 1 from extras where evento_id = p_id) then
    raise exception 'JCY: Hay alumnas anotadas a este evento. Sacalas primero (desde su ficha).';
  end if;
  delete from eventos_cobro where id = p_id;
  if not found then
    raise exception 'JCY: Ese evento ya no existe. Recargá la página.';
  end if;
end $$;

-- Anotar a una alumna a un evento (crea o edita su extra). Si p_monto es null
-- se calcula: valor del evento + transporte si va. El transporte respeta el cupo.
create function guardar_extra_evento(
  p_id uuid, p_alumna_id uuid, p_evento_id uuid, p_con_transporte boolean, p_monto integer default null
) returns uuid
language plpgsql set search_path to 'public' as $$
declare
  v_id uuid := p_id;
  v_evento eventos_cobro;
  v_extra extras;
  v_monto integer;
  v_ocupados integer;
  v_pagado integer := 0;
begin
  -- Bloquea el evento: dos anotaciones a la vez no pasan el cupo del transporte.
  select * into v_evento from eventos_cobro where id = p_evento_id for update;
  if not found then
    raise exception 'JCY: Ese evento ya no existe. Recargá la página.';
  end if;
  if v_id is null and not exists (select 1 from alumnas where id = p_alumna_id) then
    raise exception 'JCY: No encontramos a esa alumna. Recargá la página.';
  end if;

  if v_id is not null then
    select * into v_extra from extras where id = v_id for update;
    if not found then
      raise exception 'JCY: Ese extra ya no existe. Recargá la página.';
    end if;
    if v_extra.evento_id is distinct from p_evento_id then
      raise exception 'JCY: No se puede cambiar el evento de un extra. Borralo y cargá el otro.';
    end if;
    select coalesce(sum(monto), 0) into v_pagado from pagos where extra_id = v_id;
  elsif exists (select 1 from extras where alumna_id = p_alumna_id and evento_id = p_evento_id) then
    raise exception 'JCY: Ya está anotada a %.', v_evento.nombre;
  end if;

  if coalesce(p_con_transporte, false) then
    if not v_evento.transporte then
      raise exception 'JCY: % no tiene transporte.', v_evento.nombre;
    end if;
    select count(*) into v_ocupados from extras
     where evento_id = p_evento_id and con_transporte and (v_id is null or id <> v_id);
    if v_ocupados >= v_evento.transporte_cupo then
      raise exception 'JCY: El transporte ya está completo (%/%).', v_ocupados, v_evento.transporte_cupo;
    end if;
  end if;

  v_monto := coalesce(p_monto, v_evento.valor + case when p_con_transporte then coalesce(v_evento.transporte_valor, 0) else 0 end);
  if v_monto <= 0 then
    raise exception 'JCY: El total da $0: si es gratis no hace falta cargarlo como extra.';
  end if;
  if v_monto < v_pagado then
    raise exception 'JCY: Ya pagó %: el monto no puede ser menor.', formatear_pesos(v_pagado);
  end if;

  if v_id is null then
    insert into extras (alumna_id, tipo, concepto, monto, fecha, evento_id, con_transporte)
    values (p_alumna_id, 'evento', v_evento.nombre, v_monto, v_evento.fecha, p_evento_id, coalesce(p_con_transporte, false))
    returning id into v_id;
  else
    update extras set monto = v_monto, con_transporte = coalesce(p_con_transporte, false),
                      concepto = v_evento.nombre, fecha = v_evento.fecha
     where id = v_id;
  end if;
  return v_id;
end $$;

revoke all on function guardar_evento_cobro(uuid, text, text, date, text, integer, boolean, text, integer, integer) from public, anon;
revoke all on function borrar_evento_cobro(uuid) from public, anon;
revoke all on function guardar_extra_evento(uuid, uuid, uuid, boolean, integer) from public, anon;
grant execute on function guardar_evento_cobro(uuid, text, text, date, text, integer, boolean, text, integer, integer),
  borrar_evento_cobro(uuid), guardar_extra_evento(uuid, uuid, uuid, boolean, integer) to authenticated;
