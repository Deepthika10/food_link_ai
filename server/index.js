const http = require('node:http');
const { createApp } = require('./app');
const { initDb, seedDb } = require('./db');
const { setupWebSocket } = require('./ws');

const PORT = process.env.PORT || 3000;

// Initialize SQLite database and seed data
initDb();
seedDb();

// Create app & HTTP server
const app = createApp();
const server = http.createServer(app);

// Attach WebSocket
setupWebSocket(server);

server.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(` FoodLink AI Platform is live on http://localhost:${PORT}`);
  console.log(` WebSocket Real-Time Hub connected on ws://localhost:${PORT}/ws`);
  console.log(`====================================================`);
});

module.exports = { server, app };
