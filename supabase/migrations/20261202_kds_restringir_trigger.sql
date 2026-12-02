-- Impede chamadas diretas da função de trigger via API REST.
revoke all on function public.kds_espelhar_item() from public, anon, authenticated;
