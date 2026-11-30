import React, { useEffect, useMemo, useState } from 'react';
import {
  UserCog,
  UserPlus,
  Search,
  Pencil,
  Trash2,
  Power,
  ShieldCheck,
  X,
  KeyRound,
  Loader2,
  RefreshCw,
  Lock,
} from 'lucide-react';
import { useAgile } from '../context/AgileContext';
import { api } from '../services/api';
import { AdminMember, AdminMemberInput, Member, SystemRole } from '../types';

type StatusFilter = 'all' | 'active' | 'inactive';

const toMember = (m: AdminMember): Member => ({
  id: m.id,
  name: m.name,
  email: m.email,
  avatar: m.avatar,
  role: m.role,
  department: m.department,
  weeklyCapacityHours: m.weeklyCapacityHours,
  active: m.active,
});

const formatDateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    : 'Nunca acessou';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

const Avatar: React.FC<{ member: AdminMember }> = ({ member }) =>
  member.avatar ? (
    <img src={member.avatar} alt="" className="w-9 h-9 rounded-full object-cover bg-slate-100 dark:bg-slate-800 shrink-0" />
  ) : (
    <span className="w-9 h-9 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 text-xs font-bold flex items-center justify-center shrink-0">
      {initials(member.name) || '?'}
    </span>
  );

const inputClass =
  'w-full text-xs px-2.5 py-1.5 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60';

const labelClass = 'block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1';

// --- Modal de criação/edição ---

interface MemberFormModalProps {
  member: AdminMember | null; // null = novo usuário
  isSelf: boolean;
  onClose: () => void;
  onSaved: (member: AdminMember) => void;
}

