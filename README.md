# Margem Comum

Onde houve alagamento em Mogi das Cruzes? Quem divulgou a informação e quando? O Margem Comum reúne relatos por bairro, notícias locais, referências públicas e canais de ajuda em uma interface para computador e celular. É uma iniciativa comunitária independente, gratuita e sem fins lucrativos.

**O mapa não acompanha emergências em tempo real.** Um ponto representa um bairro, sem delimitar a área inundada. A ausência de relatos não permite concluir que uma via está livre. O formulário não aciona socorro. Consulte os [canais da Prefeitura](https://www.mogidascruzes.sp.gov.br/).

## Rodar no WSL ou Linux

Use Node.js **24.22.3** e npm. A aplicação atende a interface e a API na mesma origem. O SQLite vem com o Node, sem necessidade de Docker ou de outro servidor. Para uma cópia nova, execute

```bash
git clone https://github.com/rfsants001/margem-comum.git
cd margem-comum
# Se usa fnm, instale ou selecione a versão registrada no projeto
fnm install 24.22.3
fnm use 24.22.3
npm ci
npm start
```

Abra [localhost:4300](http://localhost:4300). O primeiro acesso ao servidor cria `var/hub.sqlite` com o acervo inicial. Use Ctrl+C para encerrar. Para testar a leitura e o envio local, basta a aplicação rodando. Nenhuma credencial externa é necessária.

| Comando            | Uso                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `npm start`        | Compila a interface, compacta os arquivos e inicia o servidor local                                                 |
| `npm run serve`    | Inicia com a última compilação                                                                                      |
| `npm run dev`      | Recompila durante o desenvolvimento e reinicia a API ao editar o servidor. Recarregue a página para ver as mudanças |
| `npm run check`    | Confere os tipos, executa os testes de API, dados e backup e compila a interface                                    |
| `npm run test:e2e` | Exercita a aplicação compilada no Chromium com armazenamento temporário na porta 4382                               |

### Testar a revisão

1. No terminal privado do servidor, execute `npm run admin:setup` **uma vez**. O comando gera a senha e a chave do autenticador. Guarde a senha em um gerenciador e cadastre a chave TOTP no aplicativo autenticador com 6 dígitos, período de 30 segundos e SHA-1. O comando recusa sobrescrever uma conta existente.
2. Inicie ou reinicie o servidor. Abra [o mapa](http://localhost:4300/), busque `08770-500` e selecione a Rua Vereador Sidney da Silva Rocha. A consulta mostra os registros do bairro Ponte Grande.
3. Use **Relatar ocorrência**, selecione uma localização do cadastro, o que observou e o horário aproximado. Apenas uma confirmação de recebimento aparece. O envio permanece na fila privada.
4. Abra [Sobre → Acesso da moderação](http://localhost:4300/#revisao). Entre com a senha e um código novo. Confira lugar, horário, fonte e privacidade antes de decidir. Você pode descartar, publicar separadamente ou associar uma observação posterior ao mesmo trecho e tipo.
5. Em **Publicações**, use **Reverter** para recuperar a versão anterior ou ocultar um registro avulso. Você pode usar esse recurso para retirar o relato de teste. Encerre a sessão em **Sair**.

O piloto tem uma conta de moderação local. O arquivo `var/admin.json` contém o derivado da senha e o segredo do autenticador. Proteja seu acesso e mantenha a recuperação da conta separada dos backups do banco. Sem esse arquivo o painel permanece fechado.

### Notícias e curadoria

A aba **Adicionar fonte** recebe um link HTTPS e um resumo autoral. A moderação confere manualmente a publicação original da Prefeitura, da Defesa Civil de SP, da SP Águas ou dos veículos cadastrados em [shared/model.ts](shared/model.ts). O servidor restringe os domínios e não baixa as páginas enviadas. Não há coleta em redes sociais.

- Registros comunitários continuam identificados como tais depois da aprovação.
- Confira a diferença entre observação, publicação e conferência. Um anúncio de atendimento futuro não comprova que o serviço já abriu. Água baixando não comprova liberação de via.
- Uma atualização exige vínculo de bairro, trecho e tipo, além de observação posterior. Encerramentos e reaberturas exigem fonte oficial. Ao faltar evidência, mantenha o item em análise ou descarte.
- O acervo inicial contém 13 registros históricos de 11 bairros com fontes jornalísticas de 15 a 17 de dezembro de 2026. Os registros incluem [interdições](https://noticiasdemogi.com.br/chuva-provoca-alagamentos-transbordamento-de-corregos-e-interdicao-de-vias-em-mogi-das-cruzes/), [ocorrências por bairro](https://www.diariodesuzano.com.br/2026/12/17/alto-tiete-acolhe-100-pessoas-em-abrigos-por-conta-das-chuvas.html) e [acolhimento](https://www.odiariodemogi.net.br/alto-tiete/apos-chuvas-mogi-tem-48-familias-atendidas-e-mantem-forca-tarefa-com-mais-de-200-funcionarios/). As fontes e datas estão em cada ficha. A carga inicial preserva alterações existentes no banco.
- Chuva e nível dos rios servem de contexto. **Canais de ajuda** dá acesso ao [Cemaden](https://mapainterativo.cemaden.gov.br/) e à [SP Águas](https://hub.spaguas.sp.gov.br/). As medições não são sincronizadas automaticamente.

## Configuração opcional

A aplicação usa variáveis do processo ou um arquivo local `.env` na raiz. Evite gravar credenciais no histórico de comandos. No Linux, restrinja o arquivo com `chmod 600 .env`. Reinicie o servidor após alterações.

| Variável                                 | Efeito                                                                                                                      |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `PORT`, `DATA_DIR`                       | Porta e diretório de dados. Padrões de 4300 e `var`                                                                         |
| `OPENAI_API_KEY`, `AI_DAILY_LIMIT`       | Ativam a IA apenas quando a chave e um limite positivo de chamadas por dia UTC estiverem definidos                          |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` | Ativam a proteção antispam do formulário. Configure o domínio autorizado no provedor                                        |
| `NODE_ENV`, `PUBLIC_ORIGIN`              | Em `production`, exige origem HTTPS exata, sem barra final. Sem o par de chaves do Turnstile, novos relatos ficam suspensos |
| `BACKUP_KEY`                             | Chave aleatória de 32 bytes, em 64 caracteres hexadecimais, para cifrar e restaurar o banco                                 |

### IA sob demanda

A moderação pode clicar em **Analisar com IA** antes da decisão. A [Responses API](https://developers.openai.com/api/docs/guides/structured-outputs) usa [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) sem ferramentas, com `store: false`, resposta limitada a 300 tokens e formato validado. O modelo recebe os campos selecionados do rascunho original, um trecho opcional de até 1.800 caracteres e até três registros públicos do bairro. Remova dados pessoais na entrada. O modelo não recebe identificadores de rede nem acesso ao sistema.

A resposta deve apontar um trecho literal verificável. Uma sugestão válida é reutilizada enquanto o item estiver na fila. A cota é consumida por tentativa, inclusive em falhas. Ela limita chamadas, sem estabelecer valor financeiro máximo. Um erro ou uma recusa mantém o item disponível para revisão manual. A aplicação não publica por decisão do modelo.

### Dados e segurança

O Angular Material fornece menus, seletores e diálogos. O Leaflet exibe um mapa local, sem enviar consultas de endereço a terceiros. O cadastro da Prefeitura é de julho de 2023, com 2.994 CEPs e 107 bairros. Pode haver ruas ausentes. O desenho de vias e áreas verdes do OpenStreetMap cobre o núcleo urbano. Nas demais áreas, use os limites de bairros e a lista. Consulte os [créditos e as fontes cartográficas](public/data/NOTICE.txt).

A API em Fastify valida os valores e o vínculo entre bairro e CEP, limita frequência e tamanho dos envios, verifica origem e usa consultas parametrizadas. Sessões administrativas duram uma hora e terminam ao reiniciar o processo. O serviço consulta o IP para limitar frequência, sem gravar o endereço bruto nos relatos. A [verificação do Turnstile](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/) confere resultado, domínio e ação. Pendências expiram após 30 dias e decisões de auditoria após 90 dias. Boletins, versões, publicações ocultas e backups têm retenção separada.

**Uso local.** O servidor escuta em `127.0.0.1`. Mantenha o modo local restrito à máquina de teste. Antes de abrir ao público, valide HTTPS, proxy e identificação de rede, proteção antispam, políticas de retenção, canal de correção, recuperação de conta e cobertura da moderação. Os testes simulam as respostas externas da IA e do antispam.

### Backup e restauração

Com `BACKUP_KEY` definida e o banco inicializado, execute `npm run backup`. Uma cópia autenticada por AES-256-GCM é criada no diretório de dados. Guarde a chave separadamente. Para recuperar o conteúdo, indique o arquivo gerado e um **destino novo**. Por exemplo, ajustando o nome da cópia, execute

```bash
node --env-file-if-exists=.env server/restore.ts var/backup-EXEMPLO.enc var/recuperado.sqlite
```

O comando confere a integridade e recusa sobrescrever arquivos. Confira os dados restaurados antes de substituir o banco em uso. A cópia cobre apenas o SQLite.

## Desenvolvimento e testes

O tema fica em [src/ui/_theme.scss](src/ui/_theme.scss). Edite a estrutura em [src/app.html](src/app.html) e os estilos de mapa e layout em [src/ui](src/ui). A API e a persistência ficam em [server](server). [shared/model.ts](shared/model.ts) reúne os tipos e opções usados nas duas pontas.

Para preparar o teste de navegador em Linux, instale o Chromium do Playwright. A opção `--with-deps` pode exigir permissões de administração para as bibliotecas do sistema.

```bash
npm run check
npx playwright install --with-deps chromium
npm run test:e2e
npm audit
```

## Licença

O código do projeto usa a [licença Apache 2.0](LICENSE). As bases cartográficas derivadas usam [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Veículos e autores mantêm seus direitos sobre as matérias originais.
