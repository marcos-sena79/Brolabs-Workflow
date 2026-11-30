// Gestão de usuários pelo administrador: regras de negócio puras (testáveis) + consultas.

export type SystemRole = 'admin' | 'member';

export interface MemberUsage {
  assignedTasks: number;
  reportedTasks: number;
  subtasks: number;
  worklogs: number;
  comments: number;
}

export const memberUsageTotal = (u: MemberUsage): number =>
  u.assignedTasks + u.reportedTasks + u.subtasks + u.worklogs + u.comments;

interface MemberState {
  id: string;
  systemRole: SystemRole;
  active: boolean;
}

/**
 * Valida mudança de perfil/status feita por um admin. Devolve a mensagem de erro
 * ou null se permitido. Garante que o sistema nunca fique sem admin ativo e que
 * o admin não tire o próprio acesso por engano.
 */
export function checkAdminMemberChange(params: {
  actorId: string;
  target: MemberState;
  updates: { systemRole?: SystemRole; active?: boolean };
  activeAdminCount: number;
}): string | null {
  const { actorId, target, updates, activeAdminCount } = params;
  const isSelf = actorId === target.id;
  const losesAdmin = updates.systemRole === 'member' && target.systemRole === 'admin';
  const deactivates = updates.active === false && target.active;

  if (isSelf && losesAdmin) return 'Você não pode remover o seu próprio perfil de administrador';
  if (isSelf && deactivates) return 'Você não pode desativar a sua própria conta';

  const isActiveAdmin = target.systemRole === 'admin' && target.active;
  if (isActiveAdmin && (losesAdmin || deactivates) && activeAdminCount <= 1) {
    return 'O sistema precisa de ao menos um administrador ativo';
  }
  return null;
}

/** Valida exclusão definitiva. Usuários com histórico devem ser desativados. */
export function checkAdminMemberDelete(params: {
  actorId: string;
  target: MemberState;
  usage: MemberUsage;
  activeAdminCount: number;
}): string | null {
  const { actorId, target, usage, activeAdminCount } = params;
  if (actorId === target.id) return 'Você não pode excluir a sua própria conta';
  if (target.systemRole === 'admin' && target.active && activeAdminCount <= 1) {
    return 'O sistema precisa de ao menos um administrador ativo';
  }
  if (memberUsageTotal(usage) > 0) {
    return 'Este usuário possui histórico em tarefas. Desative-o para bloquear o acesso mantendo o histórico.';
  }
  return null;
}

type Queryable = { query: (text: string, params?: any[]) => Promise<{ rows: any[] }> };

/** Conta referências do membro em tarefas (inclui arquivadas — é histórico). */
export async function getMemberUsage(db: Queryable, memberId: string): Promise<MemberUsage> {
  const r = await db.query(
    `SELECT
       COUNT(*) FILTER (WHERE assignee_id = $1::text OR COALESCE(assignee_ids, '[]'::jsonb) ? $1::text) AS assigned,
       COUNT(*) FILTER (WHERE reporter_id = $1::text) AS reported,
       COUNT(*) FILTER (
         WHERE subtasks @> jsonb_build_array(jsonb_build_object('assigneeId', $1::text))
            OR EXISTS (
              SELECT 1
              FROM jsonb_array_elements(CASE WHEN jsonb_typeof(subtasks) = 'array' THEN subtasks ELSE '[]'::jsonb END) s
              WHERE COALESCE(s -> 'assigneeIds', '[]'::jsonb) ? $1::text
            )
       ) AS subtasks,
       COUNT(*) FILTER (WHERE worklogs @> jsonb_build_array(jsonb_build_object('memberId', $1::text))) AS worklogs,
       COUNT(*) FILTER (WHERE comments @> jsonb_build_array(jsonb_build_object('authorId', $1::text))) AS comments
     FROM tasks`,
    [memberId]
  );
  const row = r.rows[0] || {};
  return {
    assignedTasks: Number(row.assigned) || 0,
    reportedTasks: Number(row.reported) || 0,
    subtasks: Number(row.subtasks) || 0,
    worklogs: Number(row.worklogs) || 0,
    comments: Number(row.comments) || 0,
  };
}

export async function countActiveAdmins(db: Queryable): Promise<number> {
  const r = await db.query(
    `SELECT COUNT(*) AS n FROM members WHERE system_role = 'admin' AND COALESCE(active, TRUE) = TRUE`
  );
  return Number(r.rows[0]?.n) || 0;
}

/** Linha do banco → visão completa para a tela de gestão (sem hash de senha). */
export function mapAdminMember(row: any) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    avatar: row.avatar || '',
    role: row.role || '',
    department: row.department || '',
    weeklyCapacityHours: parseFloat(row.weekly_capacity_hours) || 40,
    active: row.active !== false,
    systemRole: (row.system_role === 'admin' ? 'admin' : 'member') as SystemRole,
    hasPassword: Boolean(row.password_hash),
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : null,
  };
}
