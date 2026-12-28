import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { authApi } from '../api/endpoints';
import { getErrorMessage } from '../utils/format';
import { AdvinBackdrop } from '../components/layout/AdvinBackdrop';
import { GoniometerAnimation } from '../components/GoniometerAnimation';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(username.trim(), password);
      } else {
        const res = await authApi.register({
          username: username.trim(),
          fullName: fullName.trim(),
          email: email.trim() || undefined,
          password,
        });
        setSuccess(res.message);
        setPassword('');
        setMode('login');
      }
    } catch (err) {
      setError(getErrorMessage(err, mode === 'login' ? 'Неверный логин или пароль.' : 'Ошибка регистрации.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative h-full w-full flex items-center justify-center p-4">
      <AdvinBackdrop />
      <form
        onSubmit={handleSubmit}
        className="relative z-10 glass-panel-strong w-full max-w-sm rounded-3xl p-7 space-y-4 animate-fade-up"
      >
        <div className="flex flex-col items-center text-center gap-1.5">
          <img
            src="/assets/logo-icon.svg"
            alt="DiffractoBase"
            className="w-11 h-11 rounded-2xl object-contain shadow-md bg-white/90 p-1.5 border border-[#DFDEE1]"
          />
          <h1 className="text-xl font-semibold tracking-tight text-[#3d3f40]">DiffractoBase</h1>
          <p className="text-xs text-[#7d8184]">Внутренняя система учёта дифрактометров</p>
        </div>

        {/* Animated θ-θ goniometer */}
        <div className="py-0.5">
          <GoniometerAnimation compact />
        </div>

        {/* Mode switch */}
        <div className="flex rounded-xl bg-[#EAEFEE]/80 p-1 gap-1">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition ${
              mode === 'login' ? 'bg-white text-[#3d3f40] shadow-sm' : 'text-[#7d8184]'
            }`}
          >
            Вход
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setError(null); setSuccess(null); }}
            className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition ${
              mode === 'register' ? 'bg-white text-[#3d3f40] shadow-sm' : 'text-[#7d8184]'
            }`}
          >
            Регистрация
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-[#B56565]/12 border border-[#B56565]/30 px-3.5 py-2.5 text-xs text-[#7A3535] animate-pop-in">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-xl bg-[#EAEFEE] border border-[#93B1A2]/60 px-3.5 py-2.5 text-xs text-[#425a4d] animate-pop-in">
            {success}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-[#5a5a5a] mb-1">Логин</label>
            <input
              type="text"
              autoFocus
              required
              minLength={mode === 'register' ? 3 : 1}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Введите логин"
              className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
            />
          </div>

          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#5a5a5a] mb-1">Имя / ФИО *</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Иванов Иван"
                  className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5a5a5a] mb-1">Email (необязательно)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ivanov@company.ru"
                  className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-[#5a5a5a] mb-1">Пароль</label>
            <input
              type="password"
              required
              minLength={mode === 'register' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? 'Минимум 8 символов' : 'Введите пароль'}
              className="glass-input w-full rounded-xl px-3.5 py-2 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 rounded-xl bg-[#7B9E8B] hover:bg-[#5e7e6d] active:scale-[0.99] text-white text-sm font-semibold shadow-sm transition disabled:opacity-60"
        >
          {submitting ? 'Подождите…' : mode === 'login' ? 'Войти' : 'Отправить заявку'}
        </button>

        {mode === 'register' && (
          <p className="text-[11px] text-center text-[#7d8184]">
            После отправки заявки администратор выдаст вам права (просмотр или редактирование).
          </p>
        )}
      </form>
    </div>
  );
};
