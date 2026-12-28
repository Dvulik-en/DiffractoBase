import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { usersApi } from '../api/endpoints';
import { useToast } from '../context/ToastContext';
import { getErrorMessage, getRoleLabel } from '../utils/format';
import { PlusIcon } from '../components/ui/Icons';
import { CustomSelect } from '../components/ui/CustomSelect';
import type { UserRole } from '../types';

export const UsersPage: React.FC = () => {
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('Viewer');
  const [password, setPassword] = useState('');
  const [pendingRoles, setPendingRoles] = useState<Record<number, UserRole>>({});

  const { data: users = [] } = useQuery({ queryKey: ['users'], queryFn: () => usersApi.list() });

  const pendingUsers = users.filter((u) => u.pendingApproval);
  const activeUsers = users.filter((u) => !u.pendingApproval);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await usersApi.create({ username: username.trim(), fullName: fullName.trim() || username.trim(), role, password });
      setUsername('');
      setFullName('');
      setPassword('');
      qc.invalidateQueries({ queryKey: ['users'] });
      showToast('Пользователь создан.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleApprove = async (id: number) => {
    const selectedRole = pendingRoles[id] ?? 'Viewer';
    try {
      await usersApi.approve(id, selectedRole);
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      showToast(`Пользователь одобрен с ролью «${getRoleLabel(selectedRole)}».`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleReject = async (id: number) => {
    if (!confirm('Отклонить и удалить заявку на регистрацию?')) return;
    try {
      await usersApi.reject(id);
      qc.invalidateQueries({ queryKey: ['users'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
      showToast('Заявка отклонена.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleRoleChange = async (u: { id: number; fullName: string; email?: string | null; isActive: boolean }, newRole: UserRole) => {
    try {
      await usersApi.update(u.id, { fullName: u.fullName, email: u.email, role: newRole, isActive: u.isActive });
      qc.invalidateQueries({ queryKey: ['users'] });
      showToast('Роль обновлена.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  const handleRevoke = async (id: number) => {
    try {
      await usersApi.revokeSessions(id);
      showToast('Сессии пользователя отозваны.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err), 'error');
    }
  };

  return (
    <div className="flex-1 flex flex-col gap-4 min-w-0 min-h-0 overflow-y-auto">
      {/* Pending registrations */}
      {pendingUsers.length > 0 && (
        <div className="glass-panel-strong rounded-2xl p-4 space-y-3 border-[#b89352]/40 animate-fade-up">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#3d3f40]">
              Заявки на регистрацию ({pendingUsers.length})
            </h2>
            <span className="text-[11px] text-[#7d8184]">Выберите права доступа перед одобрением</span>
          </div>
          <div className="space-y-2">
            {pendingUsers.map((u) => (
              <div key={u.id} className="p-3 rounded-xl bg-white/85 border border-[#DFDEE1] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[#3d3f40]">{u.fullName}</div>
                  <div className="text-xs text-[#7d8184] font-mono">
                    {u.username}{u.email ? ` · ${u.email}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <CustomSelect
                    compact
                    value={pendingRoles[u.id] ?? 'Viewer'}
                    onChange={(v) => setPendingRoles((prev) => ({ ...prev, [u.id]: v as UserRole }))}
                    className="min-w-[185px]"
                    options={[
                      { value: 'Viewer', label: 'Только просмотр' },
                      { value: 'Editor', label: 'Редактирование' },
                      { value: 'Admin', label: 'Администратор' },
                    ]}
                  />
                  <button
                    type="button"
                    onClick={() => handleApprove(u.id)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold"
                  >
                    Одобрить
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReject(u.id)}
                    className="px-3 py-1.5 rounded-xl bg-[#B56565]/15 hover:bg-[#B56565]/25 text-[#7A3535] text-xs font-medium"
                  >
                    Отклонить
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Manual user creation */}
      <form onSubmit={handleCreate} className="glass-panel rounded-2xl p-3 flex flex-wrap items-center gap-2.5">
        <input required value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Логин" className="glass-input rounded-xl px-3 py-1.5 text-sm w-36" />
        <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="ФИО" className="glass-input rounded-xl px-3 py-1.5 text-sm flex-1 min-w-[160px]" />
        <CustomSelect
          compact
          value={role}
          onChange={(v) => setRole(v as UserRole)}
          className="min-w-[175px]"
          options={[
            { value: 'Viewer', label: 'Только просмотр' },
            { value: 'Editor', label: 'Редактирование' },
            { value: 'Admin', label: 'Администратор' },
          ]}
        />
        <input required minLength={8} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Пароль (≥8 симв.)" className="glass-input rounded-xl px-3 py-1.5 text-sm w-40" />
        <button type="submit" className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] text-white text-xs font-semibold">
          <PlusIcon className="w-4 h-4" /> Создать
        </button>
      </form>

      <div className="glass-panel-strong rounded-2xl flex-1 overflow-auto">
        <table className="w-full text-sm border-collapse stagger-rows">
          <thead className="sticky top-0 bg-[#F3F5F7]/95 border-b border-[#DFDEE1] text-left text-[11px] uppercase tracking-wider text-[#5e7e6d]">
            <tr>
              <th className="py-3 px-4">Логин</th>
              <th className="py-3 px-3">Имя</th>
              <th className="py-3 px-3">Роль</th>
              <th className="py-3 px-3 text-center">Статус</th>
              <th className="py-3 px-4 text-right">Действия</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E8EAEC]">
            {activeUsers.map((u) => (
              <tr key={u.id} className="hover:bg-[#EAEFEE]/45">
                <td className="py-3 px-4 font-mono text-xs text-[#3d3f40]">{u.username}</td>
                <td className="py-3 px-3 font-medium text-[#3d3f40]">{u.fullName}</td>
                <td className="py-3 px-3">
                  <CustomSelect
                    compact
                    value={u.role}
                    onChange={(v) => handleRoleChange(u, v as UserRole)}
                    className="min-w-[155px]"
                    options={[
                      { value: 'Viewer', label: getRoleLabel('Viewer') },
                      { value: 'Editor', label: getRoleLabel('Editor') },
                      { value: 'Admin', label: getRoleLabel('Admin') },
                    ]}
                  />
                </td>
                <td className="py-3 px-3 text-center">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] ${u.isActive ? 'bg-[#93B1A2]/25 text-[#3d3f40]' : 'bg-gray-200 text-gray-600'}`}>
                    {u.isActive ? 'Активен' : 'Отключён'}
                  </span>
                </td>
                <td className="py-3 px-4 text-right">
                  <button onClick={() => handleRevoke(u.id)} className="text-xs text-[#5e7e6d] hover:underline">
                    Сбросить сессии
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
