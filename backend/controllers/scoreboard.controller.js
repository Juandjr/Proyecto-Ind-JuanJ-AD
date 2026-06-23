const User = require('../models/user.model');
const logger = require('../logger');

async function getScoreboard(req, res) {
  try {
    const db = require('../db');
    const pool = db.getPool();
    const [rows] = await pool.query(
      `SELECT r.score, r.date, u.username
       FROM results r
       JOIN users u ON u.id = r.userId
       ORDER BY r.score DESC
       LIMIT 10`
    );
    const entries = rows.map(row => ({ username: row.username, score: row.score, date: row.date }));
    res.json(entries);
  } catch (err) {
    logger.error('Failed to get scoreboard', { err: err.message });
    res.status(500).json({ error: 'Server error' });
  }
}

async function submitResult(req, res) {
  try {
    const userId = req.user && req.user.id;
    const { score } = req.body;
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    if (typeof score !== 'number') return res.status(400).json({ error: 'Invalid score' });

    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Determine current best score for this user
    const currentBest = (user.results && user.results.length > 0)
      ? Math.max(...user.results.map(r => Number(r.score) || 0))
      : 0;

    if (score <= currentBest) {
      // Do not insert worse-or-equal scores
      return res.json({ ok: true, updated: false, message: 'Score not higher than existing best' });
    }

    // New score is better: persist it
    if (typeof user.resultsPush === 'function') {
      user.resultsPush({ score });
      await user.save();
    } else {
      // fallback: insert directly
      const db = require('../db');
      const pool = db.getPool();
      await pool.query('INSERT INTO results (userId, score) VALUES (?, ?)', [user.id, score]);
    }

    res.json({ ok: true, updated: true });
  } catch (err) {
    logger.error('Failed to submit result', { err: err.message });
    res.status(500).json({ error: 'Server error' });
  }
}

module.exports = { getScoreboard, submitResult };