const MemberFormModal: React.FC<MemberFormModalProps> = ({ member, isSelf, onClose, onSaved }) => {
  const isNew = member === null;
  const [form, setForm] = useState<AdminMemberInput>({
    name: member?.name ?? '',
    email: member?.email ?? '',
    role: member?.role ?? '',
    department: member?.department ?? '',
    weeklyCapacityHours: member?.weeklyCapacityHours ?? 40,
    systemRole: member?.systemRole ?? 'member',
    active: member?.active ?? true,
  });
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [passwordMsg, setPasswordMsg] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const set = <K extends keyof AdminMemberInput>(key: K, value: AdminMemberInput[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.name.trim() || !form.email.trim()) {
      setError('Nome e e-mail são obrigatórios.');
      return;
    }
    if (isNew) {
      if (password.length < 6) return setError('A senha precisa de ao menos 6 caracteres.');
      if (password !== passwordConfirm) return setError('As senhas não conferem.');
    }
    setSaving(true);
    try {
      const payload = { ...form, name: form.name.trim(), email: form.email.trim() };
      const saved = isNew
        ? await api.adminCreateMember({ ...payload, password })
        : await api.adminUpdateMember(member.id, payload);
      onSaved(saved);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Falha ao salvar usuário');
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!member) return;
    setPasswordMsg('');
    setError('');
    if (password.length < 6) return setError('A nova senha precisa de ao menos 6 caracteres.');
    if (password !== passwordConfirm) return setError('As senhas não conferem.');
    setSaving(true);
    try {
      await api.adminSetPassword(member.id, password);
      setPassword('');
      setPasswordConfirm('');
      setPasswordMsg('Senha redefinida. Informe a nova senha ao usuário.');
    } catch (err: any) {
      setError(err?.message || 'Falha ao redefinir a senha');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-lg my-auto p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isNew ? 'Novo usuário' : 'Editar usuário'}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1 rounded-md">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className={labelClass}>Nome</label>
            <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={255} className={inputClass} autoFocus />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>E-mail (login)</label>
            <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} maxLength={255} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Cargo</label>
            <input value={form.role} onChange={(e) => set('role', e.target.value)} maxLength={150} placeholder="Ex.: Desenvolvedor" className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Departamento</label>
            <input value={form.department} onChange={(e) => set('department', e.target.value)} maxLength={150} placeholder="Ex.: Engenharia" className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Capacidade semanal (h)</label>
            <input
              type="number"
              min={0}
              max={168}
              value={form.weeklyCapacityHours}
              onChange={(e) => set('weeklyCapacityHours', Math.min(168, Math.max(0, Number(e.target.value) || 0)))}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Perfil de sistema</label>
            <select
              value={form.systemRole}
              onChange={(e) => set('systemRole', e.target.value as SystemRole)}
              disabled={isSelf}
              title={isSelf ? 'Você não pode alterar o seu próprio perfil' : undefined}
              className={inputClass}
            >
              <option value="member">Membro</option>
              <option value="admin">Administrador</option>
            </select>
          </div>
          <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={form.active}
              disabled={isSelf}
              onChange={(e) => set('active', e.target.checked)}
              className="accent-indigo-600"
            />
            Usuário ativo (pode fazer login)
          </label>
        </div>

        {/* Senha: obrigatória na criação, redefinição na edição */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5" />
            {isNew ? 'Senha de acesso' : 'Redefinir senha'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isNew ? 'Senha (mín. 6 caracteres)' : 'Nova senha'}
              autoComplete="new-password"
              className={inputClass}
            />
            <input
              type="password"
              value={passwordConfirm}
              onChange={(e) => setPasswordConfirm(e.target.value)}
              placeholder="Confirmar senha"
              autoComplete="new-password"
              className={inputClass}
            />
          </div>
          {!isNew && (
            <button
              type="button"
              onClick={handleResetPassword}
              disabled={saving || !password}
              className="text-[11px] font-semibold px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40"
            >
              Salvar nova senha
            </button>
          )}
          {passwordMsg && <p className="text-[11px] text-emerald-600 dark:text-emerald-400">{passwordMsg}</p>}
        </div>

        {error && (
          <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md px-3 py-2">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="text-xs px-3 py-1.5 rounded-md text-slate-500 hover:text-slate-700">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-4 py-1.5 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isNew ? 'Criar usuário' : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </div>
  );
};

// --- Tela principal ---

export const UserManagementView: React.FC = () => {
  const { isAdmin, currentUser, upsertMemberLocal, removeMemberLocal } = useAgile();

  const [members, setMembers] = useState<AdminMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [editing, setEditing] = useState<AdminMember | null | undefined>(undefined); // undefined = fechado

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      setMembers(await api.adminListMembers());
    } catch (err: any) {
      setLoadError(err?.message || 'Falha ao carregar usuários');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) load();
    else setLoading(false);
  }, [isAdmin]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return members.filter((m) => {
      if (status === 'active' && !m.active) return false;
      if (status === 'inactive' && m.active) return false;
      if (!q) return true;
      return [m.name, m.email, m.role, m.department].some((v) => v.toLowerCase().includes(q));
    });
  }, [members, search, status]);

  if (!isAdmin) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-slate-100/70 dark:bg-slate-950">
        <div className="max-w-sm text-center space-y-2">
          <Lock className="w-8 h-8 mx-auto text-slate-400" />
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">Acesso restrito</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            A gestão de usuários está disponível apenas para administradores.
          </p>
        </div>
      </div>
    );
  }

  const applySaved = (saved: AdminMember) => {
    setMembers((prev) => {
      const exists = prev.some((m) => m.id === saved.id);
      const next = exists ? prev.map((m) => (m.id === saved.id ? saved : m)) : [...prev, saved];
      return next.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
    });
    upsertMemberLocal(toMember(saved));
  };

  const handleToggleActive = async (m: AdminMember) => {
    const verb = m.active ? 'Desativar' : 'Reativar';
    if (m.active && !confirm(`${verb} ${m.name}? O usuário não conseguirá mais fazer login, mas o histórico é mantido.`)) {
      return;
    }
    setActionError('');
    setBusyId(m.id);
    try {
      applySaved(await api.adminUpdateMember(m.id, { active: !m.active }));
    } catch (err: any) {
      setActionError(err?.message || `Falha ao ${verb.toLowerCase()} usuário`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (m: AdminMember) => {
    if (!confirm(`Excluir definitivamente ${m.name} (${m.email})? Esta ação não pode ser desfeita.`)) return;
    setActionError('');
    setBusyId(m.id);
    try {
      await api.adminDeleteMember(m.id);
      setMembers((prev) => prev.filter((x) => x.id !== m.id));
      removeMemberLocal(m.id);
    } catch (err: any) {
      setActionError(err?.message || 'Falha ao excluir usuário');
    } finally {
      setBusyId(null);
    }
  };

  const activeCount = members.filter((m) => m.active).length;
  const adminCount = members.filter((m) => m.systemRole === 'admin' && m.active).length;

  return (
    <div className="flex-1 min-w-0 overflow-y-auto bg-slate-100/70 dark:bg-slate-950 p-3 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-100 dark:bg-indigo-950 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <UserCog className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">Gestão de Usuários</h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {members.length} usuário(s) · {activeCount} ativo(s) · {adminCount} admin(s)
              </p>
            </div>
          </div>
          <button
            onClick={() => setEditing(null)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
          >
            <UserPlus className="w-4 h-4" />
            Novo usuário
          </button>
        </div>

        {/* Filtros */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-48">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, e-mail, cargo ou departamento…"
              className={`${inputClass} pl-8`}
            />
          </div>
          <div className="flex rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden text-xs">
            {(
              [
                ['all', 'Todos'],
                ['active', 'Ativos'],
                ['inactive', 'Inativos'],
              ] as [StatusFilter, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                onClick={() => setStatus(value)}
                aria-pressed={status === value}
                className={`px-3 py-1.5 font-medium transition-colors ${
                  status === value
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {actionError && (
          <div className="flex items-start justify-between gap-3 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-md px-3 py-2">
            <span>{actionError}</span>
            <button onClick={() => setActionError('')} className="shrink-0 text-rose-400 hover:text-rose-600">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Lista */}
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" /> Carregando usuários…
            </div>
          ) : loadError ? (
            <div className="flex flex-col items-center gap-2 py-12 text-xs text-rose-600">
              {loadError}
              <button onClick={load} className="inline-flex items-center gap-1 text-indigo-600 font-semibold hover:underline">
                <RefreshCw className="w-3.5 h-3.5" /> Tentar novamente
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-400">Nenhum usuário encontrado.</p>
          ) : (
            filtered.map((m) => {
              const isSelf = m.id === currentUser?.id;
              const busy = busyId === m.id;
              return (
                <div
                  key={m.id}
                  className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${m.active ? '' : 'opacity-60'}`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1 basis-56">
                    <Avatar member={m} />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate flex items-center gap-1.5">
                        {m.name}
                        {isSelf && <span className="text-[10px] font-normal text-slate-400">(você)</span>}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{m.email}</p>
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-500 dark:text-slate-400 min-w-0 basis-40 flex-1">
                    <p className="truncate">{[m.role, m.department].filter(Boolean).join(' · ') || '—'}</p>
                    <p className="truncate">Último acesso: {formatDateTime(m.lastLoginAt)}</p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {m.systemRole === 'admin' && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800">
                        <ShieldCheck className="w-3 h-3" /> Admin
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                        m.active
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800'
                          : 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700'
                      }`}
                    >
                      {m.active ? 'Ativo' : 'Inativo'}
                    </span>
                  </div>

                  <div className="flex items-center gap-0.5 ml-auto">
                    <button
                      onClick={() => setEditing(m)}
                      disabled={busy}
                      className="p-1.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      title="Editar dados e senha"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleToggleActive(m)}
                      disabled={busy || isSelf}
                      className={`p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 ${
                        m.active ? 'text-slate-400 hover:text-amber-600' : 'text-emerald-500 hover:text-emerald-600'
                      }`}
                      title={isSelf ? 'Você não pode desativar a sua própria conta' : m.active ? 'Desativar (bloqueia o login)' : 'Reativar'}
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Power className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      onClick={() => handleDelete(m)}
                      disabled={busy || isSelf}
                      className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                      title={isSelf ? 'Você não pode excluir a sua própria conta' : 'Excluir definitivamente'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <p className="text-[11px] text-slate-400">
          Usuários com histórico em tarefas (responsável, relator, horas ou comentários) não podem ser excluídos —
          desative-os para bloquear o acesso mantendo o histórico.
        </p>
      </div>

      {editing !== undefined && (
        <MemberFormModal
          member={editing}
          isSelf={editing?.id === currentUser?.id}
          onClose={() => setEditing(undefined)}
          onSaved={applySaved}
        />
      )}
    </div>
  );
};
