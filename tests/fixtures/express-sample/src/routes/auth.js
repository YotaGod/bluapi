const express = require('express');
const router = express.Router();
const users = new Map();

router.post('/register', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password || password.length < 8) {
    return res.status(400).json({ error: 'Valid email and password (min 8 chars) required' });
  }
  if (users.has(email)) {
    return res.status(409).json({ error: 'Email already registered' });
  }
  const user = { id: email, email, password };
  users.set(email, user);
  return res.status(201).json({ id: user.id, email: user.email });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = users.get(email);
  if (!user || user.password !== password) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  return res.status(200).json({ token: user.id });
});

module.exports = router;
