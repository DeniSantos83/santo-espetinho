begin;

create or replace function public.listar_cardapio_publico()
returns table (
  id uuid,
  nome text,
  descricao text,
  preco numeric,
  categoria_id uuid,
  categoria text
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.nome::text, p.descricao::text, p.preco::numeric, c.id, c.nome::text
  from public.produtos as p
  join public.categorias as c on c.id = p.categoria_id
  where p.ativo is true
    and p.disponivel is distinct from false
    and c.ativa is true
    and (p.estoque_disponivel is null or p.estoque_disponivel > 0)
  order by c.ordem nulls last, c.nome, c.id, p.nome, p.id;
$$;

revoke all on function public.listar_cardapio_publico() from public;
grant execute on function public.listar_cardapio_publico() to anon, authenticated;

commit;
