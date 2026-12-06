document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('registerForm');
  const role = document.getElementById('registerRole');
  const volunteerFields = document.getElementById('volunteerFields');
  const message = document.getElementById('registerMessage');
  const button = document.getElementById('registerButton');
  if (!form || !role || !volunteerFields || !message || !button || !window.api) return;

  const requestedRole = new URLSearchParams(window.location.search).get('role');
  if (['patient', 'volunteer'].includes(requestedRole)) role.value = requestedRole;
  const updateRole = () => { volunteerFields.hidden = role.value !== 'volunteer'; };
  role.addEventListener('change', updateRole);
  updateRole();

  form.addEventListener('submit', async event => {
    event.preventDefault();
    message.textContent = '';
    button.disabled = true;
    button.textContent = 'Creating account…';
    const data = {
      name: document.getElementById('registerName').value.trim(),
      email: document.getElementById('registerEmail').value.trim(),
      phone: document.getElementById('registerPhone').value.trim(),
      password: document.getElementById('registerPassword').value,
      role: role.value
    };
    if (role.value === 'volunteer') {
      data.certification = document.getElementById('registerCertification').value;
      data.certNumber = document.getElementById('registerCertNumber').value.trim();
      data.yearsExp = document.getElementById('registerYears').value;
    }
    try {
      const result = await api.register(data);
      if (!result.success) {
        message.textContent = result.error || result.data?.error || result.message || 'Registration failed. Check your details and try again.';
        message.style.color = '#dc2626';
        return;
      }
      message.textContent = role.value === 'volunteer'
        ? 'Account created. Confirm your email and wait for administrator approval before signing in.'
        : 'Account created. Check your email to confirm it, then sign in.';
      message.style.color = '#087f78';
      form.reset();
      role.value = 'patient';
      updateRole();
    } catch (error) {
      message.textContent = error?.message || 'Could not connect to registration. Check your connection and try again.';
      message.style.color = '#dc2626';
    } finally {
      button.disabled = false;
      button.innerHTML = 'Create account <span>→</span>';
    }
  });
});
