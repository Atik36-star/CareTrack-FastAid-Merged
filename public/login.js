document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('loginForm');
  const message = document.getElementById('loginMessage');
  const password = document.getElementById('password');
  const role = document.getElementById('userRole');
  const email = document.getElementById('username');
  const remember = document.getElementById('rememberMe');
  const button = document.getElementById('loginButton');
  const toggle = document.getElementById('togglePassword');
  const showDemo = document.getElementById('showDemoAccounts');
  const demoBox = document.getElementById('demoAccounts');

  if (!form || !message || !password || !role || !email || !button || !window.api) {
    console.error('Sign-in is unavailable: required page elements or API client are missing.');
    return;
  }
  if (toggle) toggle.addEventListener('click', () => {
    const reveal = password.type === 'password';
    password.type = reveal ? 'text' : 'password';
    toggle.textContent = reveal ? 'Hide' : 'Show';
  });
  if (showDemo && demoBox) showDemo.addEventListener('click', () => {
    demoBox.hidden = !demoBox.hidden;
    demoBox.textContent = demoBox.hidden ? '' : 'No public demo passwords are enabled. Ask your project administrator to create a test account and share credentials privately.';
    showDemo.textContent = demoBox.hidden ? 'View demo accounts' : 'Hide demo accounts';
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    message.textContent = '';
    button.disabled = true;
    button.textContent = 'Checking account...';
    try {
      const result = await api.login({ email: email.value.trim(), password: password.value, role: role.value, remember: Boolean(remember && remember.checked) });
      if (!result.success) {
        message.textContent = result.error || 'Sign-in failed. Check your details and try again.';
        message.style.color = '#dc2626';
        return;
      }
      const user = result.data && result.data.user;
      if (!user) {
        message.textContent = 'The account response was incomplete. Please try again.';
        message.style.color = '#dc2626';
        return;
      }
      message.textContent = 'Sign-in successful. Opening your workspace…';
      message.style.color = '#087f78';
      button.textContent = 'Opening workspace...';
      const fastaid = ['patient', 'volunteer'].includes(user.role);
      window.setTimeout(() => window.location.replace(fastaid
        ? (user.role === 'patient' ? '/fastaid/patient-dashboard.html' : '/fastaid/volunteer-dashboard.html')
        : '/caretrack/index.html'), 250);
    } catch (_) {
      message.textContent = 'Could not connect to sign in. Check your connection and try again.';
      message.style.color = '#dc2626';
    } finally {
      button.disabled = false;
      if (button.textContent === 'Checking account...') button.textContent = 'Sign in to your account →';
    }
  });
});
