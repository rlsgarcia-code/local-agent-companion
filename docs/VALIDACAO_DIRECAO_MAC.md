# Direção de vídeo no Mac · candidata local

Base `51019f0` no ramo `dev/mac-0.13.24-creation-sequence`. [Plano e critérios de aceite](PLANO_ONTOLOGIA_DIRECAO_LTX.md). Perfil de desenvolvimento isolado, sem instalação no aplicativo de uso diário.

**Parecer** — liberar para avaliação das prévias curtas em perfil de teste. Manter a promoção ao aplicativo principal pendente. A revisão técnica localiza emendas, mas uma medida de luminância sozinha não identifica a perda de um objeto.

| Entrega | Evidência no Mac | O que falta para o aceite |
| --- | --- | --- |
| 1. Direção | Em execução isolada com Qwen3-Coder 30B no Ollama, o agente usou duas imagens abstratas e produziu duas prévias com IDs distintos na entrada em 2 min 36 s. No Electron, conferi as duas prioridades externas desligadas, a edição do intervalo e a revisão da escolha pelo motor. | Repetir no chat da aplicação empacotada com o provedor habitual e conferir a troca de papéis depois de reabrir. |
| 2. Referências | LTX e corte direto, 49 quadros a 24 fps em 192 × 128. O corte muda no quadro 25, com contagem desde zero. A transição gerada inclui uma grade dourada e o disco cruza a borda. No ensaio separado com guia e destino, o guia atua até o quadro 24 inclusive. O segundo passe recebe o quadro de ligação e o destino. | Julgar a concessão na emenda e conferir a comparação sincronizada na interface. |
| 3. Continuidade | LTX gerou 1.440 quadros reais em 12 trechos. Avaliei amostras do início ao fim. O vídeo perde definição e o disco turquesa some no final. A retomada de 90 s usou geração simulada. | Reprovar este minuto para continuidade visual. Reorientar os trechos que perdem elementos e testar interrupção com geração real. |
| 4. Correção | FFmpeg local, testes de região, sobreposição, luz, paleta e intervalo com conferência da área protegida. | Revisão de qualidade em cenas reais e recuperação interativa da versão anterior. |
| 5. Som | Testes com impulsos sintéticos nos quadros 12, 36 e 60, incluindo seleção temporal. | Conferir mistura, voz, sincronismo entre planos e pistas separadas com material autorizado. |
| 6. Finalização | Master vertical SDR 256 × 448 com 72 quadros. Conferi vínculos e integridade no acervo depois de reabrir o banco. | Reimportação em outro editor. HDR, EXR e alfa ainda sem comprovação. |
| 7. Reuso | Comparação do mesmo percurso com e sem guia e com duas intensidades do adaptador. Recuperação de direção do projeto no perfil isolado. | Medir ganho em assunto novo, diversidade e consumo. Treinamento especializado ainda sem aceite. |

## Como conferir

No Mac de desenvolvimento, use o perfil isolado e abra Artefatos. Escolha duas imagens próprias de estados diferentes. Em Criação de Mídia peça “Mostre duas maneiras de ligar essas imagens, uma contínua e outra com corte. Espere minha escolha”. Confira os dois itens antes de aceitar. Abra a direção, altere uma restrição e confira a abrangência da escolha. Mantenha as duas prioridades da OpenAI desligadas para a prova local.

A rodada do agente usou o serviço real com autorizações sintéticas limitadas às duas prévias e acervo de teste. A interface foi exercitada separadamente. Uma tentativa anterior excedeu o limite de espera do teste após produzir os arquivos. A repetição usou contexto menor, pedido curto e prazo maior no cliente de prova. Não se mediu a taxa de sucesso no uso diário.

Na raiz desta árvore, com Node 22 e o Python do perfil com FFmpeg:

```sh
npm run check
npm run build
npm test
python3 -B test/video_sequence_test.py
python3 -B test/video_finish_test.py
```

A suíte completa anterior ao ajuste final do guia teve 1.290 aprovações, zero falhas e um teste ignorado. O ajuste final restringe o intermediário de controle e verifica os hashes do guia e do primeiro passe. Após o ajuste, a compilação, o teste Electron e os 21 testes de criação passaram. A geração com guia em duas etapas ainda precisa ser repetida após essa última verificação. Os vídeos são provas locais em `.cache/direction/examples/`, fora do Git. O catálogo do SDK público e a instalação existente ficam fora desta entrega.
