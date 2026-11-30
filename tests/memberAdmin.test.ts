import { describe, expect, it } from 'vitest';
import {
  checkAdminMemberChange,
  checkAdminMemberDelete,
  mapAdminMember,
  memberUsageTotal,
  type MemberUsage,
} from '../src/server/memberAdmin';

const NO_USAGE: MemberUsage = { assignedTasks: 0, reportedTasks: 0, subtasks: 0, worklogs: 0, comments: 0 };
const admin = (id: string, active = true) => ({ id, systemRole: 'admin' as const, active });
const member = (id: string, active = true) => ({ id, systemRole: 'member' as const, active });

describe('checkAdminMemberChange', () => {
  it('permite editar outro usuário comum', () => {
    expect(
      checkAdminMemberChange({ actorId: 'a1', target: member('m1'), updates: { active: false }, activeAdminCount: 1 })
    ).toBeNull();
  });

  it('impede o admin de tirar o próprio perfil ou se desativar', () => {
    expect(
      checkAdminMemberChange({ actorId: 'a1', target: admin('a1'), updates: { systemRole: 'member' }, activeAdminCount: 3 })
    ).toMatch(/próprio perfil/);
    expect(
      checkAdminMemberChange({ actorId: 'a1', target: admin('a1'), updates: { active: false }, activeAdminCount: 3 })
    ).toMatch(/própria conta/);
  });

  it('impede remover o último admin ativo', () => {
    expect(
      checkAdminMemberChange({ actorId: 'a1', target: admin('a2'), updates: { systemRole: 'member' }, activeAdminCount: 1 })
    ).toMatch(/ao menos um administrador/);
    expect(
      checkAdminMemberChange({ actorId: 'a1', target: admin('a2'), updates: { systemRole: 'member' }, activeAdminCount: 2 })
    ).toBeNull();
  });

  it('permite promover e reativar', () => {
    expect(
      checkAdminMemberChange({ actorId: 'a1', target: member('m1', false), updates: { systemRole: 'admin', active: true }, activeAdminCount: 1 })
    ).toBeNull();
  });
});

describe('checkAdminMemberDelete', () => {
  it('permite excluir usuário sem histórico', () => {
    expect(checkAdminMemberDelete({ actorId: 'a1', target: member('m1'), usage: NO_USAGE, activeAdminCount: 1 })).toBeNull();
  });

  it('bloqueia autoexclusão e exclusão do último admin', () => {
    expect(checkAdminMemberDelete({ actorId: 'a1', target: admin('a1'), usage: NO_USAGE, activeAdminCount: 2 })).toMatch(
      /própria conta/
    );
    expect(checkAdminMemberDelete({ actorId: 'a1', target: admin('a2'), usage: NO_USAGE, activeAdminCount: 1 })).toMatch(
      /ao menos um administrador/
    );
  });

  it('bloqueia usuário com histórico e sugere desativar', () => {
    const usage = { ...NO_USAGE, worklogs: 2 };
    expect(memberUsageTotal(usage)).toBe(2);
    expect(checkAdminMemberDelete({ actorId: 'a1', target: member('m1'), usage, activeAdminCount: 1 })).toMatch(/Desative-o/);
  });
});

describe('mapAdminMember', () => {
  it('normaliza a linha do banco sem expor o hash da senha', () => {
    const mapped = mapAdminMember({
      id: 'm1',
      name: 'Ana',
      email: 'ana@x.com',
      avatar: null,
      role: null,
      department: 'Eng',
      weekly_capacity_hours: '32',
      active: false,
      system_role: 'admin',
      password_hash: 'hash',
      last_login_at: null,
      created_at: '2026-01-02T03:04:05.000Z',
    });
    expect(mapped).toMatchObject({
      avatar: '',
      role: '',
      weeklyCapacityHours: 32,
      active: false,
      systemRole: 'admin',
      hasPassword: true,
      lastLoginAt: null,
      createdAt: '2026-01-02T03:04:05.000Z',
    });
    expect(mapped).not.toHaveProperty('password_hash');
  });
});
