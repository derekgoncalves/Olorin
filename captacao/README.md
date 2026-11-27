# Captação Olorin

Sistema pequeno, em Node.js e sem banco de dados, que roda três caminhos de captação com o Claude por trás:

1. **Fila semiautomática no WhatsApp comum (chip de prospecção).** Escolhe as empresas da base de Curitiba e região pela nota e alterna 3 abordagens de primeira mensagem sem apontar defeito (prévia de presente, vizinho da região, pergunta sobre o cliente); o painel mostra a taxa de resposta de cada uma. O Claude reescreve cada mensagem para não repetir texto e o painel gera o link `wa.me`. O Raio-X do site fica só como nota interna. O Derek toca em enviar. A cadência de 14 dias (ligação, Raio-X, e-mail, visita, despedida) aparece no dia certo. Ritmo seguro: 5, depois 10, depois 15 por dia.
2. **Agente no WhatsApp oficial (API da Meta).** Só responde quem escreveu primeiro. Segue o roteiro do manual: pergunta fácil, faixa de preço cedo, proposta de 1 página ou ligação de 15 minutos. Avisa a equipe no celular (ntfy) quando alguém aceita ou pede gente. Responder pelo painel ou pelo celular (coexistência) pausa o robô.
3. **E-mail frio** de um domínio secundário: 3 e-mails em 10 dias, ritmo de aquecimento (10, 20, 30, 40 por dia), espalhados no expediente, com descadastro em 1 clique e leitura da caixa de entrada (resposta para a sequência e avisa; SAIR vira Não contatar).

Nada aqui usa automação não oficial do WhatsApp.

## Rodar no computador

```bash
cd captacao
npm install
cp .env.exemplo .env   # preencha o que tiver; o resto pode ficar vazio
npm run importar -- ../caminho/base-completa-curitiba-rmc-2026-11-27.csv
npm start              # painel em http://localhost:3000/painel
```

Sem `ANTHROPIC_API_KEY`, o sistema usa os modelos prontos do manual. Sem a API do WhatsApp, o robô fica desligado e o resto funciona.

## Testes

```bash
npm run teste -- caminho/amostra.csv
```

Sobe imitações das APIs do Claude, da Meta e do ntfy e confere fila, ações, Raio-X, webhook (assinatura), agente, avisos, e-mail e descadastro. Não gasta nada.

## Arquivos

- `servidor.js`: rotas (painel, `/webhook`, `/sair`, `/api/*`) e rotina de 5 em 5 minutos
- `lib/base.js`: importação e nota das empresas; `lib/raiox.js`: checagem do site
- `lib/mensagens.js`: textos do manual e chamadas ao Claude; `lib/fila.js`: fila e cadência
- `lib/agente.js`: agente do WhatsApp; `lib/whatsapp.js`: API da Meta; `lib/avisos.js`: ntfy e e-mail
- `lib/email.js`: e-mail frio; `config/oferta.json`: faixas (só as `"aprovado": true` entram na conversa)
- `config/prompt-agente.md`: instruções do agente (pode editar sem mexer no código)

Passo a passo de implantação para o Derek: `/mnt/project-files/captacao/PASSO-A-PASSO.txt` nos arquivos do projeto.
