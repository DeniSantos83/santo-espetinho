# InfinitePay — implantação segura

A integração do sistema Nova Espetaria Bar possui dois módulos:

1. **Checkout Integrado**: gera link real de Pix/cartão, recebe notificação pela Edge Function e **consulta payment_check** antes de atualizar o faturamento. Comanda ou venda avulsa permanece pendente até confirmação oficial. Se itens ou total mudarem depois do link, o valor pago é preservado com status `revisao` para conciliação; não é fechado automaticamente.
2. **InfiniteTap NFC**: abre o aplicativo InfinitePay por deeplink em um celular compatível com NFC. **O PWA web não possui retorno nativo verificável; não fecha contas automaticamente**. Só use o fechamento convencional após conferir a aprovação na conta do estabelecimento.

## Habilitar checkout na conta do bar
No painel InfinitePay, habilite Checkout Integrado e gere a API Key na conta **do próprio estabelecimento**. Sem configurar as variáveis abaixo os botões apenas mostram uma mensagem e **não criam cobranças**.

Defina em Supabase > Project Settings > Edge Functions > Secrets:
- `INFINITEPAY_HANDLE`: InfiniteTag da loja, sem `$`.
- `INFINITEPAY_API_KEY`: chave privada `inchk_...`, nunca em React, .env do Vite, Git ou chat.
- `INFINITEPAY_RETURN_URL`: `https://denisantos83.github.io/santo-espetinho/` (opcional).

A função `infinitepay-integracao` deve estar publicada com `verify_jwt: false` **porque o webhook é público**, mas todas as ações de usuários validam JWT do Supabase e as funções financeiras exigem `service_role`. Não abra acesso direto à tabela `infinitepay_tentativas`.

## Conferência
- Validar um Checkout real de baixo valor **apenas em ambiente controlado**. InfinitePay não disponibiliza sandbox para Checkout.
- Confirmar que a comanda não é fechada antes de `payment_check` retornar `paid: true`.
- Verificar idempotência do mesmo webhook e o lançamento único em `pagamentos`.
- Conferir conta alterada enquanto o checkout estiver pendente: deve ficar em `revisao`, não fechar.
- Confirmar cartão recusado e checkout abandonado: **sem** finalizar venda.
- No InfiniteTap, testar em celular Android com NFC e app InfinitePay atualizado. O redirecionamento de volta ao PWA não é garantido; a confirmação de pagamento é manual.

## Limitações atuais
- O Checkout Integrado não disponibiliza Pix copia-e-cola/QR diretamente para exibir na interface; o usuário abre o checkout.
- InfiniteTap está no modo assistido, sem confirmação automática de aprovação.
- Não existe conciliação de estornos pela API nesse MVP.
- O checkout exige internet, inclusive para verificar pagamento.
- Para cancelar um link criado sem expirar, é necessário conferir a conta; esta integração exige chave de API e gera links com validade de 20 minutos e uso único.
