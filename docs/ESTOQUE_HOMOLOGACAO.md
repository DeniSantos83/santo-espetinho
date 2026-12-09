# Estoque e comandas

## Registro de 9 de dezembro de 2026

- A análise iniciou em `6f0b1a4`, 36 commits à frente de `main` (`67f17c1`). O projeto Supabase configurado no aplicativo foi conferido por consultas ao catálogo em modo somente leitura. O PostgreSQL de produção é 17. O gatilho de baixa já existia em `comanda_itens` e o RPC de transferência entre comandas chamado pela interface estava ausente do catálogo.
- A migração candidata reaproveita esse gatilho e preserva o saldo atual. Ela registra baixas futuras, vincula devoluções aos lotes da baixa física e mantém registro das retiradas sem devolução. Itens anteriores à migração podem ser retirados sem devolução. Uma devolução exige uma baixa rastreável para todas as unidades que serão devolvidas.
- Administradores e gerentes executam reposição, histórico e devolução. O garçom conserva a retirada sem devolução. As rotinas de transferência e junção mantêm os IDs dos itens quando eles mudam inteiros de comanda. A transferência parcial de itens sem controle de preparo divide o lote físico sem uma segunda baixa. Para itens com controle de preparo, a interface aceita transferência integral e encaminha as pendências de preparo à comanda de destino.
- O fechamento convencional e o cancelamento da última comanda de um grupo liberam as mesas na mesma transação. O fechamento conserva a regra de não baixar estoque novamente. Vendas de balcão continuam usando o RPC e as formas convencionais existentes.
- A reposição guarda a solicitação localmente, sincroniza abas do mesmo navegador e retoma uma tentativa com o mesmo ID. Operações feitas em navegadores, dispositivos ou contas diferentes continuam sendo solicitações distintas. Os navegadores usados no balcão precisam oferecer Web Locks em contexto seguro.

## Commits de implementação

- `eb85079` Sincronização das reposições pendentes.
- `ef656db` Integração transacional de estoque com comandas, migração candidata e testes.
- `893fb7b` Rotinas privilegiadas de estoque restritas ao esquema privado.

## Evidências

| Verificação | Resultado |
|---|---|
| Build do Vite e lint | Build aprovado. Lint executado com avisos existentes e sem erros. |
| Suíte isolada original, PostgreSQL 17 | Reposição idempotente, reposições concorrentes, venda concorrente com reposição, venda de balcão, rollback de venda com estoque insuficiente e estorno aprovados. |
| Estrutura derivada do catálogo, PostgreSQL 17 | Migração atômica e dados sintéticos. Validados RLS, acesso de gestor e garçom, usuário inativo, item legado, baixa de estoque-base, retirada com e sem devolução, divisão de item entre comandas, transferência, junção, totais, liberação de mesas, venda de balcão em dinheiro e reposição repetida. |
| Restauração local | Backup lógico da base sintética antes da migração, restauração em outro banco e reaplicação da migração. Saldo, item antigo e usuários preservados. |
| Chromium automatizado | Formulário em largura móvel, disputa entre abas, recuperação após falha de resposta e chamadas de retirada parcial com e sem devolução. HTTP interceptado e separado dos testes reais de SQL. |

A estrutura derivada cobre o recorte convencional do banco. Ela usa registros sintéticos e não substitui a restauração de um backup atual nem a verificação do aplicativo em um Supabase de homologação. A integração InfinitePay permaneceu fora das alterações e dos testes.

## Catálogo para conferência

| Grupo | Variações |
|---|---|
| Refrigerante em lata | Coca-Cola, Coca-Zero, Guaraná, Guaraná Zero e Fanta |
| Suco | Maracujá, goiaba, laranja e acerola |

O catálogo consultado contém `Coca cola`, `Coca-cola 1 litro` e `Suco copo 400ml`. Confirme quais cadastros existentes correspondem às variantes, o preço de venda, o saldo físico inicial e o fator de cada embalagem. Preserve os IDs existentes nos cadastros que forem renomeados. Cada sabor ou bebida com inventário próprio deve ter um estoque independente. Use a mesma base quando a unidade, o fardo e a caixa representarem a mesma mercadoria física.

## Preparação da publicação

1. Registrar os SHAs do GitHub Pages atual e do candidato e guardar a configuração de publicação. Conferir o commit candidato no workflow de estoque. Realizar o teste funcional de ponta a ponta em um Supabase de homologação com um backup restaurado ou uma cópia de estrutura e dados sanitizados. Conferir login, perfis, atualização da PWA, entrada e histórico, venda convencional de balcão e todo o percurso de comandas.
2. Confirmar o backup ou ponto recuperável atual no painel do Supabase e testar a recuperação em outro banco. Com acesso PostgreSQL autorizado e conexão direta ou pelo pooler em modo sessão, criar um arquivo lógico com `pg_dump --format=custom`, usando o serviço de conexão e credenciais do ambiente seguro. Validar o arquivo com `pg_restore --list` e uma restauração em destino vazio. Manter o arquivo fora do Git, com acesso restrito. Um dump lógico da base da aplicação não substitui o backup gerenciado do projeto.
3. Em janela sem lançamentos, anotar saldos, contagens de produtos, comandas abertas, usuários e pagamentos. Conferir se há retiradas, vendas ou reposições com resposta pendente. Atualizar os clientes PWA após a publicação antes de reabrir as operações. Os clientes antigos ainda tentam algumas escritas diretas que as novas proteções passam a exigir por RPC.
4. Gerar o SQL com `bash supabase/montar_migracao_estoque.sh > migracao_estoque.sql`. Aplicar somente esse arquivo, uma vez, com `psql -X -v ON_ERROR_STOP=1 -f migracao_estoque.sql` na conexão de produção previamente verificada. Ele valida o gatilho de baixa e executa as mudanças em uma transação com limite de espera por bloqueio. Não rodar as propostas individualmente.
5. Comparar os totais e saldos anteriores com os posteriores antes de receber novas operações. Conferir as permissões e a resolução de RPCs no Supabase. Integrar a branch em `main` para acionar GitHub Pages. Verificar o SHA publicado em desktop e celular após o deploy e testar a atualização de uma instalação PWA existente. Retomar o atendimento quando o aplicativo carregar com o banco migrado.

## Recuperação

- Antes do `COMMIT`, falhas de SQL revertem a migração inteira. Confirme estado e SHA antes de tentar de novo.
- Depois do `COMMIT`, se o deploy falhar, mantenha a janela de manutenção. Priorize corrigir e publicar uma versão do frontend compatível com o esquema já aplicado. Evite usar um cliente antigo para retirar itens, pois ele contorna o registro de lotes se as proteções forem removidas.
- Se for preciso voltar o aplicativo, publique o artefato da SHA conhecida e confira a PWA. Preserve o banco e o histórico. Se houve movimentação após o corte, exporte o histórico, concilie as vendas, comandas, saldos e reposições e prepare uma correção que preserve essas operações. Uma restauração integral para o horário do corte exige aprovação específica, ensaio em destino separado e controle dos dados posteriores ao ponto restaurado.

## Pendências de publicação

- Confirmar um backup recuperável de produção e disponibilizar um ambiente Supabase separado para o teste de ponta a ponta.
- Confirmar os dados comerciais das variações antes do cadastro em produção.
- Executar o corte, integrar à `main`, publicar e verificar o GitHub Pages após a homologação.
