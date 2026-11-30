// Geração/melhoria da descrição de um card com IA (prompt + limpeza da resposta).

export type TaskDescriptionMode = 'generate' | 'improve';
export type DescriptionIssueType = 'story' | 'task' | 'bug' | 'epic';

export interface TaskDescriptionInput {
  mode: TaskDescriptionMode;
  issueType: DescriptionIssueType;
  title: string;
  description?: string;
  priority?: string;
  boardName?: string;
  parentTitle?: string;
}

const MAX_DESCRIPTION_CHARS = 12000;

const TYPE_LABEL: Record<DescriptionIssueType, string> = {
  story: 'História de usuário',
  task: 'Tarefa',
  bug: 'Bug',
  epic: 'Épico',
};

/** Estrutura sugerida por tipo de card (seções em markdown). */
const TYPE_STRUCTURE: Record<DescriptionIssueType, string> = {
  story: `- Uma frase no formato "**Como** <perfil>, **quero** <objetivo>, **para** <benefício>."
- "### Contexto" (curto)
- "### Critérios de aceitação" como checklist "- [ ] ..." (preferencialmente no formato Dado/Quando/Então)
- "### Fora do escopo" apenas se fizer sentido`,
  task: `- "### Objetivo"
- "### Escopo" (lista do que deve ser feito)
- "### Critérios de conclusão" como checklist "- [ ] ..."
- "### Observações técnicas" apenas se houver base no texto`,
  bug: `- "### Descrição do problema"
- "### Passos para reproduzir" (lista numerada)
- "### Resultado esperado"
- "### Resultado atual"
- "### Ambiente" (navegador, dispositivo, versão)
- "### Critérios de correção" como checklist "- [ ] ..."`,
  epic: `- "### Visão" (por que este épico existe)
- "### Objetivos" (resultados esperados)
- "### Escopo" e "### Fora do escopo"
- "### Métricas de sucesso"`,
};

export function buildTaskDescriptionPrompt(input: TaskDescriptionInput): string {
  const type = TYPE_LABEL[input.issueType] ?? 'Tarefa';
  const current = (input.description || '').trim().slice(0, MAX_DESCRIPTION_CHARS);
  const contextLines = [
    `Tipo do card: ${type}`,
    `Título: ${input.title.trim()}`,
    input.priority ? `Prioridade: ${input.priority}` : '',
    input.boardName ? `Quadro/projeto: ${input.boardName}` : '',
    input.parentTitle ? `Card pai: ${input.parentTitle}` : '',
  ].filter(Boolean);

  const task =
    input.mode === 'improve'
      ? `MELHORE a descrição atual do card abaixo: deixe-a clara, objetiva e bem organizada, corrigindo gramática e ambiguidades.
Preserve TODO o significado, os requisitos, nomes, números, links e decisões já escritos — não remova informação relevante.
Se a descrição já tiver uma estrutura própria, mantenha-a; caso contrário, organize usando a estrutura sugerida.`
      : `ESCREVA a descrição do card abaixo a partir do título${current ? ' e do rascunho existente' : ''}.`;

  return `${task}

Estrutura sugerida para ${type}:
${TYPE_STRUCTURE[input.issueType] ?? TYPE_STRUCTURE.task}

Regras:
- Escreva em pt-BR, em markdown simples (títulos ###, listas, **negrito**, checklists "- [ ]"). Sem tabelas.
- NÃO invente fatos específicos (nomes de sistemas, valores, telas, prazos, pessoas). Onde faltar informação, use um marcador curto como _[a definir]_.
- Seja conciso: no máximo ~250 palavras.
- Devolva SOMENTE o texto da descrição — sem preâmbulo, sem repetir o título, sem envolver em bloco de código.

<<<CARD>>>
${contextLines.join('\n')}
Descrição atual:
${current || '(vazia)'}
<<<END>>>`;
}

/**
 * Limpa a resposta do modelo: remove cercas de código que envolvem tudo,
 * preâmbulos comuns ("Aqui está...") e um título repetido no início.
 */
export function cleanAiDescription(raw: string, title?: string): string {
  let text = String(raw || '').replace(/\r\n/g, '\n').trim();

  const fenced = text.match(/^```[a-zA-Z]*\n([\s\S]*?)\n```$/);
  if (fenced) text = fenced[1].trim();

  // Preâmbulo de uma linha terminando em ":" (ex.: "Aqui está a descrição melhorada:")
  const lines = text.split('\n');
  if (lines.length > 1 && /^(aqui est[áa]|segue|claro|certo|descri[çc][ãa]o (melhorada|sugerida|gerada))/i.test(lines[0]) && /:\s*$/.test(lines[0])) {
    text = lines.slice(1).join('\n').trim();
  }

  // Título repetido como cabeçalho na primeira linha
  if (title) {
    const first = text.split('\n')[0];
    const heading = first.replace(/^#{1,6}\s*/, '').replace(/\*\*/g, '').trim();
    if (/^#{1,6}\s/.test(first) && heading.toLowerCase() === title.trim().toLowerCase()) {
      text = text.split('\n').slice(1).join('\n').trim();
    }
  }

  return text;
}
