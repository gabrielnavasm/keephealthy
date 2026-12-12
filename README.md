# KeepHealthy

App open source (MIT) de controle alimentar pessoal. É um web app (PWA) que se instala no celular e guarda os dados **só no aparelho**.

## O que faz

- **Ficha a partir do perfil**: idade, sexo, peso, altura, nível de atividade e objetivo geram metas diárias de calorias, proteína, carboidrato, gordura e líquidos. A ficha mostra a conta feita, e cada meta pode ser sobrescrita manualmente.
- **Foto do prato**: tire uma foto e o app estima os itens, as porções e kcal/proteína/carbo/gordura usando a API do Claude. O resultado é sempre uma **estimativa editável**: mudar os gramas de um item recalcula os macros dele.
- **Bebidas**: água como padrão (+200, +300, +500 ml) e outras bebidas (café, chá, leite, suco, refrigerante, água de coco, cerveja…) com seus macros. Bebidas não alcoólicas contam para a meta de líquidos.
- **Botão +**: registrar refeição por foto (câmera ou galeria), escrevendo ou falando o que vai comer (a IA estima os itens), ou manualmente com os valores.
- **Total do dia** com progresso em relação às metas, navegação entre datas e **histórico**.
- **Backup** em JSON (exportar/importar). Funciona offline, exceto a análise de foto.

## Como as metas são calculadas

| Meta | Fórmula |
|---|---|
| Metabolismo basal | Mifflin-St Jeor: `10×peso + 6,25×altura − 5×idade + 5` (homens) ou `− 161` (mulheres) |
| Gasto total | basal × fator de atividade (1,2 / 1,375 / 1,55 / 1,725 / 1,9) |
| Calorias | perder: −20%, manter: 0, ganhar: +10%, recomposição: −10%. Piso de 1.200 kcal (mulheres) / 1.500 kcal (homens) |
| Proteína | 2,0 g/kg (perder), 1,6 g/kg (manter), 1,8 g/kg (ganhar), 2,2 g/kg (recomposição). Com IMC > 30 usa o peso que daria IMC 25 |
| Gordura | 25% das calorias |
| Carboidrato | o restante das calorias |
| Líquidos | 35 ml/kg |

São fórmulas populacionais (erro típico de ±10%). Acompanhe o peso por algumas semanas e ajuste. Não substitui orientação profissional.

## Análise de foto e a sua chave de API

Um site estático não tem como esconder uma chave de API, e este código é público. Por isso **cada pessoa usa a própria chave**:

1. Crie uma chave em [platform.claude.com](https://platform.claude.com/settings/keys) e defina um limite de gasto.
2. No app, vá em **Ajustes** e cole a chave.

A chave fica salva só no navegador do aparelho (IndexedDB, sem criptografia) e é enviada apenas para `api.anthropic.com` (o app restringe conexões via Content-Security-Policy). Ela nunca entra no backup. Quem tiver acesso ao aparelho desbloqueado consegue lê-la; use uma chave exclusiva para o app para poder revogá-la.

Modelo padrão: Claude Opus 5.5. Em Ajustes dá para trocar por Sonnet 5.5 ou Haiku 5.5, que custam menos e erram mais.

## Instalar no celular

Abra o endereço publicado no navegador e use **Compartilhar → Adicionar à Tela de Início** (iOS, Safari) ou **Instalar app** (Android, Chrome).

## Desenvolvimento

HTML, CSS e JavaScript puro, sem framework e sem etapa de build.

```sh
python3 -m http.server 8000   # abra http://localhost:8000
node --test tests/*.test.mjs  # testes das fórmulas
```

O SDK oficial da Anthropic fica vendorizado em `vendor/anthropic-sdk.js` (gerado com `scripts/update-vendor.sh`). Ao publicar mudanças, troque a versão do cache em `sw.js`.

## Publicar no GitHub Pages

Settings → Pages → Source: *Deploy from a branch* → `main` / `(root)`.

## Licença

MIT
