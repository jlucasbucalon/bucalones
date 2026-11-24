# Fix: área preta na parte inferior no mobile ao rolar até o footer

## Contexto
No mobile, ao rolar até o footer, aparece uma faixa preta na parte inferior da janela. O fundo da página é aplicado via `body::before` (position: fixed, inset: 0) com `--bg-color`. O `html` não tem `background-color` definido, e `color-scheme: light dark` faz o navegador usar fundo preto por padrão em áreas não pintadas (overscroll/rubber-banding e chrome do navegador).

## Causa provável
- `html` sem `background-color` explícito → fallback preto (especialmente em dark mode e overscroll).
- `body::before` cobre apenas o viewport (fixed), não o documento inteiro; em overscroll a área exposta herda o fundo padrão do `html`.

## Plano de correção
1. Em `css/global.css`, definir `background-color: var(--bg-color)` em `html` e `body`.
2. Opcional: adicionar `overscroll-behavior-y: contain` no `body` para evitar rubber-banding preto (avaliar impacto de UX).
3. Garantir que `--bg-color` esteja disponível globalmente (já definido em `css/styles.css` `:root`).

## Validação
- Testar em mobile (Chrome/Safari) rolando até o footer em light e dark mode; não deve aparecer faixa preta.
- Verificar que o fundo continua consistente em desktop.

## Riscos
- Baixo. Apenas adiciona cor de fundo; não altera layout.
