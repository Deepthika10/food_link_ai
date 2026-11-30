const RealtimeClient = {
  socket: null,
  reconnectTimer: null,
  listeners: new Set(),

  init() {
    this.connect();
  },

  connect() {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const token = API.getToken();
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws${token ? `?token=${token}` : ''}`;

    try {
      this.socket = new WebSocket(wsUrl);

      this.socket.onopen = () => {
        console.log('⚡ FoodLink AI Real-Time WebSocket Connected');
        if (token) {
          this.socket.send(JSON.stringify({ type: 'AUTH', token }));
        }
      };

      this.socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          this.handleMessage(payload);
        } catch (err) {
          console.error('Error parsing WS message:', err);
        }
      };

      this.socket.onclose = () => {
        console.log('WebSocket disconnected. Reconnecting in 3s...');
        this.scheduleReconnect();
      };

      this.socket.onerror = (err) => {
        console.warn('WebSocket error encountered:', err);
        this.socket.close();
      };
    } catch (e) {
      this.scheduleReconnect();
    }
  },

  scheduleReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, 3000);
  },

  send(data) {
    if (this.socket && this.socket.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(data));
    }
  },

  handleMessage(payload) {
    if (payload.type === 'NOTIFICATION') {
      const notif = payload.data;
      if (window.App && typeof window.App.onNewNotification === 'function') {
        window.App.onNewNotification(notif);
      }
    } else if (payload.type === 'DATA_CHANGED') {
      if (window.App && typeof window.App.onDataChanged === 'function') {
        window.App.onDataChanged(payload);
      }
    }

    for (const listener of this.listeners) {
      try {
        listener(payload);
      } catch (err) {
        console.error('Listener error:', err);
      }
    }
  },

  subscribe(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }
};
