const express = require('express');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const notes = new Map();

router.use(requireAuth);

router.get('/', (req, res) => {
  const owned = Array.from(notes.values()).filter((n) => n.userId === req.user.id);
  return res.status(200).json({ items: owned });
});

router.post('/', (req, res) => {
  const { title } = req.body || {};
  if (!title || typeof title !== 'string') {
    return res.status(400).json({ error: 'title is required' });
  }
  const note = { id: String(notes.size + 1), title, userId: req.user.id };
  notes.set(note.id, note);
  return res.status(201).json(note);
});

router.delete('/:id', (req, res) => {
  const existing = notes.get(req.params.id);
  if (!existing) {
    return res.status(404).json({ error: 'Note not found' });
  }
  if (existing.userId !== req.user.id) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  notes.delete(req.params.id);
  return res.status(204).send();
});

module.exports = router;
