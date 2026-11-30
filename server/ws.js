const { WebSocketServer } = require('ws');
const { verifyToken } = require('./auth');
const { setWsBroadcaster } = require('./services/notifications');

let wssInstance = null;
const userSockets = new Map(); // userId -> Set<WebSocket>

function setupWebSocket(server) {
  wssInstance = new WebSocketServer({ server, path: '/ws' });

  wssInstance.on('connection', (ws, req) => {
    let authenticatedUserId = null;

    // Check query params for token
    try {
      const url = new URL(req.url, 'http://localhost');
      const token = url.searchParams.get('token');
      if (token) {
        const payload = verifyToken(token);
        if (payload && payload.id) {
          authenticatedUserId = payload.id;
          registerSocket(authenticatedUserId, ws);
          ws.send(JSON.stringify({ type: 'AUTH_SUCCESS', userId: authenticatedUserId }));
        }
      }
    } catch (_) {}

    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString());
        if (data.type === 'AUTH' && data.token) {
          const payload = verifyToken(data.token);
          if (payload && payload.id) {
            authenticatedUserId = payload.id;
            registerSocket(authenticatedUserId, ws);
            ws.send(JSON.stringify({ type: 'AUTH_SUCCESS', userId: authenticatedUserId }));
          } else {
            ws.send(JSON.stringify({ type: 'AUTH_ERROR', message: 'Invalid token' }));
          }
        } else if (data.type === 'PING') {
          ws.send(JSON.stringify({ type: 'PONG' }));
        }
      } catch (err) {
        // Ignore malformed message
      }
    });

    ws.on('close', () => {
      if (authenticatedUserId) {
        unregisterSocket(authenticatedUserId, ws);
      }
    });

    ws.on('error', () => {
      if (authenticatedUserId) {
        unregisterSocket(authenticatedUserId, ws);
      }
    });
  });

  // Connect notification service to WebSocket
  setWsBroadcaster((userId, payload) => {
    broadcastToUser(userId, payload);
    // Also broadcast updates if event is public or admin
    if (['DONATION_REGISTERED', 'DONATION_ACCEPTED', 'TASK_AVAILABLE', 'TASK_ASSIGNED', 'FOOD_COLLECTED', 'FOOD_DELIVERED', 'DONATION_COMPLETED', 'FEEDBACK_RECEIVED'].includes(payload.data?.event_type)) {
      broadcastRoleUpdate(payload);
    }
  });

  return wssInstance;
}

function registerSocket(userId, ws) {
  if (!userSockets.has(userId)) {
    userSockets.set(userId, new Set());
  }
  userSockets.get(userId).add(ws);
}

function unregisterSocket(userId, ws) {
  const sockets = userSockets.get(userId);
  if (sockets) {
    sockets.delete(ws);
    if (sockets.size === 0) {
      userSockets.delete(userId);
    }
  }
}

function broadcastToUser(userId, payload) {
  const sockets = userSockets.get(userId);
  if (!sockets) return;

  const msg = JSON.stringify(payload);
  for (const ws of sockets) {
    if (ws.readyState === ws.OPEN) {
      ws.send(msg);
    }
  }
}

function broadcastRoleUpdate(payload) {
  // Broadcast to all connected clients (e.g. for live dashboard refreshes)
  const msg = JSON.stringify({
    type: 'DATA_CHANGED',
    eventType: payload.data?.event_type,
    donationId: payload.data?.donation_id
  });

  for (const [, sockets] of userSockets) {
    for (const ws of sockets) {
      if (ws.readyState === ws.OPEN) {
        ws.send(msg);
      }
    }
  }
}

function broadcastAll(payload) {
  const msg = JSON.stringify(payload);
  for (const [, sockets] of userSockets) {
    for (const ws of sockets) {
      if (ws.readyState === ws.OPEN) {
        ws.send(msg);
      }
    }
  }
}

module.exports = {
  setupWebSocket,
  broadcastToUser,
  broadcastAll
};
