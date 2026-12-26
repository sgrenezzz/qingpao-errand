'use strict';

(() => {
  const TOKEN_KEY = 'qp_admin_token';
  const EXPIRES_KEY = 'qp_admin_expiresAt';
  const USER_KEY = 'qp_admin_username';

  const form = document.getElementById('loginForm');
  const usernameInput = document.getElementById('username');
  const passwordInput = document.getElementById('password');
  const passwordToggle = document.getElementById('passwordToggle');
  const submitButton = document.getElementById('loginSubmit');
  const errorBox = document.getElementById('loginError');
  const submitLabel = submitButton.querySelector('.submit-label');

  const existingToken = localStorage.getItem(TOKEN_KEY);
  const expiresAt = localStorage.getItem(EXPIRES_KEY);
  const tokenValid = existingToken && (!expiresAt || Number.isNaN(Date.parse(expiresAt)) || Date.parse(expiresAt) > Date.now());

  if (tokenValid) {
    window.location.replace('/admin/app.html');
    return;
  }

  if (existingToken) {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(EXPIRES_KEY);
    localStorage.removeItem(USER_KEY);
  }

  if (new URLSearchParams(window.location.search).get('expired') === '1') {
    showError('登录已过期，请重新登录。');
  }

  passwordToggle.addEventListener('click', () => {
    const willShow = passwordInput.type === 'password';
    passwordInput.type = willShow ? 'text' : 'password';
    passwordToggle.classList.toggle('is-visible', willShow);
    passwordToggle.setAttribute('aria-label', willShow ? '隐藏密码' : '显示密码');
    passwordInput.focus();
  });

  [usernameInput, passwordInput].forEach((input) => {
    input.addEventListener('input', () => hideError());
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideError();

    const username = usernameInput.value.trim();
    const password = passwordInput.value;

    if (!username) {
      showError('请输入管理员账号。');
      usernameInput.focus();
      return;
    }
    if (!password) {
      showError('请输入登录密码。');
      passwordInput.focus();
      return;
    }

    setLoading(true);
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username, password })
      });

      let payload;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (!response.ok) {
        const message = payload && payload.error && payload.error.message
          ? payload.error.message
          : '登录失败，请稍后再试。';
        showError(message);
        passwordInput.select();
        return;
      }

      localStorage.setItem(TOKEN_KEY, payload.token);
      localStorage.setItem(EXPIRES_KEY, payload.expiresAt || '');
      localStorage.setItem(USER_KEY, payload.username || username);
      window.location.replace('/admin/app.html');
    } catch {
      showError('无法连接服务器，请确认服务已启动后重试。');
    } finally {
      setLoading(false);
    }
  });

  function setLoading(loading) {
    submitButton.disabled = loading;
    submitButton.classList.toggle('is-loading', loading);
    submitLabel.textContent = loading ? '正在登录…' : '进入工作台';
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }

  function hideError() {
    errorBox.hidden = true;
    errorBox.textContent = '';
  }
})();
