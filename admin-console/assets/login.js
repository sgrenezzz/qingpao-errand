'use strict';

// 登录页：云服务会话 + 管理员授权。
// 三种状态：确认中 / 未登录 / 已登录但还没有派单权限（邀请码认领）。
(() => {
  const views = {
    loading: document.getElementById('viewLoading'),
    login: document.getElementById('viewLogin'),
    claim: document.getElementById('viewClaim')
  };

  const workbuddyButton = document.getElementById('workbuddyLogin');
  const emailForm = document.getElementById('emailForm');
  const emailInput = document.getElementById('email');
  const codeInput = document.getElementById('code');
  const sendCodeButton = document.getElementById('sendCode');
  const emailSubmit = document.getElementById('emailSubmit');
  const loginError = document.getElementById('loginError');

  const claimForm = document.getElementById('claimForm');
  const inviteInput = document.getElementById('inviteCode');
  const claimSubmit = document.getElementById('claimSubmit');
  const claimError = document.getElementById('claimError');
  const switchAccount = document.getElementById('switchAccount');

  let pendingOtp = null;
  let countdownTimer = null;

  boot();

  async function boot() {
    show('loading');

    const params = new URLSearchParams(window.location.search);

    let callback = null;
    try {
      callback = await window.CloudAdmin.handleAuthCallback();
    } catch (error) {
      show('login');
      showError(loginError, error.message || '登录失败，请重新尝试');
      return;
    }

    if (callback && callback.error) {
      show('login');
      showError(loginError, callback.error.message || '登录失败，请重新尝试');
      return;
    }

    let session = null;
    try {
      session = callback && callback.data ? callback.data : await window.CloudAdmin.getSession();
    } catch {
      session = null;
    }

    if (!session) {
      show('login');
      if (params.get('expired') === '1') {
        showError(loginError, '登录已过期，请重新登录');
      }
      return;
    }

    let admin = false;
    try {
      admin = await window.CloudAdmin.isAdmin();
    } catch (error) {
      show('login');
      showError(loginError, error.message || '无法确认账号权限，请重试');
      return;
    }

    if (admin) {
      window.location.replace('/app.html');
      return;
    }

    show('claim');
    if (params.get('needAdmin') === '1') {
      showError(claimError, '请先开通派单权限');
    }
  }

  /* ---------- 视图 ---------- */

  function show(name) {
    Object.entries(views).forEach(([key, element]) => {
      element.hidden = key !== name;
    });
  }

  function showError(box, message) {
    box.textContent = message;
    box.hidden = false;
  }

  function hideError(box) {
    box.hidden = true;
    box.textContent = '';
  }

  function setBusy(button, busy, busyLabel) {
    button.disabled = busy;
    button.classList.toggle('is-loading', busy);
    const label = button.querySelector('.submit-label');
    if (label) {
      if (!button.dataset.label) button.dataset.label = label.textContent;
      label.textContent = busy ? busyLabel : button.dataset.label;
    }
  }

  /* ---------- WorkBuddy 登录 ---------- */

  workbuddyButton.addEventListener('click', async () => {
    hideError(loginError);
    setBusy(workbuddyButton, true, '正在跳转…');
    try {
      await window.CloudAdmin.signInWithWorkBuddy();
    } catch (error) {
      setBusy(workbuddyButton, false, '');
      showError(loginError, error.message || '无法发起登录，请稍后重试');
    }
  });

  /* ---------- 邮箱验证码 ---------- */

  [emailInput, codeInput].forEach((input) => {
    input.addEventListener('input', () => hideError(loginError));
  });

  sendCodeButton.addEventListener('click', async () => {
    hideError(loginError);
    const email = emailInput.value.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      showError(loginError, '请输入正确的邮箱地址');
      emailInput.focus();
      return;
    }

    sendCodeButton.disabled = true;
    sendCodeButton.textContent = '发送中…';

    try {
      const data = await window.CloudAdmin.sendEmailCode(email);
      pendingOtp = {
        email,
        verificationId: data.verificationId,
        isExistingUser: data.isExistingUser
      };
      codeInput.focus();
      startCountdown();
    } catch (error) {
      sendCodeButton.disabled = false;
      sendCodeButton.textContent = '获取验证码';
      showError(loginError, error.message || '验证码发送失败，请稍后重试');
    }
  });

  function startCountdown() {
    let remain = 60;
    clearInterval(countdownTimer);
    sendCodeButton.disabled = true;
    sendCodeButton.textContent = `重新获取 ${remain}s`;
    countdownTimer = setInterval(() => {
      remain -= 1;
      if (remain <= 0) {
        clearInterval(countdownTimer);
        sendCodeButton.disabled = false;
        sendCodeButton.textContent = '重新获取';
        return;
      }
      sendCodeButton.textContent = `重新获取 ${remain}s`;
    }, 1000);
  }

  emailForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideError(loginError);

    const email = emailInput.value.trim();
    const token = codeInput.value.trim();

    if (!pendingOtp || pendingOtp.email !== email) {
      showError(loginError, '请先获取当前邮箱的验证码');
      return;
    }
    if (!/^\d{4,8}$/.test(token)) {
      showError(loginError, '请输入收到的验证码');
      codeInput.focus();
      return;
    }

    setBusy(emailSubmit, true, '正在登录…');
    try {
      await window.CloudAdmin.verifyEmailCode({
        email,
        verificationId: pendingOtp.verificationId,
        isExistingUser: pendingOtp.isExistingUser,
        token
      });
      pendingOtp = null;

      const admin = await window.CloudAdmin.isAdmin();
      if (admin) {
        window.location.replace('/app.html');
        return;
      }
      show('claim');
    } catch (error) {
      showError(loginError, error.message || '登录失败，请检查验证码');
    } finally {
      setBusy(emailSubmit, false, '');
    }
  });

  /* ---------- 邀请码认领 ---------- */

  inviteInput.addEventListener('input', () => hideError(claimError));

  claimForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    hideError(claimError);

    const code = inviteInput.value.trim();
    if (!code) {
      showError(claimError, '请输入邀请码');
      inviteInput.focus();
      return;
    }

    setBusy(claimSubmit, true, '正在开通…');
    try {
      const result = await window.CloudAdmin.claimAdmin(code);
      if (result === 'ok' || result === 'already_admin') {
        window.location.replace('/app.html');
        return;
      }
      if (result === 'no_session') {
        show('login');
        showError(loginError, '登录已失效，请重新登录');
        return;
      }
      showError(claimError, '邀请码不正确或已经被使用');
      inviteInput.select();
    } catch (error) {
      showError(claimError, error.message || '开通失败，请稍后重试');
    } finally {
      setBusy(claimSubmit, false, '');
    }
  });

  switchAccount.addEventListener('click', async () => {
    await window.CloudAdmin.signOut();
    pendingOtp = null;
    show('login');
    hideError(loginError);
    hideError(claimError);
    emailForm.reset();
    codeInput.value = '';
    if (countdownTimer) {
      clearInterval(countdownTimer);
      sendCodeButton.disabled = false;
      sendCodeButton.textContent = '获取验证码';
    }
  });
})();
