-- Impede duas cobranças de Checkout simultâneas para uma mesma comanda.
create or replace function public.infinitepay_evitar_checkout_duplicado()
returns trigger language plpgsql set search_path = ''
as $$
begin
 if new.meio='checkout' and new.comanda_id is not null and exists (
   select 1 from public.infinitepay_tentativas t
   where t.comanda_id=new.comanda_id and t.meio='checkout'
     and t.status='pendente' and t.criado_em>now()-interval '25 minutes'
 ) then
   raise exception 'Já existe um checkout pendente para esta comanda. Reutilize o link existente ou aguarde sua expiração.';
 end if;
 return new;
end $$;
drop trigger if exists trg_infinitepay_evitar_duplicado on public.infinitepay_tentativas;
create trigger trg_infinitepay_evitar_duplicado
before insert on public.infinitepay_tentativas
for each row execute function public.infinitepay_evitar_checkout_duplicado();
revoke all on function public.infinitepay_evitar_checkout_duplicado() from public,anon,authenticated;
