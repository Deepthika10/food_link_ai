const API = {
  getToken() {
    return localStorage.getItem('foodlink_token') || '';
  },

  setToken(token) {
    if (token) {
      localStorage.setItem('foodlink_token', token);
    } else {
      localStorage.removeItem('foodlink_token');
    }
  },

  async request(endpoint, options = {}) {
    const token = this.getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    try {
      const response = await fetch(endpoint, {
        ...options,
        headers,
        body: options.body ? JSON.stringify(options.body) : undefined
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || `Request failed with status ${response.status}`);
      }

      return data;
    } catch (err) {
      console.error(`API Error on ${endpoint}:`, err);
      throw err;
    }
  },

  // Auth & Profile
  login(username, password) {
    return this.request('/api/auth/login', {
      method: 'POST',
      body: { username, password }
    });
  },

  register(userData) {
    return this.request('/api/auth/register', {
      method: 'POST',
      body: userData
    });
  },

  switchRole(role) {
    return this.request('/api/auth/switch-role', {
      method: 'POST',
      body: { role }
    });
  },

  getMe() {
    return this.request('/api/auth/me');
  },

  getProfile() {
    return this.request('/api/auth/profile');
  },

  updateProfile(profileData) {
    return this.request('/api/auth/profile', {
      method: 'PUT',
      body: profileData
    });
  },

  logout() {
    this.setToken(null);
    return this.request('/api/auth/logout', { method: 'POST' });
  },

  // Donations
  createDonation(donationData) {
    return this.request('/api/donations', {
      method: 'POST',
      body: donationData
    });
  },

  getAvailableDonations(filters = {}) {
    const params = new URLSearchParams();
    if (filters.category && filters.category !== 'All') params.append('category', filters.category);
    if (filters.food_type && filters.food_type !== 'All') params.append('food_type', filters.food_type);
    if (filters.location) params.append('location', filters.location);
    if (filters.city) params.append('city', filters.city);
    if (filters.min_quantity) params.append('min_quantity', filters.min_quantity);
    if (filters.max_quantity) params.append('max_quantity', filters.max_quantity);
    if (filters.urgency && filters.urgency !== 'All') params.append('urgency', filters.urgency);
    if (filters.pickup_date) params.append('pickup_date', filters.pickup_date);
    if (filters.search) params.append('search', filters.search);
    return this.request(`/api/donations/available?${params.toString()}`);
  },

  getMyDonations() {
    return this.request('/api/donations/my');
  },

  getDonationById(id) {
    return this.request(`/api/donations/${id}`);
  },

  acceptDonation(id) {
    return this.request(`/api/donations/${id}/accept`, { method: 'POST' });
  },

  getDonationTracking(id) {
    return this.request(`/api/donations/${id}/tracking`);
  },

  // Recommendations (Intelligent Matching)
  getRecommendations(sortBy = 'match') {
    return this.request(`/api/recommendations?sort_by=${encodeURIComponent(sortBy)}`);
  },

  // Tasks
  getAvailableTasks(filters = {}) {
    const params = new URLSearchParams();
    if (filters.location) params.append('location', filters.location);
    if (filters.min_quantity) params.append('min_quantity', filters.min_quantity);
    return this.request(`/api/tasks/available?${params.toString()}`);
  },

  getMyTasks() {
    return this.request('/api/tasks/my');
  },

  acceptTask(id) {
    return this.request(`/api/tasks/${id}/accept`, { method: 'POST' });
  },

  updateTaskStatus(id, status) {
    return this.request(`/api/tasks/${id}/status`, {
      method: 'POST',
      body: { status }
    });
  },

  // Notifications
  getNotifications() {
    return this.request('/api/notifications');
  },

  markNotificationRead(id) {
    return this.request(`/api/notifications/${id}/read`, { method: 'PATCH' });
  },

  markAllNotificationsRead() {
    return this.request('/api/notifications/read-all', { method: 'PATCH' });
  },

  // Admin
  getAdminDashboard(filters = {}) {
    const params = new URLSearchParams();
    if (filters.status && filters.status !== 'All') params.append('status', filters.status);
    if (filters.category && filters.category !== 'All') params.append('category', filters.category);
    if (filters.search) params.append('search', filters.search);
    return this.request(`/api/admin/dashboard?${params.toString()}`);
  },

  getDelayedActivities() {
    return this.request('/api/admin/delayed');
  },

  getAdminUsers() {
    return this.request('/api/admin/users');
  },

  getAdminAnalytics() {
    return this.request('/api/admin/analytics');
  },

  getAdminFeedback() {
    return this.request('/api/admin/feedback');
  },

  // Feedback
  submitFeedback(donationId, rating, comment) {
    return this.request('/api/feedback', {
      method: 'POST',
      body: { donation_id: donationId, rating, comment }
    });
  },

  getDonationFeedbacks(donationId) {
    return this.request(`/api/feedback/donation/${donationId}`);
  },

  getMyFeedback() {
    return this.request('/api/feedback/my');
  }
};
