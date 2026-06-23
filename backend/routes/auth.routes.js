const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');

router.post('/register', authController.register);
router.post('/login', authController.login);
router.post('/google', authController.google);
router.get('/config', (req, res) => {
  res.json({ clientId: process.env.SESSION_CLIENT_ID || '' });
});

module.exports = router;
