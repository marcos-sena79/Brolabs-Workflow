import React, { useState } from 'react';
import { X, Plus, Sparkles } from 'lucide-react';
import { useAgile } from '../context/AgileContext';
import { Epic, IssueType, Priority } from '../types';
import { IssueTypeIcon } from './AgileIcons';
import { AiDescriptionAssistant } from './AiDescriptionAssistant';
import { getIssueTypeLabel, getTodoColumnId, hasManualEstimate } from '../utils/agileHelpers';
import { normalizeAssigneeIds } from '../utils/taskAssignees';
import { canSetTaskParent, getAllowedParentType } from '../utils/taskHierarchy';

export const CreateTaskModal: React.FC = () => {
  const {
    isCreateModalOpen,
    setIsCreateModalOpen,
    tasks,
    currentBoard,
    members,
    currentUser,
    createTask,
    addSubtask,
    addDependency,
    updateBoard,
    tagCatalog,
  } = useAgile();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [issueType, setIssueType] = useState<IssueType>('story');
  const [priority, setPriority] = useState<Priority>('medium');
  const [statusId, setStatusId] = useState(getTodoColumnId(currentBoard));
  const [assigneeIds, setAssigneeIds] = useState<string[]>([currentUser.id]);
  const [epicId, setEpicId] = useState('');
  const [parentId, setParentId] = useState('');
  const [showNewEpic, setShowNewEpic] = useState(false);
  const [newEpicKey, setNewEpicKey] = useState('');
  const [newEpicName, setNewEpicName] = useState('');
  const [newEpicColor, setNewEpicColor] = useState('#8b5cf6');
  const [registerEpicTask, setRegisterEpicTask] = useState(true);
  const [estimatedHours, setEstimatedHours] = useState('8');
  const [storyPoints, setStoryPoints] = useState('5');
  const [dueDate, setDueDate] = useState(
    new Date(Date.now() + 7 * 86400000).toISOString().split('T')[0]
  );
  const [tagInput, setTagInput] = useState('Backend, Feature');
  const [quickSubtasksInput, setQuickSubtasksInput] = useState('');
  const [initialBlockerTaskId, setInitialBlockerTaskId] = useState('');

  if (!isCreateModalOpen) return null;

  const parentIssueType = getAllowedParentType(issueType);
  const parentCandidates = parentIssueType
    ? tasks.filter((candidate) =>
        canSetTaskParent(
          { id: '', boardId: currentBoard.id, issueType, parentId: candidate.id },
          candidate,
          tasks
        )
      )
    : [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (showNewEpic && !newEpicName.trim()) return;
    const tags = tagInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    // Épico novo no catálogo do quadro (se solicitado no select)
    const extraEpics: Epic[] = [];
    let chosenEpicId = epicId;
    if (showNewEpic && newEpicName.trim()) {
      const entry: Epic = {
        id: `epic-${Date.now()}`,
        boardId: currentBoard.id,
        key: newEpicKey.trim() || `EP-${(currentBoard.epics?.length || 0) + 1}`,
        name: newEpicName.trim(),
        color: newEpicColor,
        description: '',
      };
      extraEpics.push(entry);
      chosenEpicId = entry.id;
    }

    const created = createTask({
      title: title.trim(),
      description: description.trim(),
      issueType,
      priority,
      statusId,
      assigneeIds: normalizeAssigneeIds(assigneeIds, [currentUser.id]),
      epicId: chosenEpicId || undefined,
      parentId: parentId || undefined,
      estimatedHours: hasManualEstimate(issueType) ? parseFloat(estimatedHours) || 0 : 0,
      storyPoints: parseInt(storyPoints) || 0,
      dueDate,
      tags,
    });

    // Tarefa criada como Épico entra no catálogo → passa a aparecer no seletor
    if (issueType === 'epic' && registerEpicTask) {
      extraEpics.push({
        id: created.id,
        boardId: currentBoard.id,
        key: created.key,
        name: title.trim(),
        color: '#8b5cf6',
        description: description.trim().slice(0, 500),
      });
    }
    if (extraEpics.length > 0) {
      updateBoard(currentBoard.id, { epics: [...(currentBoard.epics || []), ...extraEpics] });
    }

    // Add initial blocker dependency if selected
    if (initialBlockerTaskId) {
      addDependency(created.id, initialBlockerTaskId, 'is_blocked_by');
    }

    // Add quick subtasks if entered
    if (issueType === 'task' && quickSubtasksInput.trim()) {
      const subtaskLines = quickSubtasksInput
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      subtaskLines.forEach((line) => {
        // Aceita horas no fim da linha: "Criar schema | 3" ou "Criar schema - 3h" (padrão 2h)
        const m = /^(.*?)\s*(?:\||-|–)\s*(\d+(?:[.,]\d+)?)\s*h?$/i.exec(line);
        const subTitle = m && m[1].trim() ? m[1].trim() : line;
        const hours = m && m[1].trim() ? parseFloat(m[2].replace(',', '.')) : 2;
        addSubtask(created.id, subTitle, hours, normalizeAssigneeIds(assigneeIds, [currentUser.id]));
      });
    }

    // Reset and close
    setTitle('');
    setDescription('');
    setQuickSubtasksInput('');
    setInitialBlockerTaskId('');
    setEpicId('');
    setParentId('');
    setShowNewEpic(false);
    setNewEpicKey('');
    setNewEpicName('');
    setRegisterEpicTask(true);
    setIsCreateModalOpen(false);
  };

  const toggleCatalogTag = (name: string) => {
    const parts = tagInput
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const idx = parts.findIndex((p) => p.toLowerCase() === name.toLowerCase());
    if (idx >= 0) parts.splice(idx, 1);
    else parts.push(name);
    setTagInput(parts.join(', '));
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl my-auto p-6">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950 flex items-center justify-center text-indigo-600">
              <Plus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">Criar Nova Tarefa</h3>
              <p className="text-[11px] text-slate-400">Quadro: {currentBoard.name}</p>
            </div>
          </div>
          <button
            onClick={() => setIsCreateModalOpen(false)}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Issue Type & Status */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Tipo de Item
              </label>
              <select
                value={issueType}
                onChange={(e) => {
                  const nextIssueType = e.target.value as IssueType;
                  setIssueType(nextIssueType);
                  setParentId('');
                  if (nextIssueType !== 'task') setQuickSubtasksInput('');
                  // Épico não se vincula a outro Épico
                  if (nextIssueType === 'epic') {
                    setEpicId('');
                    setShowNewEpic(false);
                    setNewEpicName('');
                  }
                }}
                className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="story">História (Story)</option>
                <option value="task">Tarefa (Task)</option>
                <option value="bug">Bug</option>
                <option value="epic">Épico (Epic)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Coluna Inicial
              </label>
              <select
                value={statusId}
                onChange={(e) => setStatusId(e.target.value)}
                className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                {currentBoard.columns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Title */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Título da Tarefa *
            </label>
            <input
              type="text"
              required
              placeholder="Ex: Integrar webhook de notificação do Teams e Slack"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Description */}
          <AiDescriptionAssistant
            boardId={currentBoard.id}
            title={title}
            description={description}
            issueType={issueType}
            priority={priority}
            parentId={parentId || null}
            onApply={setDescription}
            label={
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Descrição detalhada
              </label>
            }
          >
            <textarea
              rows={description.length > 200 ? 8 : 3}
              placeholder="Contexto, critérios de aceite, links de documentação... ou preencha o título e use “Gerar com IA”"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </AiDescriptionAssistant>

          {/* Assignees (Item 1 — múltiplos responsáveis), Priority & Epic */}
          <div className={`grid grid-cols-1 gap-3 ${issueType === 'epic' ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Responsáveis
              </label>
              <div className="space-y-1.5">
                {assigneeIds.map((id) => {
                  const m = members.find((x) => x.id === id);
                  if (!m) return null;
                  return (
                    <div
                      key={id}
                      className="flex items-center gap-2 px-2 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    >
                      <img src={m.avatar} alt={m.name} className="w-5 h-5 rounded-full object-cover" />
                      <span className="text-xs text-slate-800 dark:text-slate-200 flex-1 truncate">{m.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setAssigneeIds((prev) =>
                            normalizeAssigneeIds(prev.filter((x) => x !== id))
                          )
                        }
                        className="text-slate-400 hover:text-rose-500"
                        title="Remover responsável"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
                <select
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return;
                    const id = e.target.value;
                    setAssigneeIds((prev) =>
                      normalizeAssigneeIds(prev.includes(id) ? prev : [...prev, id])
                    );
                  }}
                  className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                >
                  <option value="">+ Adicionar responsável</option>
                  {members
                    .filter((m) => !assigneeIds.includes(m.id))
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Prioridade
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="lowest">Muito Baixa</option>
                <option value="low">Baixa</option>
                <option value="medium">Média</option>
                <option value="high">Alta</option>
                <option value="urgent">Urgente</option>
              </select>
            </div>

            {issueType !== 'epic' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Épico
              </label>
              <select
                value={epicId}
                onChange={(e) => {
                  if (e.target.value === '__new__') {
                    setShowNewEpic(true);
                    setEpicId('');
                    if (!newEpicKey) {
                      setNewEpicKey(`EP-${(currentBoard.epics?.length || 0) + 1}`);
                    }
                  } else {
                    setShowNewEpic(false);
                    setEpicId(e.target.value);
                  }
                }}
                className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="">Sem Épico</option>
                {currentBoard.epics?.map((ep) => (
                  <option key={ep.id} value={ep.id}>
                    {ep.key}: {ep.name}
                  </option>
                ))}
                <option value="__new__">+ Novo épico…</option>
              </select>
            </div>
            )}
          </div>

          {/* Novo épico inline (catálogo do quadro) */}
          {showNewEpic && issueType !== 'epic' && (
            <div className="p-3 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 space-y-2">
              <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                Novo épico no catálogo do quadro
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  value={newEpicKey}
                  onChange={(e) => setNewEpicKey(e.target.value)}
                  placeholder="Chave (ex.: EP-4)"
                  maxLength={50}
                  className="w-28 text-xs px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <input
                  value={newEpicName}
                  onChange={(e) => setNewEpicName(e.target.value)}
                  placeholder="Nome do épico *"
                  maxLength={255}
                  autoFocus
                  className="flex-1 min-w-40 text-xs px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
                <select
                  value={newEpicColor}
                  onChange={(e) => setNewEpicColor(e.target.value)}
                  className="text-xs px-2 py-1.5 rounded-md bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                >
                  {['#6366f1', '#8b5cf6', '#06b6d4', '#f59e0b', '#10b981', '#ec4899', '#ef4444'].map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewEpic(false);
                    setNewEpicName('');
                  }}
                  className="text-[11px] text-slate-500 hover:text-slate-700 px-2 py-1"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {parentIssueType && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {getIssueTypeLabel(parentIssueType)} pai (opcional)
              </label>
              <select
                value={parentId}
                onChange={(e) => setParentId(e.target.value)}
                className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="">Sem {getIssueTypeLabel(parentIssueType).toLowerCase()} pai</option>
                {parentCandidates.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    [{candidate.key}] {candidate.title.length > 60 ? `${candidate.title.substring(0, 60)}...` : candidate.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Time Tracking (Estimativa) & Due Date */}
          <div className="grid grid-cols-3 gap-3">
            {hasManualEstimate(issueType) ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Horas Estimadas *
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  required
                  value={estimatedHours}
                  onChange={(e) => setEstimatedHours(e.target.value)}
                  className="w-full text-xs font-mono px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            ) : (
              <div>
                <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Horas Estimadas</span>
                <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400 px-3 py-1.5 rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50">
                  {issueType === 'task'
                    ? 'Calculada pela soma das sub-tarefas.'
                    : issueType === 'story'
                      ? 'Calculada pela soma das tarefas da história.'
                      : 'Calculada pela soma das histórias do épico.'}
                </p>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Story Points
              </label>
              <input
                type="number"
                min="0"
                value={storyPoints}
                onChange={(e) => setStoryPoints(e.target.value)}
                className="w-full text-xs font-mono px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Data de Entrega
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Initial Blocker / Dependency Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Dependência / Blocker Inicial (Opcional)
            </label>
            <select
              value={initialBlockerTaskId}
              onChange={(e) => setInitialBlockerTaskId(e.target.value)}
              className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 cursor-pointer"
            >
              <option value="">Nenhum (Tarefa independente)</option>
              {tasks
                .filter((t) => t.boardId === currentBoard.id)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    Bloqueada por: [{t.key}] {t.title.length > 50 ? `${t.title.substring(0, 50)}...` : t.title}
                  </option>
                ))}
            </select>
          </div>

          {/* Tags (item 2.2 — texto livre ou catálogo com cores) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Marcadores (Tags)
            </label>
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              placeholder="Separados por vírgula (ex.: Backend, Bug)"
              className="w-full text-xs px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
            {tagCatalog.filter((s) => !s.orphan).length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {tagCatalog
                  .filter((s) => !s.orphan)
                  .slice(0, 10)
                  .map((s) => {
                    const active = tagInput
                      .split(',')
                      .map((p) => p.trim().toLowerCase())
                      .includes(s.name.toLowerCase());
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleCatalogTag(s.name)}
                        className={`text-[10px] px-1.5 py-0.5 rounded-full border transition-opacity ${
                          active ? 'font-bold' : 'hover:opacity-75'
                        }`}
                        style={{
                          borderColor: `${s.color}${active ? '' : '55'}`,
                          backgroundColor: `${s.color}${active ? '30' : '14'}`,
                          color: s.color,
                        }}
                      >
                        {active ? '✓ ' : ''}
                        {s.name}
                      </button>
                    );
                  })}
              </div>
            )}
          </div>

          {issueType === 'task' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Sub-tarefas Iniciais (uma por linha, horas no fim — opcional)
              </label>
              <textarea
                rows={3}
                placeholder="Ex:&#10;Criar schema do banco | 3&#10;Implementar controller REST | 5&#10;Escrever testes unitários (sem horas = 2h)"
                value={quickSubtasksInput}
                onChange={(e) => setQuickSubtasksInput(e.target.value)}
                className="w-full text-xs font-mono px-3 py-2 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}

          {/* Auto-registro no catálogo ao criar item tipo Épico */}
          {issueType === 'epic' && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={registerEpicTask}
                onChange={(e) => setRegisterEpicTask(e.target.checked)}
                className="accent-indigo-600"
              />
              Adicionar ao catálogo de épicos do quadro (aparece no seletor "Épico" das tarefas)
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-md shadow-xs transition-colors"
            >
              Criar Tarefa
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
