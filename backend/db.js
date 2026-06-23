const mysql = require('mysql2/promise');
const logger = require('./logger');

let pool = null;

async function connect() {
  const host = process.env.MYSQL_HOST || '127.0.0.1';
  const port = process.env.MYSQL_PORT ? parseInt(process.env.MYSQL_PORT, 10) : 3306;
  const user = process.env.MYSQL_USER || 'root';
  const password = process.env.MYSQL_PASSWORD || '';
  const database = process.env.MYSQL_DATABASE || 'survival_db';

  try {
    // Connect without database to ensure it exists
    const adminConn = await mysql.createConnection({ host, port, user, password });
    await adminConn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\``);
    await adminConn.end();

    pool = mysql.createPool({ host, port, user, password, database, waitForConnections: true, connectionLimit: 10 });

    // Create users table if not exists
    const createUsers = `
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        username VARCHAR(100) NOT NULL UNIQUE,
        email VARCHAR(255) NOT NULL UNIQUE,
        passwordHash VARCHAR(255),
        oauthProvider ENUM('google','local') DEFAULT 'local',
        createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;

    await pool.query(createUsers);
    // Create results table for scoreboard
    const createResults = `
      CREATE TABLE IF NOT EXISTS results (
        id INT AUTO_INCREMENT PRIMARY KEY,
        userId INT NOT NULL,
        score INT NOT NULL,
        date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `;
    await pool.query(createResults);

    logger.info('MySQL connected and ensured schema');
  } catch (err) {
    logger.error('MySQL connection error', err);
    throw err;
  }
}

function getPool() {
  if (!pool) throw new Error('Database not initialized. Call connect() first.');
  return pool;
}

module.exports = { connect, getPool };
