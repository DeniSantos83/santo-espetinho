begin;

alter table public.produtos
  add column if not exists foto_url text
    check (length(foto_url) <= 2048 and foto_url ~ '^https://[^[:space:]]+$');

create or replace function public.listar_cardapio_publico_com_fotos()
returns table (
  id uuid,
  nome text,
  descricao text,
  preco numeric,
  categoria_id uuid,
  categoria text,
  foto_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  select item.*,
    (select p.foto_url from public.produtos as p where p.id = item.id)
  from public.listar_cardapio_publico() as item
  where item.categoria_id <> '0fecd1e1-4340-4417-873a-de8aaade05c2'::uuid;
$$;

revoke all on function public.listar_cardapio_publico_com_fotos() from public;
grant execute on function public.listar_cardapio_publico_com_fotos() to anon, authenticated;

commit;
