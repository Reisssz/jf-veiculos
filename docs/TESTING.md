# Checklist de testes manuais

Use o `seed.sql` e pelo menos dois usuários (admin e vendedor) em duas empresas diferentes.

## Autenticação e acesso
- [ ] Cadastro cria empresa + administrador e entra no dashboard
- [ ] Login com senha errada mostra “E-mail ou senha incorretos”
- [ ] Recuperação de senha envia e-mail e `/redefinir-senha` salva a nova senha
- [ ] Recarregar a página mantém a sessão
- [ ] Rota sem permissão (ex.: vendedor em `/financeiro`) volta ao dashboard
- [ ] **RLS:** usuário da empresa B não vê veículos/clientes da empresa A (nem por URL direta)
- [ ] Vendedor só vê as próprias negociações; mecânico não vê Financeiro
- [ ] Usuário comum não consegue alterar o próprio perfil (`role`) pelo console

## Estoque
- [ ] Criar carro e moto; placa/chassi duplicados são recusados
- [ ] Upload de 3 fotos: comprime, gera thumbnail, define capa, exclui
- [ ] Avaria: arrastar área sobre a foto, salvar, editar, marcar reparado, excluir
- [ ] Enviar CRLV com validade vencida → badge “Vencido”
- [ ] Lançar custo manual e ver margem projetada mudar
- [ ] Veículo com > 60 dias exibe alerta; filtro “parados” funciona
- [ ] Exportar PDF/XLSX/CSV da lista filtrada

## Negociação e troca
- [ ] Criar negociação, avançar etapas e ver a linha do tempo
- [ ] Adicionar troca (veículo aparece no estoque “em preparação”)
- [ ] Fechar venda: veículo vendido, comissão criada, parcelas geradas, lucro líquido correto
- [ ] Troca de valor maior que a venda gera conta **a pagar** de devolução
- [ ] Cancelar venda reverte status, comissão e contas pendentes
- [ ] Contrato PDF abre com dados do cliente, veículo, troca e parcelas

## Financeiro e oficina
- [ ] Conta a pagar com 3 parcelas e recorrência mensal; pagar gera lançamento e próxima conta
- [ ] Conta vencida aparece em vermelho e gera notificação
- [ ] Fluxo de caixa diário/semanal/mensal/anual e DRE batem com os lançamentos
- [ ] Importar extrato CSV, conciliar sugestão e criar lançamento a partir de linha sem par
- [ ] OS: adicionar itens com NF, concluir → custo aparece na aba Custos do veículo; reabrir remove

## Clientes, relatórios e configurações
- [ ] CPF/CNPJ inválidos são recusados; máscara aplicada
- [ ] Follow-up com data aparece em “Follow-ups pendentes”
- [ ] Cada um dos 7 relatórios gera e exporta em PDF (com logo), XLSX e CSV
- [ ] Alterar comissão padrão e logo reflete nas próximas vendas/relatórios
- [ ] Convidar usuário (Edge Function) e logar com ele
- [ ] Auditoria mostra criação/alteração com IP; backup JSON/XLSX baixa

## UX
- [ ] Modo escuro persiste após recarregar; sidebar recolhe e lembra a escolha
- [ ] `Ctrl+K` busca páginas, veículos (placa) e clientes
- [ ] Layout correto em 360 px, 768 px e 1280 px
- [ ] Navegação por teclado nos modais, abas e tabelas; leitor de tela anuncia erros
- [ ] Lighthouse (produção) ≥ 90 em Performance e Acessibilidade
