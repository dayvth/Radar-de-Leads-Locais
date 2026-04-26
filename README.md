# Radar de Leads Locais

MVP local para encontrar negocios locais no Reino Unido e priorizar oportunidades para venda de sites.

## Como rodar

```powershell
npm start
```

Depois abra:

```text
http://localhost:3000
```

## Como colocar online na Netlify

O projeto ja esta preparado para Netlify.

1. Crie um repositorio no GitHub com estes arquivos.
2. Entre em https://app.netlify.com e clique em "Add new site" > "Import an existing project".
3. Conecte o repositorio.
4. Use estas configuracoes:

```text
Build command: deixe vazio
Publish directory: public
Functions directory: netlify/functions
```

O arquivo `netlify.toml` ja define os redirects de API:

- `/api/search`
- `/api/places`
- `/api/niches`

Depois do deploy, a Netlify vai gerar uma URL parecida com:

```text
https://seu-projeto.netlify.app
```

## O que ele faz agora

- Busca negocios por nicho e cidade/bairro.
- Usa termos em ingles para pesquisar dados locais do Reino Unido.
- Mostra o painel em portugues.
- Identifica telefone, site, horarios, endereco e links de mapa quando os dados existem.
- Checa se o site cadastrado responde e aponta sinais simples de site fraco.
- Calcula uma pontuacao de oportunidade.
- Gera mensagem pronta para abordagem.
- Mostra botoes para WhatsApp, Instagram, Maps e pesquisa no Google.
- Exporta os leads visiveis em CSV, abrivel no Excel.

## Fonte gratuita

Este MVP usa OpenStreetMap/Overpass, que e gratuito. Por isso, a quantidade e a qualidade dos dados dependem do que existe cadastrado no OpenStreetMap.

Para usar dados oficiais do Google Maps com mais cobertura, a evolucao ideal e integrar a Google Places API. Essa opcao normalmente exige chave de API e pode ter custo.

## Nichos incluidos

- Dentistas
- Clinicas
- Restaurantes
- Saloes
- Barbearias
- Advogados
- Imobiliarias
- Oficinas
- Pet shops

## Proximos passos recomendados

- Adicionar login e banco de dados para salvar status dos leads.
- Integrar Google Places API como fonte premium/opcional.
- Melhorar enriquecimento de Instagram/WhatsApp com uma API de busca.
- Criar funil: novo, contatado, respondeu, reuniao marcada, fechado.
- Adicionar analise visual/SEO mais profunda dos sites.
