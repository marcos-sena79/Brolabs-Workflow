import { describe, expect, it } from 'vitest';
import { buildTaskDescriptionPrompt, cleanAiDescription } from '../src/server/ai/taskDescription';
import { taskDescriptionAiSchema } from '../src/server/validation';

describe('buildTaskDescriptionPrompt', () => {
  it('gera a partir do título com a estrutura do tipo do card', () => {
    const prompt = buildTaskDescriptionPrompt({ mode: 'generate', issueType: 'bug', title: 'Login falha no Safari' });
    expect(prompt).toContain('ESCREVA a descrição');
    expect(prompt).toContain('Passos para reproduzir');
    expect(prompt).toContain('Título: Login falha no Safari');
    expect(prompt).toContain('(vazia)');
  });

  it('melhora preservando o texto atual e inclui contexto opcional', () => {
    const prompt = buildTaskDescriptionPrompt({
      mode: 'improve',
      issueType: 'story',
      title: 'Exportar relatório',
      description: 'usuario quer exportar csv dos relatorios',
      priority: 'high',
      boardName: 'Engenharia',
      parentTitle: 'EP-1 — Relatórios',
    });
    expect(prompt).toContain('MELHORE a descrição atual');
    expect(prompt).toContain('Preserve TODO o significado');
    expect(prompt).toContain('usuario quer exportar csv dos relatorios');
    expect(prompt).toContain('Card pai: EP-1 — Relatórios');
    expect(prompt).toContain('Critérios de aceitação');
  });

  it('limita o tamanho da descrição enviada', () => {
    const prompt = buildTaskDescriptionPrompt({
      mode: 'improve',
      issueType: 'task',
      title: 'X'.repeat(10),
      description: 'a'.repeat(50000),
    });
    expect(prompt.length).toBeLessThan(15000);
  });
});

describe('cleanAiDescription', () => {
  it('remove cerca de código que envolve toda a resposta', () => {
    expect(cleanAiDescription('```markdown\n### Objetivo\nFazer X\n```')).toBe('### Objetivo\nFazer X');
  });

  it('remove preâmbulo e título repetido', () => {
    const raw = 'Aqui está a descrição melhorada:\n# Exportar relatório\n### Objetivo\nExportar CSV';
    expect(cleanAiDescription(raw, 'Exportar relatório')).toBe('### Objetivo\nExportar CSV');
  });

  it('mantém o texto quando não há nada a limpar', () => {
    const text = '### Objetivo\nAjustar o fluxo de login.\n\n- [ ] Testar no Safari';
    expect(cleanAiDescription(text, 'Outro título')).toBe(text);
  });
});

describe('taskDescriptionAiSchema', () => {
  it('exige modo válido e título com ao menos 3 caracteres', () => {
    expect(taskDescriptionAiSchema.safeParse({ mode: 'generate', title: 'Login' }).success).toBe(true);
    expect(taskDescriptionAiSchema.safeParse({ mode: 'generate', title: 'ab' }).success).toBe(false);
    expect(taskDescriptionAiSchema.safeParse({ mode: 'rewrite', title: 'Login' }).success).toBe(false);
  });

  it('assume tipo "task" quando não informado', () => {
    const parsed = taskDescriptionAiSchema.safeParse({ mode: 'improve', title: 'Login', description: 'x' });
    expect(parsed.success && parsed.data.issueType).toBe('task');
  });
});
