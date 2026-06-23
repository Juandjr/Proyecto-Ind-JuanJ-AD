const authService = require('../services/auth.service');
const logger = require('../logger');

async function register(req, res) {
  const { username, email, password, passwordConfirm } = req.body;
  if (!username || !email || !password || !passwordConfirm) return res.status(400).json({ error: 'Missing fields' });
  if (password !== passwordConfirm) return res.status(400).json({ error: 'Passwords do not match' });
  try {
    const user = await authService.registerLocal({ username, email, password });
    res.json({ id: user.id, username: user.username, email: user.email });
  } catch (err) {
    logger.warn('Register failed', { err: err.message });
    const status = err.message && err.message.includes('exists') ? 409 : 400;
    res.status(status).json({ error: err.message });
  }
}

async function login(req, res) {
  const { username, password } = req.body;
  if (!username || !password) return res.status(400).json({ error: 'Missing fields' });
  try {
    const { user, token } = await authService.loginLocal({ username, password });
    res.json({ token, user: { id: user._id, username: user.username } });
  } catch (err) {
    logger.warn('Login failed', { err: err.message });
    res.status(401).json({ error: err.message });
  }
}

async function google(req, res) {
  const { idToken } = req.body;
  if (!idToken) return res.status(400).json({ error: 'Missing idToken' });
  try {
    const { user, token } = await authService.loginOrRegisterGoogle(idToken);
    res.json({ token, user: { id: user._id, username: user.username } });
  } catch (err) {
    logger.error('Google auth failed', { err: err.message });
    res.status(400).json({ error: err.message });
  }
}

module.exports = { register, login, google };
