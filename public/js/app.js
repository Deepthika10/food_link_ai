// FoodLink AI Main Application Controller

const App = {
  currentUser: null,
  currentRole: 'donor',
  activeTab: 'dashboard',
  selectedPortalRole: 'donor',
  authMode: 'login', // 'login' or 'register'
  notifications: [],
  unreadCount: 0,
  pollInterval: null,
  activeTrackingDonationId: null,

  async init() {
    this.setupTheme();
    this.bindGlobalEvents();

    // Check existing session token
    const token = API.getToken();
    if (token) {
      try {
        const meRes = await API.getMe();
        if (meRes.success && meRes.user) {
          this.currentUser = meRes.user;
          this.currentRole = meRes.user.role;
          RealtimeClient.init();
        } else {
          API.setToken(null);
          this.currentUser = null;
        }
      } catch (_) {
        API.setToken(null);
        this.currentUser = null;
      }
    } else {
      this.currentUser = null;
    }

    this.renderHeader();
    this.renderNavigation();
    this.loadActiveView();

    if (this.currentUser) {
      this.fetchNotifications();
      // Polling fallback every 12 seconds
      this.pollInterval = setInterval(() => {
        this.fetchNotifications(false);
      }, 12000);
    }
  },

  setupTheme() {
    const savedTheme = localStorage.getItem('foodlink_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
  },

  toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('foodlink_theme', next);
  },

  bindGlobalEvents() {
    document.getElementById('themeToggleBtn')?.addEventListener('click', () => this.toggleTheme());
    document.getElementById('notifBellBtn')?.addEventListener('click', () => this.toggleNotifDrawer());
    document.getElementById('closeNotifDrawerBtn')?.addEventListener('click', () => this.toggleNotifDrawer(false));
    document.getElementById('markAllReadBtn')?.addEventListener('click', () => this.markAllNotificationsRead());

    // Close modal on click outside or escape key
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closeModal();
    });
  },

  showLoginPortal(portalRole = 'donor') {
    this.selectedPortalRole = portalRole;
    this.authMode = 'login';
    this.activeTab = 'auth';
    this.renderNavigation();
    this.loadActiveView();
  },

  async handleSignOut() {
    try {
      await API.logout();
    } catch (_) {}
    API.setToken(null);
    this.currentUser = null;
    this.notifications = [];
    this.unreadCount = 0;
    if (this.pollInterval) clearInterval(this.pollInterval);

    this.renderHeader();
    this.renderNavigation();
    this.showToast('You have been signed out.', 'info');
    this.showLoginPortal('donor');
  },

  renderHeader() {
    const roleBadge = document.getElementById('headerRoleBadge');
    const userBadge = document.getElementById('userProfileBadge');
    const signOutBtn = document.getElementById('headerSignOutBtn');
    const signInBtn = document.getElementById('headerSignInBtn');
    const notifBtn = document.getElementById('notifBellBtn');

    if (this.currentUser) {
      // Logged In State
      const roleLabels = {
        donor: '🍴 Food Donor',
        ngo: '🤝 NGO / Food Acceptor',
        volunteer: '🚴 Volunteer Courier',
        admin: '🛡️ Administrator'
      };

      if (roleBadge) {
        roleBadge.style.display = 'block';
        roleBadge.className = `badge badge-${this.currentUser.role === 'admin' ? 'delayed' : 'available'}`;
        roleBadge.innerHTML = roleLabels[this.currentUser.role] || this.currentUser.role;
      }

      if (userBadge) {
        userBadge.style.display = 'flex';
        const initials = (this.currentUser.name || 'User')
          .split(' ')
          .map(n => n[0])
          .slice(0, 2)
          .join('')
          .toUpperCase();

        userBadge.innerHTML = `
          <div class="user-avatar-circle">${initials}</div>
          <div style="display: flex; flex-direction: column; text-align: left;">
            <span style="font-size: 0.825rem; font-weight: 700;">${this.currentUser.name}</span>
            <span style="font-size: 0.7rem; color: var(--text-muted); text-transform: uppercase;">${this.currentUser.organization_name || this.currentUser.role}</span>
          </div>
        `;
        userBadge.onclick = () => this.navigate('profile');
      }

      if (signOutBtn) signOutBtn.style.display = 'inline-flex';
      if (signInBtn) signInBtn.style.display = 'none';
      if (notifBtn) notifBtn.style.display = 'inline-flex';
    } else {
      // Logged Out State
      if (roleBadge) roleBadge.style.display = 'none';
      if (userBadge) userBadge.style.display = 'none';
      if (signOutBtn) signOutBtn.style.display = 'none';
      if (signInBtn) signInBtn.style.display = 'inline-flex';
      if (notifBtn) notifBtn.style.display = 'none';
    }
  },

  renderNavigation() {
    const navContainer = document.getElementById('appSubNav');
    if (!navContainer) return;

    if (!this.currentUser) {
      navContainer.style.display = 'none';
      return;
    }

    navContainer.style.display = 'flex';
    let tabs = [];
    if (this.currentRole === 'donor') {
      tabs = [
        { id: 'dashboard', label: 'Dashboard', icon: '📊' },
        { id: 'add-donation', label: 'Add Donation', icon: '➕' },
        { id: 'my-donations', label: 'My Donations & Tracking', icon: '📦' },
        { id: 'profile', label: 'Profile', icon: '👤' }
      ];
    } else if (this.currentRole === 'ngo') {
      tabs = [
        { id: 'dashboard', label: 'Dashboard', icon: '📊' },
        { id: 'recommendations', label: 'Smart Matches (AI)', icon: '✨' },
        { id: 'available-donations', label: 'Available Donations', icon: '🍲' },
        { id: 'accepted-donations', label: 'Accepted Donations', icon: '🤝' },
        { id: 'profile', label: 'NGO Profile & Needs', icon: '🏢' }
      ];
    } else if (this.currentRole === 'volunteer') {
      tabs = [
        { id: 'dashboard', label: 'Dashboard', icon: '📊' },
        { id: 'available-tasks', label: 'Available Tasks', icon: '🚴' },
        { id: 'my-tasks', label: 'My Tasks & Progress', icon: '📦' },
        { id: 'profile', label: 'Volunteer Profile', icon: '👤' }
      ];
    } else if (this.currentRole === 'admin') {
      tabs = [
        { id: 'dashboard', label: 'Monitoring Dashboard', icon: '🛡️' },
        { id: 'delayed', label: 'Delayed Activities', icon: '⚠️' },
        { id: 'profile', label: 'Admin Profile', icon: '👤' }
      ];
    }

    navContainer.innerHTML = tabs.map(t => `
      <a class="nav-tab-item ${t.id === this.activeTab ? 'active' : ''}" data-tab="${t.id}" id="nav-tab-${t.id}">
        <span>${t.icon}</span>
        <span>${t.label}</span>
      </a>
    `).join('');

    navContainer.querySelectorAll('.nav-tab-item').forEach(item => {
      item.addEventListener('click', (e) => {
        const tab = e.currentTarget.getAttribute('data-tab');
        this.navigate(tab);
      });
    });
  },

  async navigate(tabId) {
    this.activeTab = tabId;
    document.querySelectorAll('.nav-tab-item').forEach(t => {
      if (t.getAttribute('data-tab') === tabId) t.classList.add('active');
      else t.classList.remove('active');
    });
    return await this.loadActiveView();
  },

  async loadActiveView() {
    const main = document.getElementById('viewContainer');
    if (!main) return;

    if (!this.currentUser) {
      this.renderAuthPortalView(main);
      return;
    }

    main.innerHTML = `
      <div style="text-align: center; padding: 4rem 1rem;">
        <div style="display: inline-block; width: 36px; height: 36px; border: 3px solid var(--border-subtle); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.8s linear infinite;"></div>
        <p style="margin-top: 1rem; color: var(--text-muted); font-size: 0.875rem;">Loading content...</p>
      </div>
    `;

    try {
      if (this.activeTab === 'dashboard') {
        await this.renderDashboardView(main);
      } else if (this.activeTab === 'add-donation') {
        this.renderAddDonationView(main);
      } else if (this.activeTab === 'my-donations') {
        await this.renderMyDonationsView(main);
      } else if (this.activeTab === 'available-donations') {
        await this.renderAvailableDonationsView(main);
      } else if (this.activeTab === 'recommendations') {
        await this.renderRecommendationsView(main);
      } else if (this.activeTab === 'accepted-donations') {
        await this.renderNgoAcceptedView(main);
      } else if (this.activeTab === 'available-tasks') {
        await this.renderAvailableTasksView(main);
      } else if (this.activeTab === 'my-tasks') {
        await this.renderMyTasksView(main);
      } else if (this.activeTab === 'delayed') {
        await this.renderAdminDelayedView(main);
      } else if (this.activeTab === 'profile') {
        await this.renderProfileView(main);
      }
    } catch (err) {
      main.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">⚠️</div>
          <h3 class="empty-title">Error Loading View</h3>
          <p class="empty-subtitle">${err.message}</p>
          <button class="btn btn-secondary btn-sm" onclick="App.loadActiveView()">Retry</button>
        </div>
      `;
    }
  },

  // ----------------------------------------------------
  // DEDICATED LOGIN & REGISTRATION PORTAL
  // ----------------------------------------------------

  renderAuthPortalView(container) {
    const role = this.selectedPortalRole;

    const portalMeta = {
      donor: {
        title: 'Food Donor Portal',
        badge: 'FOR RESTAURANTS, CATERING & GROCERY',
        desc: 'Register surplus food, specify pickup times, and track donation journeys to recipient NGOs.',
        demoEmail: 'donor@foodlink.org',
        demoPass: 'Donor123!',
        demoName: 'Marcus Vance',
        demoOrg: 'Green Garden Bistro'
      },
      ngo: {
        title: 'Food Acceptor (NGO) Portal',
        badge: 'FOR FOOD BANKS, SHELTERS & KITCHENS',
        desc: 'Discover available food donations, receive AI recommendations, and accept surplus food.',
        demoEmail: 'ngo@foodlink.org',
        demoPass: 'Ngo123!',
        demoName: 'Elena Rostova',
        demoOrg: 'Hope Harbor Food Bank'
      },
      volunteer: {
        title: 'Volunteer Courier Portal',
        badge: 'FOR COMMUNITY DRIVERS & RIDERS',
        desc: 'Accept collection tasks, transport surplus food, and confirm delivery safely.',
        demoEmail: 'volunteer@foodlink.org',
        demoPass: 'Volunteer123!',
        demoName: 'Alex Rivera',
        demoOrg: 'Volunteer Distribution Network'
      },
      admin: {
        title: 'Administrator Governance Portal',
        badge: 'FOR PLATFORM MANAGERS & OVERSIGHT',
        desc: 'Monitor platform KPIs, investigate operational delays, and ensure food safety compliance.',
        demoEmail: 'admin@foodlink.org',
        demoPass: 'Admin123!',
        demoName: 'Chief System Admin',
        demoOrg: 'FoodLink AI Foundation'
      }
    };

    const currentMeta = portalMeta[role] || portalMeta.donor;

    container.innerHTML = `
      <div class="portal-selection-header">
        <h1 class="page-title" style="font-size: 2.25rem;">Select Your Portal to Sign In</h1>
        <p class="page-subtitle" style="font-size: 1.05rem;">
          FoodLink AI provides dedicated login portals for Donors, Food Acceptors (NGOs), Volunteers, and Admins.
        </p>
      </div>

      <!-- 4 Portal Selection Cards -->
      <div class="portal-grid">
        <div class="portal-card ${role === 'donor' ? 'active' : ''}" onclick="App.selectPortal('donor')" id="portalSelectDonor">
          <div>
            <div class="portal-card-icon">🍴</div>
            <h3 class="portal-card-title">Food Donor Portal</h3>
            <p class="portal-card-desc">For restaurants, bakeries, grocery stores, and food businesses donating surplus.</p>
          </div>
          <div style="margin-top: 1rem;">
            <span class="badge badge-available">Donor Login →</span>
          </div>
        </div>

        <div class="portal-card ${role === 'ngo' ? 'active' : ''}" onclick="App.selectPortal('ngo')" id="portalSelectNgo">
          <div>
            <div class="portal-card-icon">🤝</div>
            <h3 class="portal-card-title">Food Acceptor (NGO)</h3>
            <p class="portal-card-desc">For food banks, shelters, and relief orgs discovering and accepting donations.</p>
          </div>
          <div style="margin-top: 1rem;">
            <span class="badge badge-accepted">Acceptor Login →</span>
          </div>
        </div>

        <div class="portal-card ${role === 'volunteer' ? 'active' : ''}" onclick="App.selectPortal('volunteer')" id="portalSelectVolunteer">
          <div>
            <div class="portal-card-icon">🚴</div>
            <h3 class="portal-card-title">Volunteer Courier</h3>
            <p class="portal-card-desc">For community volunteers accepting collection and delivery tasks.</p>
          </div>
          <div style="margin-top: 1rem;">
            <span class="badge" style="background: rgba(139, 92, 246, 0.15); color: #a78bfa;">Volunteer Login →</span>
          </div>
        </div>

        <div class="portal-card ${role === 'admin' ? 'active' : ''}" onclick="App.selectPortal('admin')" id="portalSelectAdmin">
          <div>
            <div class="portal-card-icon">🛡️</div>
            <h3 class="portal-card-title">Administrator</h3>
            <p class="portal-card-desc">For centralized monitoring, delay alerts, and platform governance.</p>
          </div>
          <div style="margin-top: 1rem;">
            <span class="badge badge-delayed">Admin Login →</span>
          </div>
        </div>
      </div>

      <!-- Active Portal Auth Form Box -->
      <div class="auth-form-container">
        <div style="margin-bottom: 1.5rem; text-align: center;">
          <span class="badge badge-available" style="margin-bottom: 0.5rem;">${currentMeta.badge}</span>
          <h2 style="font-family: var(--font-display); font-size: 1.6rem; font-weight: 700;">${currentMeta.title}</h2>
          <p style="font-size: 0.85rem; color: var(--text-muted); margin-top: 0.35rem;">${currentMeta.desc}</p>
        </div>

        <!-- Dummy Demo Credentials Card -->
        <div class="demo-credentials-card">
          <div class="demo-creds-header">
            <span class="demo-creds-title">⚡ Demo Credentials (${role.toUpperCase()})</span>
            <span style="font-size: 0.75rem; color: var(--text-muted);">${currentMeta.demoOrg}</span>
          </div>
          <div class="demo-creds-row">
            <span>Email / Username:</span>
            <span class="demo-creds-value" id="demoEmailVal">${currentMeta.demoEmail}</span>
          </div>
          <div class="demo-creds-row">
            <span>Password:</span>
            <span class="demo-creds-value" id="demoPassVal">${currentMeta.demoPass}</span>
          </div>
          <div style="margin-top: 0.85rem;">
            <button type="button" class="btn btn-primary btn-sm" style="width: 100%;" onclick="App.autoFillDemoLogin('${currentMeta.demoEmail}', '${currentMeta.demoPass}')">
              <span>⚡</span> One-Click Auto-Fill & Sign In
            </button>
          </div>
        </div>

        ${this.authMode === 'login' ? `
          <!-- Standard Login Form -->
          <form id="loginForm" onsubmit="App.handleLogin(event)">
            <div style="margin-bottom: 1.25rem;">
              <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Email or Username</label>
              <input type="text" id="loginUsernameInput" class="form-control" placeholder="Enter your email" required />
            </div>

            <div style="margin-bottom: 1.5rem;">
              <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Password</label>
              <input type="password" id="loginPasswordInput" class="form-control" placeholder="••••••••" required />
            </div>

            <div id="authErrorMsg" style="display: none; margin-bottom: 1rem; color: var(--accent-rose); font-size: 0.85rem; padding: 0.5rem; background: var(--accent-rose-light); border-radius: var(--radius-sm);"></div>

            <button type="submit" id="submitLoginBtn" class="btn btn-primary btn-lg" style="width: 100%;">
              <span>🔐</span> Sign In to ${currentMeta.title}
            </button>
          </form>

          ${role !== 'admin' ? `
            <div style="margin-top: 1.5rem; text-align: center; font-size: 0.85rem; color: var(--text-secondary);">
              Need a new ${role.toUpperCase()} account?
              <a href="#" style="color: var(--primary); font-weight: 600; text-decoration: none;" onclick="App.toggleAuthMode('register'); return false;">Register Here</a>
            </div>
          ` : ''}
        ` : `
          <!-- Registration Form -->
          <form id="registerForm" onsubmit="App.handleRegister(event, '${role}')">
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-bottom: 1rem;">
              <div>
                <label class="filter-label" style="display: block; margin-bottom: 0.4rem;">Full Name</label>
                <input type="text" id="regNameInput" class="form-control" placeholder="e.g. John Doe" required />
              </div>
              <div>
                <label class="filter-label" style="display: block; margin-bottom: 0.4rem;">Username</label>
                <input type="text" id="regUsernameInput" class="form-control" placeholder="unique_handle" required />
              </div>
            </div>

            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; margin-bottom: 1rem;">
              <div>
                <label class="filter-label" style="display: block; margin-bottom: 0.4rem;">Email</label>
                <input type="email" id="regEmailInput" class="form-control" placeholder="name@domain.org" required />
              </div>
              <div>
                <label class="filter-label" style="display: block; margin-bottom: 0.4rem;">Phone</label>
                <input type="tel" id="regPhoneInput" class="form-control" placeholder="+1 555-0199" required />
              </div>
            </div>

            <div style="margin-bottom: 1rem;">
              <label class="filter-label" style="display: block; margin-bottom: 0.4rem;">Organization Name (Optional)</label>
              <input type="text" id="regOrgInput" class="form-control" placeholder="${role === 'donor' ? 'e.g. Downtown Bistro' : 'e.g. Community Relief Center'}" />
            </div>

            <div style="margin-bottom: 1rem;">
              <label class="filter-label" style="display: block; margin-bottom: 0.4rem;">Address</label>
              <input type="text" id="regAddressInput" class="form-control" placeholder="123 City St, District" required />
            </div>

            <div style="margin-bottom: 1.5rem;">
              <label class="filter-label" style="display: block; margin-bottom: 0.4rem;">Create Password</label>
              <input type="password" id="regPasswordInput" class="form-control" placeholder="Min 6 characters" required />
            </div>

            <div id="authErrorMsg" style="display: none; margin-bottom: 1rem; color: var(--accent-rose); font-size: 0.85rem; padding: 0.5rem; background: var(--accent-rose-light); border-radius: var(--radius-sm);"></div>

            <button type="submit" id="submitRegisterBtn" class="btn btn-primary btn-lg" style="width: 100%;">
              <span>🚀</span> Register & Create Account
            </button>
          </form>

          <div style="margin-top: 1.5rem; text-align: center; font-size: 0.85rem; color: var(--text-secondary);">
            Already have an account?
            <a href="#" style="color: var(--primary); font-weight: 600; text-decoration: none;" onclick="App.toggleAuthMode('login'); return false;">Sign In Instead</a>
          </div>
        `}
      </div>
    `;
  },

  selectPortal(role) {
    this.selectedPortalRole = role;
    this.authMode = 'login';
    const main = document.getElementById('viewContainer');
    if (main) this.renderAuthPortalView(main);
  },

  toggleAuthMode(mode) {
    this.authMode = mode;
    const main = document.getElementById('viewContainer');
    if (main) this.renderAuthPortalView(main);
  },

  async autoFillDemoLogin(username, password) {
    const userInput = document.getElementById('loginUsernameInput');
    const passInput = document.getElementById('loginPasswordInput');
    if (userInput && passInput) {
      userInput.value = username;
      passInput.value = password;
    }

    // Trigger instant login
    try {
      this.showToast(`Signing into ${this.selectedPortalRole.toUpperCase()} portal...`, 'info');
      const res = await API.login(username, password);
      if (res.success && res.user) {
        API.setToken(res.token);
        this.currentUser = res.user;
        this.currentRole = res.user.role;
        this.activeTab = 'dashboard';

        RealtimeClient.connect();
        this.renderHeader();
        this.renderNavigation();
        this.loadActiveView();
        this.fetchNotifications();
        this.showToast(`Welcome back, ${this.currentUser.name}!`, 'success');
      }
    } catch (err) {
      const errBox = document.getElementById('authErrorMsg');
      if (errBox) {
        errBox.style.display = 'block';
        errBox.innerText = err.message;
      }
    }
  },

  async handleLogin(e) {
    e.preventDefault();
    const btn = document.getElementById('submitLoginBtn');
    const errBox = document.getElementById('authErrorMsg');
    const username = document.getElementById('loginUsernameInput').value.trim();
    const password = document.getElementById('loginPasswordInput').value;

    btn.disabled = true;
    btn.innerHTML = 'Authenticating...';
    if (errBox) errBox.style.display = 'none';

    try {
      const res = await API.login(username, password);
      if (res.success && res.user) {
        API.setToken(res.token);
        this.currentUser = res.user;
        this.currentRole = res.user.role;
        this.activeTab = 'dashboard';

        RealtimeClient.connect();
        this.renderHeader();
        this.renderNavigation();
        this.loadActiveView();
        this.fetchNotifications();
        this.showToast(`Welcome, ${this.currentUser.name}!`, 'success');
      }
    } catch (err) {
      if (errBox) {
        errBox.style.display = 'block';
        errBox.innerText = err.message;
      }
      btn.disabled = false;
      btn.innerHTML = `<span>🔐</span> Sign In`;
    }
  },

  async handleRegister(e, role) {
    e.preventDefault();
    const btn = document.getElementById('submitRegisterBtn');
    const errBox = document.getElementById('authErrorMsg');

    const name = document.getElementById('regNameInput').value.trim();
    const username = document.getElementById('regUsernameInput').value.trim();
    const email = document.getElementById('regEmailInput').value.trim();
    const phone = document.getElementById('regPhoneInput').value.trim();
    const organization_name = document.getElementById('regOrgInput')?.value.trim() || '';
    const address = document.getElementById('regAddressInput').value.trim();
    const password = document.getElementById('regPasswordInput').value;

    btn.disabled = true;
    btn.innerHTML = 'Registering...';
    if (errBox) errBox.style.display = 'none';

    try {
      const res = await API.register({
        name,
        username,
        email,
        phone,
        organization_name,
        address,
        password,
        role
      });

      if (res.success && res.user) {
        API.setToken(res.token);
        this.currentUser = res.user;
        this.currentRole = res.user.role;
        this.activeTab = 'dashboard';

        RealtimeClient.connect();
        this.renderHeader();
        this.renderNavigation();
        this.loadActiveView();
        this.fetchNotifications();
        this.showToast(`Account created! Welcome, ${this.currentUser.name}`, 'success');
      }
    } catch (err) {
      if (errBox) {
        errBox.style.display = 'block';
        errBox.innerText = err.message;
      }
      btn.disabled = false;
      btn.innerHTML = `<span>🚀</span> Register & Create Account`;
    }
  },

  // ----------------------------------------------------
  // VIEWS IMPLEMENTATION
  // ----------------------------------------------------

  // 1. Dashboard View
  async renderDashboardView(container) {
    if (this.currentRole === 'donor') {
      const res = await API.getMyDonations();
      const donations = res.donations || [];
      const available = donations.filter(d => d.status === 'Available').length;
      const inProgress = donations.filter(d => d.status === 'Accepted').length;
      const completed = donations.filter(d => d.status === 'Completed').length;
      const totalKg = donations.filter(d => d.status === 'Completed').reduce((sum, d) => sum + d.quantity, 0);

      container.innerHTML = `
        <div class="page-header">
          <div>
            <h1 class="page-title">Donor Dashboard</h1>
            <p class="page-subtitle">Welcome back, ${this.currentUser.name}. Manage surplus food donations and review impact.</p>
          </div>
          <button class="btn btn-primary" id="dashboardAddDonationBtn" onclick="App.navigate('add-donation')">
            <span>➕</span> Register New Donation
          </button>
        </div>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Active / Available</span>
              <div class="stat-icon emerald">📦</div>
            </div>
            <div class="stat-card-value">${available}</div>
            <div class="stat-card-meta">Awaiting NGO acceptance</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">In Progress</span>
              <div class="stat-icon amber">🚚</div>
            </div>
            <div class="stat-card-value">${inProgress}</div>
            <div class="stat-card-meta">Accepted or in collection transit</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Completed Rescues</span>
              <div class="stat-icon teal">✅</div>
            </div>
            <div class="stat-card-value">${completed}</div>
            <div class="stat-card-meta">Successfully delivered to NGOs</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Total Food Rescued</span>
              <div class="stat-icon indigo">🌱</div>
            </div>
            <div class="stat-card-value">${totalKg} kg</div>
            <div class="stat-card-meta">Surplus diverted from landfill</div>
          </div>
        </div>

        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem;">
          <h2 style="font-size: 1.25rem; font-weight: 700;">Recent Donations</h2>
          <button class="btn btn-secondary btn-sm" onclick="App.navigate('my-donations')">View All History →</button>
        </div>

        ${donations.length === 0 ? `
          <div class="empty-state">
            <div class="empty-icon">🍲</div>
            <h3 class="empty-title">No donations registered yet</h3>
            <p class="empty-subtitle">Register your surplus food to start connecting with local hunger relief organizations.</p>
            <button class="btn btn-primary btn-sm" onclick="App.navigate('add-donation')">Register Your First Donation</button>
          </div>
        ` : `
          <div class="cards-grid">
            ${donations.slice(0, 3).map(d => this.renderDonationCard(d, 'donor')).join('')}
          </div>
        `}
      `;
    } else if (this.currentRole === 'ngo') {
      const recsRes = await API.getRecommendations();
      const availRes = await API.getAvailableDonations();
      const myRes = await API.getMyDonations();

      const recs = recsRes.recommendations || [];
      const avail = availRes.donations || [];
      const accepted = myRes.donations || [];

      container.innerHTML = `
        <div class="page-header">
          <div>
            <h1 class="page-title">NGO Relief Dashboard</h1>
            <p class="page-subtitle">${this.currentUser.organization_name || 'Hope Harbor Food Bank'} • Real-time donation intake</p>
          </div>
          <button class="btn btn-primary" onclick="App.navigate('recommendations')">
            <span>✨</span> View AI Recommendations
          </button>
        </div>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Available Donations</span>
              <div class="stat-icon emerald">🍲</div>
            </div>
            <div class="stat-card-value">${avail.length}</div>
            <div class="stat-card-meta">Ready for immediate acceptance</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Smart Recommendations</span>
              <div class="stat-icon teal">✨</div>
            </div>
            <div class="stat-card-value">${recs.length}</div>
            <div class="stat-card-meta">Ranked by proximity & match quality</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Accepted / Active</span>
              <div class="stat-icon indigo">🤝</div>
            </div>
            <div class="stat-card-value">${accepted.filter(d => d.status === 'Accepted').length}</div>
            <div class="stat-card-meta">In volunteer collection pipeline</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Total Completed</span>
              <div class="stat-icon amber">🎉</div>
            </div>
            <div class="stat-card-value">${accepted.filter(d => d.status === 'Completed').length}</div>
            <div class="stat-card-meta">Food distributed to beneficiaries</div>
          </div>
        </div>

        <div style="margin-bottom: 2rem;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem;">
            <h2 style="font-size: 1.25rem; font-weight: 700;">Top Recommended Matches For You</h2>
            <button class="btn btn-secondary btn-sm" onclick="App.navigate('recommendations')">All Recommendations →</button>
          </div>
          ${recs.length === 0 ? `
            <div class="empty-state">
              <div class="empty-icon">🔍</div>
              <h3 class="empty-title">No recommendations right now</h3>
              <p class="empty-subtitle">Check Available Donations or adjust your organizational food requirements in your Profile.</p>
            </div>
          ` : `
            <div class="cards-grid">
              ${recs.slice(0, 3).map(r => this.renderRecommendationCard(r)).join('')}
            </div>
          `}
        </div>
      `;
    } else if (this.currentRole === 'volunteer') {
      const availTasks = await API.getAvailableTasks();
      const myTasks = await API.getMyTasks();

      const available = availTasks.tasks || [];
      const assigned = myTasks.tasks || [];
      const activeCount = assigned.filter(t => t.task_status !== 'Completed').length;
      const completedCount = assigned.filter(t => t.task_status === 'Completed').length;

      container.innerHTML = `
        <div class="page-header">
          <div>
            <h1 class="page-title">Volunteer Mission Hub</h1>
            <p class="page-subtitle">Welcome, ${this.currentUser.name}! Rescue food and deliver nourishment to local communities.</p>
          </div>
          <button class="btn btn-primary" onclick="App.navigate('available-tasks')">
            <span>🚴</span> Browse Available Tasks (${available.length})
          </button>
        </div>

        <div class="stats-grid">
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Tasks Awaiting Pickup</span>
              <div class="stat-icon emerald">🚴</div>
            </div>
            <div class="stat-card-value">${available.length}</div>
            <div class="stat-card-meta">Available collection routes</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Your Active Deliveries</span>
              <div class="stat-icon amber">🚚</div>
            </div>
            <div class="stat-card-value">${activeCount}</div>
            <div class="stat-card-meta">In transit or assigned to you</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Missions Completed</span>
              <div class="stat-icon teal">🏅</div>
            </div>
            <div class="stat-card-value">${completedCount}</div>
            <div class="stat-card-meta">Verified deliveries to NGOs</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-header">
              <span class="stat-card-title">Impact Rating</span>
              <div class="stat-icon rose">⭐</div>
            </div>
            <div class="stat-card-value">5.0 / 5.0</div>
            <div class="stat-card-meta">Based on verified feedback</div>
          </div>
        </div>

        <div style="margin-bottom: 2rem;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem;">
            <h2 style="font-size: 1.25rem; font-weight: 700;">Your Active Tasks</h2>
            <button class="btn btn-secondary btn-sm" onclick="App.navigate('my-tasks')">View All My Tasks →</button>
          </div>
          ${assigned.filter(t => t.task_status !== 'Completed').length === 0 ? `
            <div class="empty-state">
              <div class="empty-icon">🚴</div>
              <h3 class="empty-title">You have no active collection tasks</h3>
              <p class="empty-subtitle">Pick up an available task to start helping transport food from donors to NGOs.</p>
              <button class="btn btn-primary btn-sm" onclick="App.navigate('available-tasks')">View Available Tasks</button>
            </div>
          ` : `
            <div class="cards-grid">
              ${assigned.filter(t => t.task_status !== 'Completed').map(t => this.renderVolunteerTaskCard(t, true)).join('')}
            </div>
          `}
        </div>
      `;
    } else if (this.currentRole === 'admin') {
      await this.renderAdminDashboardView(container);
    }
  },

  // Donor donation registration view.
  renderAddDonationView(container) {
    const defaultTime = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 16);
    const defaultExpiry = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 16);

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Register Surplus Food Donation</h1>
          <p class="page-subtitle">Provide details about your surplus food so nearby NGOs can quickly discover and accept it.</p>
        </div>
      </div>

      <div style="display: grid; grid-template-columns: 1fr 340px; gap: 1.5rem; align-items: start;">
        <div style="background: var(--bg-card); border: 1px solid var(--border-subtle); border-radius: var(--radius-xl); padding: 1.75rem;">
          <form id="addDonationForm" onsubmit="App.handleCreateDonation(event)">
            <!-- Food Type Presets -->
            <div style="margin-bottom: 1.25rem;">
              <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Food Type <span style="color: var(--accent-rose);">*</span></label>
              <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.65rem;">
                <button type="button" class="btn btn-secondary btn-sm preset-btn" onclick="document.getElementById('foodTypeInput').value = 'Cooked Meals'">Cooked Meals</button>
                <button type="button" class="btn btn-secondary btn-sm preset-btn" onclick="document.getElementById('foodTypeInput').value = 'Fresh Produce'">Fresh Produce</button>
                <button type="button" class="btn btn-secondary btn-sm preset-btn" onclick="document.getElementById('foodTypeInput').value = 'Bakery Items'">Bakery Items</button>
                <button type="button" class="btn btn-secondary btn-sm preset-btn" onclick="document.getElementById('foodTypeInput').value = 'Packaged Foods'">Packaged Foods</button>
                <button type="button" class="btn btn-secondary btn-sm preset-btn" onclick="document.getElementById('foodTypeInput').value = 'Dairy & Beverages'">Dairy & Beverages</button>
              </div>
              <input type="text" id="foodTypeInput" class="form-control" placeholder="e.g. Prepared Rice, Curry, and Fresh Breads" required />
            </div>

            <!-- Quantity & Unit -->
            <div style="display: grid; grid-template-columns: 2fr 1fr; gap: 1rem; margin-bottom: 1.25rem;">
              <div>
                <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Quantity <span style="color: var(--accent-rose);">*</span></label>
                <input type="number" id="quantityInput" class="form-control" placeholder="e.g. 40" min="1" step="0.5" required />
              </div>
              <div>
                <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Unit</label>
                <select id="unitInput" class="form-control">
                  <option value="kg">kg</option>
                  <option value="portions">portions</option>
                  <option value="boxes">boxes</option>
                  <option value="liters">liters</option>
                </select>
              </div>
            </div>

            <!-- Pickup Location -->
            <div style="margin-bottom: 1.25rem;">
              <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Pickup Location Address <span style="color: var(--accent-rose);">*</span></label>
              <input type="text" id="pickupLocationInput" class="form-control" value="${this.currentUser.address || '142 Orchard Grove Blvd, Central District'}" required />
            </div>

            <!-- Pickup & Expiry Time -->
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.25rem;">
              <div>
                <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Pickup Ready Time <span style="color: var(--accent-rose);">*</span></label>
                <input type="datetime-local" id="pickupTimeInput" class="form-control" value="${defaultTime}" required />
              </div>
              <div>
                <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Expiry / Best Before</label>
                <input type="datetime-local" id="expiryTimeInput" class="form-control" value="${defaultExpiry}" />
              </div>
            </div>

            <!-- Special Notes -->
            <div style="margin-bottom: 1.5rem;">
              <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Special Handling / Packaging Notes</label>
              <textarea id="specialNotesInput" class="form-control" rows="3" placeholder="e.g. Packed in thermal containers. Vegetarian. Requires refrigerated transport if delayed."></textarea>
            </div>

            <div id="addDonationValidationMessage" style="display: none; margin-bottom: 1rem; padding: 0.75rem; border-radius: var(--radius-md); font-size: 0.85rem;"></div>

            <div style="display: flex; justify-content: flex-end; gap: 1rem;">
              <button type="button" class="btn btn-secondary" onclick="App.navigate('dashboard')">Cancel</button>
              <button type="submit" id="submitDonationBtn" class="btn btn-primary btn-lg">
                <span>🚀</span> Register & Publish Donation
              </button>
            </div>
          </form>
        </div>

        <!-- Sidebar Info -->
        <div style="background: var(--bg-card); border: 1px solid var(--border-subtle); border-radius: var(--radius-xl); padding: 1.5rem;">
          <h3 style="font-size: 1rem; font-weight: 700; margin-bottom: 0.75rem; color: var(--primary);">🌿 How Donation Matching Works</h3>
          <p style="font-size: 0.85rem; color: var(--text-secondary); line-height: 1.5; margin-bottom: 1rem;">
            Once registered, your donation receives a unique tracking ID (<code>DON-xxxx</code>) and immediately enters our <strong>Intelligent Matching Engine</strong>.
          </p>
          <div style="display: flex; flex-direction: column; gap: 0.75rem; font-size: 0.8rem; color: var(--text-secondary);">
            <div style="display: flex; gap: 0.5rem;">
              <span>1️⃣</span>
              <span><strong>Nearby NGOs</strong> get alerted based on proximity & quantity match.</span>
            </div>
            <div style="display: flex; gap: 0.5rem;">
              <span>2️⃣</span>
              <span><strong>Volunteer Drivers</strong> accept the route once the NGO accepts.</span>
            </div>
            <div style="display: flex; gap: 0.5rem;">
              <span>3️⃣</span>
              <span>You receive <strong>real-time tracking updates</strong> at each stage.</span>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  async handleCreateDonation(e) {
    e.preventDefault();
    const btn = document.getElementById('submitDonationBtn');
    const msgBox = document.getElementById('addDonationValidationMessage');
    btn.disabled = true;
    btn.innerHTML = 'Publishing...';

    const food_type = document.getElementById('foodTypeInput').value.trim();
    const quantity = Number(document.getElementById('quantityInput').value);
    const unit = document.getElementById('unitInput').value;
    const pickup_location = document.getElementById('pickupLocationInput').value.trim();
    const pickup_time = document.getElementById('pickupTimeInput').value;
    const expiry_time = document.getElementById('expiryTimeInput').value;
    const special_notes = document.getElementById('specialNotesInput').value.trim();

    if (!food_type || !quantity || !pickup_location || !pickup_time) {
      msgBox.style.display = 'block';
      msgBox.style.background = 'var(--accent-rose-light)';
      msgBox.style.color = 'var(--accent-rose)';
      msgBox.innerHTML = 'Please fill out all mandatory fields.';
      btn.disabled = false;
      btn.innerHTML = '<span>🚀</span> Register & Publish Donation';
      return;
    }

    try {
      const res = await API.createDonation({
        food_type,
        quantity,
        unit,
        pickup_location,
        pickup_time: new Date(pickup_time).toISOString(),
        expiry_time: expiry_time ? new Date(expiry_time).toISOString() : '',
        special_notes
      });

      this.showToast(`Donation registered: ${res.donation.donation_code}`, 'success');
      this.navigate('my-donations');
    } catch (err) {
      msgBox.style.display = 'block';
      msgBox.style.background = 'var(--accent-rose-light)';
      msgBox.style.color = 'var(--accent-rose)';
      msgBox.innerHTML = `Submission error: ${err.message}`;
      btn.disabled = false;
      btn.innerHTML = '<span>🚀</span> Register & Publish Donation';
    }
  },

  // Donor donation history and tracking view.
  async renderMyDonationsView(container) {
    const res = await API.getMyDonations();
    const donations = res.donations || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">My Registered Donations & Tracking</h1>
          <p class="page-subtitle">Track real-time progress from registration to volunteer collection and NGO delivery.</p>
        </div>
        <button class="btn btn-primary" onclick="App.navigate('add-donation')">
          <span>➕</span> Add New Donation
        </button>
      </div>

      <!-- Filter Controls -->
      <div class="filter-bar">
        <div class="filter-group">
          <label class="filter-label">Filter by Status</label>
          <select id="donorStatusFilter" class="form-control" onchange="App.filterMyDonations()">
            <option value="All">All Statuses (${donations.length})</option>
            <option value="Available">Available</option>
            <option value="Accepted">Accepted</option>
            <option value="Completed">Completed</option>
          </select>
        </div>
      </div>

      ${donations.length === 0 ? `
        <div class="empty-state">
          <div class="empty-icon">📦</div>
          <h3 class="empty-title">No donations found</h3>
          <p class="empty-subtitle">You have not registered any surplus food donations yet.</p>
          <button class="btn btn-primary btn-sm" onclick="App.navigate('add-donation')">Register Surplus Food</button>
        </div>
      ` : `
        <div class="cards-grid" id="myDonationsGrid">
          ${donations.map(d => this.renderDonationCard(d, 'donor')).join('')}
        </div>
      `}
    `;
    this._cachedMyDonations = donations;
  },

  filterMyDonations() {
    const status = document.getElementById('donorStatusFilter').value;
    const grid = document.getElementById('myDonationsGrid');
    if (!grid || !this._cachedMyDonations) return;

    let filtered = this._cachedMyDonations;
    if (status !== 'All') {
      filtered = filtered.filter(d => d.status === status);
    }

    if (filtered.length === 0) {
      grid.innerHTML = `<div style="grid-column: 1 / -1;" class="empty-state"><p>No donations matching status: ${status}</p></div>`;
    } else {
      grid.innerHTML = filtered.map(d => this.renderDonationCard(d, 'donor')).join('');
    }
  },

  // NGO available donations view.
  async renderAvailableDonationsView(container) {
    const res = await API.getAvailableDonations();
    const donations = res.donations || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Available Food Donations</h1>
          <p class="page-subtitle">Discover surplus food offerings ready for immediate rescue and distribution.</p>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="App.loadActiveView()">
          <span>🔄</span> Refresh Listings
        </button>
      </div>

      <!-- Filter Controls Bar -->
      <div class="filter-bar">
        <div class="filter-group">
          <label class="filter-label">Food Type</label>
          <select id="filterFoodType" class="form-control" onchange="App.applyAvailableDonationFilters()">
            <option value="All">All Food Types</option>
            <option value="Cooked Meals">Cooked Meals</option>
            <option value="Fresh Produce">Fresh Produce</option>
            <option value="Bakery">Bakery Items</option>
            <option value="Packaged">Packaged Foods</option>
          </select>
        </div>
        <div class="filter-group">
          <label class="filter-label">Pickup Location</label>
          <input type="text" id="filterLocation" class="form-control" placeholder="Search location or district..." oninput="App.applyAvailableDonationFilters()" />
        </div>
        <div class="filter-group">
          <label class="filter-label">Min Quantity (kg)</label>
          <input type="number" id="filterMinQty" class="form-control" placeholder="e.g. 10" min="0" oninput="App.applyAvailableDonationFilters()" />
        </div>
      </div>

      <div id="availableDonationsContent">
        ${donations.length === 0 ? `
          <div class="empty-state">
            <div class="empty-icon">🍲</div>
            <h3 class="empty-title">No donations currently available</h3>
            <p class="empty-subtitle">All active food donations have been accepted or no matching surplus has been registered yet.</p>
          </div>
        ` : `
          <div class="cards-grid">
            ${donations.map(d => this.renderDonationCard(d, 'ngo_available')).join('')}
          </div>
        `}
      </div>
    `;
    this._cachedAvailableDonations = donations;
  },

  async applyAvailableDonationFilters() {
    const food_type = document.getElementById('filterFoodType')?.value;
    const location = document.getElementById('filterLocation')?.value;
    const min_quantity = document.getElementById('filterMinQty')?.value;

    const contentDiv = document.getElementById('availableDonationsContent');
    if (!contentDiv) return;

    try {
      const res = await API.getAvailableDonations({ food_type, location, min_quantity });
      const list = res.donations || [];
      if (list.length === 0) {
        contentDiv.innerHTML = `
          <div class="empty-state">
            <div class="empty-icon">🔍</div>
            <h3 class="empty-title">No matching donations found</h3>
            <p class="empty-subtitle">Try adjusting your food type, location, or quantity filters.</p>
          </div>
        `;
      } else {
        contentDiv.innerHTML = `
          <div class="cards-grid">
            ${list.map(d => this.renderDonationCard(d, 'ngo_available')).join('')}
          </div>
        `;
      }
    } catch (err) {
      this.showToast(`Error filtering donations: ${err.message}`, 'error');
    }
  },

  // NGO intelligent recommendations view.
  async renderRecommendationsView(container) {
    const res = await API.getRecommendations();
    const recs = res.recommendations || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Intelligent Donation Matches</h1>
          <p class="page-subtitle">Ranked matches based on location proximity (30%), food type (30%), quantity (20%), and urgency (20%).</p>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="App.navigate('profile')">
          <span>⚙️</span> Edit Requirements
        </button>
      </div>

      ${recs.length === 0 ? `
        <div class="empty-state">
          <div class="empty-icon">✨</div>
          <h3 class="empty-title">No recommendations right now</h3>
          <p class="empty-subtitle">All matching surplus food has already been reserved. Check Available Donations or update your organization requirements.</p>
          <button class="btn btn-primary btn-sm" onclick="App.navigate('available-donations')">Browse All Available Donations</button>
        </div>
      ` : `
        <div class="cards-grid">
          ${recs.map(r => this.renderRecommendationCard(r)).join('')}
        </div>
      `}
    `;
  },

  // NGO accepted donations and tracking view.
  async renderNgoAcceptedView(container) {
    const res = await API.getMyDonations();
    const list = res.donations || [];
    const activeList = list.filter(d => d.status !== 'Completed');
    const completedList = list.filter(d => d.status === 'Completed');

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Accepted Donations & Live Route Tracking</h1>
          <p class="page-subtitle">Monitor volunteer courier dispatch, collection routes, and confirm deliveries to your facility.</p>
        </div>
        <div style="display: flex; gap: 0.5rem;">
          <button class="btn btn-secondary btn-sm" onclick="App.loadActiveView()">
            <span>🔄</span> Refresh
          </button>
          <button class="btn btn-primary btn-sm" onclick="App.navigate('recommendations')">
            <span>✨</span> Browse Smart Matches
          </button>
        </div>
      </div>

      <div class="stats-grid" style="margin-bottom: 1.5rem;">
        <div class="stat-card" style="padding: 1rem 1.25rem;">
          <div class="stat-card-header">
            <span class="stat-card-title">Accepted Donations</span>
            <div class="stat-icon indigo">🤝</div>
          </div>
          <div class="stat-card-value">${list.length}</div>
          <div class="stat-card-meta">Total claims managed</div>
        </div>
        <div class="stat-card" style="padding: 1rem 1.25rem;">
          <div class="stat-card-header">
            <span class="stat-card-title">In Collection Pipeline</span>
            <div class="stat-icon amber">🚚</div>
          </div>
          <div class="stat-card-value">${activeList.length}</div>
          <div class="stat-card-meta">Awaiting pickup or in transit</div>
        </div>
        <div class="stat-card" style="padding: 1rem 1.25rem;">
          <div class="stat-card-header">
            <span class="stat-card-title">Safely Delivered</span>
            <div class="stat-icon emerald">🎉</div>
          </div>
          <div class="stat-card-value">${completedList.length}</div>
          <div class="stat-card-meta">Distributed to community</div>
        </div>
      </div>

      ${list.length === 0 ? `
        <div class="empty-state">
          <div class="empty-icon">🤝</div>
          <h3 class="empty-title">No accepted donations yet</h3>
          <p class="empty-subtitle">Browse available or recommended donations and accept them to start collection.</p>
          <button class="btn btn-primary btn-sm" onclick="App.navigate('recommendations')">Browse Recommendations</button>
        </div>
      ` : `
        <div class="cards-grid">
          ${list.map(d => this.renderDonationCard(d, 'ngo_accepted')).join('')}
        </div>
      `}
    `;
  },

  // Volunteer available tasks view.
  async renderAvailableTasksView(container) {
    const res = await API.getAvailableTasks();
    const tasks = res.tasks || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Available Collection Tasks</h1>
          <p class="page-subtitle">Select nearby routes to transport food from donors to recipient NGOs.</p>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="App.loadActiveView()">
          <span>🔄</span> Refresh Tasks
        </button>
      </div>

      <div class="filter-bar">
        <div class="filter-group">
          <label class="filter-label">Location Search</label>
          <input type="text" id="taskLocationFilter" class="form-control" placeholder="Search pickup or delivery address..." oninput="App.filterAvailableTasks()" />
        </div>
      </div>

      <div id="availableTasksContent">
        ${tasks.length === 0 ? `
          <div class="empty-state">
            <div class="empty-icon">🚴</div>
            <h3 class="empty-title">No collection tasks available</h3>
            <p class="empty-subtitle">All current accepted donations already have volunteers assigned. Check back shortly!</p>
          </div>
        ` : `
          <div class="cards-grid">
            ${tasks.map(t => this.renderVolunteerTaskCard(t, false)).join('')}
          </div>
        `}
      </div>
    `;
    this._cachedAvailableTasks = tasks;
  },

  filterAvailableTasks() {
    const q = document.getElementById('taskLocationFilter')?.value.toLowerCase() || '';
    const container = document.getElementById('availableTasksContent');
    if (!container || !this._cachedAvailableTasks) return;

    const filtered = this._cachedAvailableTasks.filter(t => 
      t.pickup_location.toLowerCase().includes(q) || t.delivery_location.toLowerCase().includes(q)
    );

    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state"><p>No tasks matching "${q}"</p></div>`;
    } else {
      container.innerHTML = `<div class="cards-grid">${filtered.map(t => this.renderVolunteerTaskCard(t, false)).join('')}</div>`;
    }
  },

  // Volunteer assigned tasks view.
  async renderMyTasksView(container) {
    const res = await API.getMyTasks();
    const tasks = res.tasks || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">My Collection Tasks & Progress</h1>
          <p class="page-subtitle">Manage your assigned deliveries and update pickup and dropoff status.</p>
        </div>
        <button class="btn btn-primary" onclick="App.navigate('available-tasks')">
          <span>🚴</span> Find New Tasks
        </button>
      </div>

      ${tasks.length === 0 ? `
        <div class="empty-state">
          <div class="empty-icon">📦</div>
          <h3 class="empty-title">You have no tasks assigned</h3>
          <p class="empty-subtitle">Accept a collection task to start delivering food.</p>
          <button class="btn btn-primary btn-sm" onclick="App.navigate('available-tasks')">Browse Available Tasks</button>
        </div>
      ` : `
        <div class="cards-grid">
          ${tasks.map(t => this.renderVolunteerTaskCard(t, true)).join('')}
        </div>
      `}
    `;
  },

  // Admin monitoring dashboard view.
  async renderAdminDashboardView(container) {
    const res = await API.getAdminDashboard();
    const feedbackRes = await API.getAdminFeedback();
    const { metrics, donations } = res;
    const feedback = feedbackRes.feedback || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Admin Monitoring Dashboard</h1>
          <p class="page-subtitle">Centralized oversight of all platform donation lifecycles, KPIs, and operational delays.</p>
        </div>
        <div style="display: flex; gap: 0.5rem;">
          <button class="btn btn-secondary btn-sm" id="adminRefreshBtn" onclick="App.loadActiveView()">
            <span>🔄</span> Refresh Data
          </button>
          <button class="btn btn-outline-primary btn-sm" onclick="App.navigate('delayed')">
            <span>⚠️</span> Delayed Items (${metrics.delayed_count})
          </button>
        </div>
      </div>

      <!-- KPI Metrics -->
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-title">Total Donations</span>
            <div class="stat-icon emerald">📦</div>
          </div>
          <div class="stat-card-value">${metrics.total_donations}</div>
          <div class="stat-card-meta">Platform-wide total</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-title">Surplus Food Rescued</span>
            <div class="stat-icon teal">🌱</div>
          </div>
          <div class="stat-card-value">${metrics.total_kg} kg</div>
          <div class="stat-card-meta">Successfully delivered</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-title">In-Transit / Active</span>
            <div class="stat-icon amber">🚚</div>
          </div>
          <div class="stat-card-value">${metrics.in_transit_count}</div>
          <div class="stat-card-meta">Assigned or being collected</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-title">Attention Required</span>
            <div class="stat-icon rose">⚠️</div>
          </div>
          <div class="stat-card-value">${metrics.delayed_count}</div>
          <div class="stat-card-meta">Exceeding delay thresholds</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-header">
            <span class="stat-card-title">Platform Satisfaction</span>
            <div class="stat-icon rose">⭐</div>
          </div>
          <div class="stat-card-value">${metrics.avg_rating} / 5.0</div>
          <div class="stat-card-meta">Verified ratings</div>
        </div>
      </div>

      <!-- Filter & Search Controls -->
      <div class="filter-bar">
        <div class="filter-group">
          <label class="filter-label">Filter by Status</label>
          <select id="adminStatusFilter" class="form-control" onchange="App.applyAdminFilter()">
            <option value="All">All Statuses (${donations.length})</option>
            <option value="Available">Available (${metrics.available_count})</option>
            <option value="Accepted">Accepted (${metrics.accepted_count})</option>
            <option value="In-Transit">In-Transit (${metrics.in_transit_count})</option>
            <option value="Completed">Completed (${metrics.completed_count})</option>
          </select>
        </div>
        <div class="filter-group" style="flex: 2;">
          <label class="filter-label">Search Records</label>
          <input type="text" id="adminSearchInput" class="form-control" placeholder="Search by donation ID, food type, donor name..." oninput="App.applyAdminFilter()" />
        </div>
      </div>

      <!-- Records Table -->
      <div class="table-responsive">
        <table class="data-table" id="adminDonationsTable">
          <thead>
            <tr>
              <th>ID</th>
              <th>Food & Quantity</th>
              <th>Donor</th>
              <th>Recipient NGO</th>
              <th>Volunteer</th>
              <th>Status</th>
              <th>Created / Updated</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="adminTableBody">
            ${donations.map(d => this.renderAdminTableRow(d)).join('')}
          </tbody>
        </table>
      </div>

      <div style="margin-top: 2rem;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem;">
          <h2 style="font-size: 1.15rem; font-weight: 700;">Recent Feedback</h2>
          <span class="badge badge-available">${feedback.length} submitted</span>
        </div>
        ${feedback.length === 0 ? `
          <div class="empty-state"><p>No feedback has been submitted yet.</p></div>
        ` : `
          <div class="cards-grid">
            ${feedback.slice(0, 6).map(item => `
              <div class="item-card">
                <div>
                  <div class="item-card-header">
                    <div>
                      <span class="item-code">${item.donation_code}</span>
                      <h3 class="item-title">${item.rating}/5 stars</h3>
                    </div>
                    <span class="badge badge-completed">${item.user_role}</span>
                  </div>
                  <p style="color: var(--text-secondary); margin-top: 0.75rem;">${item.comment}</p>
                </div>
                <div class="item-card-footer">
                  <span>${item.user_name}</span>
                  <span style="color: var(--text-muted);">${new Date(item.created_at).toLocaleString()}</span>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </div>
    `;
    this._cachedAdminDonations = donations;
  },

  async applyAdminFilter() {
    const status = document.getElementById('adminStatusFilter')?.value || 'All';
    const search = document.getElementById('adminSearchInput')?.value || '';
    const body = document.getElementById('adminTableBody');
    if (!body) return;

    try {
      const res = await API.getAdminDashboard({ status, search });
      if (res.donations.length === 0) {
        body.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 2rem;">No matching donation records found.</td></tr>`;
      } else {
        body.innerHTML = res.donations.map(d => this.renderAdminTableRow(d)).join('');
      }
    } catch (err) {
      this.showToast(`Error: ${err.message}`, 'error');
    }
  },

  renderAdminTableRow(d) {
    const statusBadge = this.getStatusBadge(d.status);
    const delayPill = d.is_delayed
      ? `<span class="badge badge-delayed" title="${d.delay_reason}">⚠️ Delayed</span>`
      : '';

    return `
      <tr>
        <td>
          <span style="font-family: monospace; font-weight: 700; color: var(--text-primary);">${d.donation_code}</span>
          ${delayPill}
        </td>
        <td>
          <strong>${d.food_type}</strong><br />
          <span style="font-size: 0.8rem; color: var(--text-muted);">${d.quantity} ${d.unit}</span>
        </td>
        <td>
          ${d.donor_organization || d.donor_name}<br />
          <span style="font-size: 0.75rem; color: var(--text-muted);">${d.pickup_location}</span>
        </td>
        <td>
          ${d.ngo_organization || d.ngo_name || '<em style="color: var(--text-muted);">Unassigned</em>'}
        </td>
        <td>
          ${d.volunteer_name ? `🚴 ${d.volunteer_name}` : '<em style="color: var(--text-muted);">-</em>'}
        </td>
        <td>${statusBadge}</td>
        <td>
          <span style="font-size: 0.8rem;">${new Date(d.created_at).toLocaleDateString()}</span><br />
          <span style="font-size: 0.75rem; color: var(--text-muted);">${new Date(d.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
        </td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="App.openTrackingModal(${d.id})">Track</button>
        </td>
      </tr>
    `;
  },

  // Admin delayed activities view.
  async renderAdminDelayedView(container) {
    const res = await API.getDelayedActivities();
    const delayed = res.delayed_donations || [];

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Activities Requiring Attention</h1>
          <p class="page-subtitle">Platform algorithm flags donations that exceed standard operational response thresholds.</p>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="App.navigate('dashboard')">
          ← Back to Admin Dashboard
        </button>
      </div>

      ${delayed.length === 0 ? `
        <div class="empty-state">
          <div class="empty-icon">✅</div>
          <h3 class="empty-title">All activities on schedule!</h3>
          <p class="empty-subtitle">No donations or tasks currently exceed delay thresholds. Everything is flowing smoothly.</p>
        </div>
      ` : `
        <div style="display: flex; flex-direction: column; gap: 1rem;">
          ${delayed.map(d => `
            <div class="item-card" style="border-left: 4px solid var(--accent-rose);">
              <div class="item-card-header">
                <div>
                  <span class="item-code">${d.donation_code}</span>
                  <h3 class="item-title">${d.food_type} (${d.quantity} ${d.unit})</h3>
                </div>
                <span class="badge badge-delayed">Attention Required</span>
              </div>
              <div style="background: var(--accent-rose-light); border: 1px solid rgba(244, 63, 94, 0.3); border-radius: var(--radius-md); padding: 0.75rem; margin: 0.5rem 0; color: var(--accent-rose); font-size: 0.85rem; font-weight: 600;">
                ⚠️ ${d.delay_reason}
              </div>
              <div class="item-details-list">
                <div class="detail-row">
                  <span class="detail-icon">🏢</span>
                  <span>Donor: ${d.donor_organization || d.donor_name} (${d.pickup_location})</span>
                </div>
                <div class="detail-row">
                  <span class="detail-icon">🤝</span>
                  <span>NGO: ${d.ngo_organization || d.ngo_name || 'Not yet accepted by any NGO'}</span>
                </div>
                <div class="detail-row">
                  <span class="detail-icon">🚴</span>
                  <span>Volunteer: ${d.volunteer_name || 'Awaiting volunteer driver assignment'}</span>
                </div>
              </div>
              <div class="item-card-footer">
                <span style="font-size: 0.8rem; color: var(--text-muted);">Created: ${new Date(d.created_at).toLocaleString()}</span>
                <button class="btn btn-primary btn-sm" onclick="App.openTrackingModal(${d.id})">Investigate Activity</button>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    `;
  },

  // User profile view.
  async renderProfileView(container) {
    const res = await API.getProfile();
    const user = res.user;
    this.currentUser = user;

    container.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Manage User Profile</h1>
          <p class="page-subtitle">Update your personal, contact, and organization information.</p>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="App.handleSignOut()">
          <span>🚪</span> Sign Out of Account
        </button>
      </div>

      <div style="max-width: 680px; background: var(--bg-card); border: 1px solid var(--border-subtle); border-radius: var(--radius-xl); padding: 1.75rem;">
        <form id="profileForm" onsubmit="App.handleUpdateProfile(event)">
          <div style="display: flex; align-items: center; gap: 1rem; margin-bottom: 1.5rem; padding-bottom: 1.25rem; border-bottom: 1px solid var(--border-subtle);">
            <div class="user-avatar-circle" style="width: 54px; height: 54px; font-size: 1.25rem;">
              ${user.name.split(' ').map(n=>n[0]).join('').slice(0,2)}
            </div>
            <div>
              <h2 style="font-size: 1.15rem; font-weight: 700;">${user.name}</h2>
              <span class="badge badge-${user.role === 'admin' ? 'delayed' : 'available'}">${user.role.toUpperCase()} ACCOUNT</span>
            </div>
          </div>

          <div style="margin-bottom: 1.25rem;">
            <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Full Name <span style="color: var(--accent-rose);">*</span></label>
            <input type="text" id="profName" class="form-control" value="${user.name}" required />
          </div>

          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1.25rem;">
            <div>
              <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Email Address</label>
              <input type="email" class="form-control" value="${user.email}" disabled />
            </div>
            <div>
              <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Phone Number <span style="color: var(--accent-rose);">*</span></label>
              <input type="tel" id="profPhone" class="form-control" value="${user.phone}" required />
            </div>
          </div>

          <div style="margin-bottom: 1.25rem;">
            <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Organization Name</label>
            <input type="text" id="profOrg" class="form-control" value="${user.organization_name || ''}" placeholder="e.g. Hope Harbor Food Bank" />
          </div>

          <div style="margin-bottom: 1.25rem;">
            <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Physical Address <span style="color: var(--accent-rose);">*</span></label>
            <input type="text" id="profAddress" class="form-control" value="${user.address}" required />
          </div>

          ${user.role === 'ngo' ? `
            <div style="margin-top: 1.5rem; padding-top: 1.25rem; border-top: 1px solid var(--border-subtle);">
              <h3 style="font-size: 1rem; font-weight: 700; color: var(--primary); margin-bottom: 0.75rem;">✨ NGO Matching Requirements</h3>
              
              <div style="margin-bottom: 1rem;">
                <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Preferred Food Categories (comma-separated)</label>
                <input type="text" id="profPrefFoods" class="form-control" value="${user.ngo_requirements?.preferred_food_types || 'Cooked Meals,Fresh Produce,Bakery Items'}" />
              </div>

              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin-bottom: 1rem;">
                <div>
                  <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Min Quantity (kg)</label>
                  <input type="number" id="profMinQty" class="form-control" value="${user.ngo_requirements?.min_quantity || 5}" />
                </div>
                <div>
                  <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Max Quantity Capacity (kg)</label>
                  <input type="number" id="profMaxQty" class="form-control" value="${user.ngo_requirements?.max_quantity || 200}" />
                </div>
              </div>
            </div>
          ` : ''}

          <div style="margin-top: 1.5rem; display: flex; justify-content: space-between; align-items: center;">
            <button type="button" class="btn btn-secondary btn-sm" onclick="App.handleSignOut()">
              Sign Out
            </button>
            <button type="submit" id="saveProfileBtn" class="btn btn-primary">Save Changes</button>
          </div>
        </form>
      </div>
    `;
  },

  async handleUpdateProfile(e) {
    e.preventDefault();
    const btn = document.getElementById('saveProfileBtn');
    btn.disabled = true;
    btn.innerHTML = 'Saving...';

    const payload = {
      name: document.getElementById('profName').value.trim(),
      phone: document.getElementById('profPhone').value.trim(),
      organization_name: document.getElementById('profOrg')?.value.trim() || '',
      address: document.getElementById('profAddress').value.trim()
    };

    if (this.currentUser.role === 'ngo') {
      payload.preferred_food_types = document.getElementById('profPrefFoods')?.value.trim();
      payload.min_quantity = Number(document.getElementById('profMinQty')?.value);
      payload.max_quantity = Number(document.getElementById('profMaxQty')?.value);
    }

    try {
      const res = await API.updateProfile(payload);
      this.currentUser = res.user;
      this.renderHeader();
      this.showToast('Profile updated successfully!', 'success');
    } catch (err) {
      this.showToast(`Update error: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = 'Save Changes';
    }
  },

  // ----------------------------------------------------
  // CARD RENDERERS & ACTIONS
  // ----------------------------------------------------

  renderDonationCard(d, viewContext) {
    const statusBadge = this.getStatusBadge(d.status);
    const isCompleted = d.status === 'Completed';

    let actionBtn = '';
    if (viewContext === 'donor') {
      actionBtn = `
        <button class="btn btn-secondary btn-sm" onclick="App.openTrackingModal(${d.id})">
          <span>📍</span> Track Status
        </button>
        ${isCompleted ? `
          <button class="btn ${d.feedback_id ? 'btn-secondary' : 'btn-primary'} btn-sm" onclick="App.openFeedbackModal(${d.id})">
            ${d.feedback_id ? `⭐ Rated (${d.feedback_rating}★)` : '⭐ Leave Feedback'}
          </button>
        ` : ''}
      `;
    } else if (viewContext === 'ngo_available') {
      actionBtn = `
        <button class="btn btn-secondary btn-sm" onclick="App.openDonationDetailsModal(${d.id})">View Details</button>
        <button class="btn btn-primary btn-sm" onclick="App.handleAcceptDonation(${d.id})">Accept Donation</button>
      `;
    } else if (viewContext === 'ngo_accepted') {
      actionBtn = `
        <button class="btn btn-primary btn-sm" onclick="App.openTrackingModal(${d.id})">
          <span>📍</span> Live Tracking
        </button>
        ${isCompleted ? `
          <button class="btn ${d.feedback_id ? 'btn-secondary' : 'btn-outline'} btn-sm" onclick="App.openFeedbackModal(${d.id})">
            ${d.feedback_id ? `⭐ Rated (${d.feedback_rating}★)` : '⭐ Leave Feedback'}
          </button>
        ` : ''}
      `;
    }

    return `
      <div class="item-card" id="donation-card-${d.id}">
        <div>
          <div class="item-card-header">
            <div>
              <span class="item-code">${d.donation_code}</span>
              <h3 class="item-title">${d.food_type}</h3>
            </div>
            ${statusBadge}
          </div>

          <div class="item-details-list">
            <div class="detail-row">
              <span class="detail-icon">⚖️</span>
              <span><strong>${d.quantity} ${d.unit}</strong></span>
            </div>
            <div class="detail-row">
              <span class="detail-icon">📍</span>
              <span>${d.pickup_location}</span>
            </div>
            <div class="detail-row">
              <span class="detail-icon">⏰</span>
              <span>Ready: ${new Date(d.pickup_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            ${viewContext === 'ngo_accepted' ? `
              <div class="detail-row" style="background: rgba(255, 255, 255, 0.03); padding: 0.4rem 0.6rem; border-radius: var(--radius-sm); margin-top: 0.25rem;">
                <span class="detail-icon">🚴</span>
                <span style="font-size: 0.825rem;">
                  ${d.volunteer_name ? `<strong>Courier:</strong> ${d.volunteer_name} (${d.task_status || 'In Transit'})` : `<span style="color: var(--accent-amber);">Volunteer: Awaiting driver pickup</span>`}
                </span>
              </div>
            ` : ''}
            ${d.special_notes ? `
              <div class="detail-row" style="font-size: 0.8rem; font-style: italic;">
                <span class="detail-icon">📝</span>
                <span>${d.special_notes}</span>
              </div>
            ` : ''}
          </div>
        </div>

        <div class="item-card-footer">
          <div style="font-size: 0.75rem; color: var(--text-muted);">
            Donor: <strong>${d.donor_organization || d.donor_name || 'Donor'}</strong>
          </div>
          <div style="display: flex; gap: 0.5rem;">
            ${actionBtn}
          </div>
        </div>
      </div>
    `;
  },

  renderRecommendationCard(r) {
    return `
      <div class="item-card rec-card" id="rec-card-${r.id}">
        <div>
          <div class="item-card-header">
            <div>
              <span class="item-code">${r.donation_code}</span>
              <h3 class="item-title">${r.food_type}</h3>
            </div>
            <div class="match-score-badge">
              <span>✨</span> ${r.match_score}% Match
            </div>
          </div>

          <!-- Explanation Box -->
          <div class="match-explanation-box">
            ${r.explanation}
          </div>

          <!-- Score Breakdown Bars -->
          <div class="score-bars-container">
            <div class="score-bar-item">
              <div class="score-bar-label">
                <span>Distance (~${r.distance_km}km)</span>
                <span>${r.score_breakdown.location}%</span>
              </div>
              <div class="score-progress-track">
                <div class="score-progress-fill" style="width: ${r.score_breakdown.location}%;"></div>
              </div>
            </div>
            <div class="score-bar-item">
              <div class="score-bar-label">
                <span>Food Compatibility</span>
                <span>${r.score_breakdown.food_type}%</span>
              </div>
              <div class="score-progress-track">
                <div class="score-progress-fill" style="width: ${r.score_breakdown.food_type}%;"></div>
              </div>
            </div>
          </div>

          <div class="item-details-list" style="margin-top: 0.75rem;">
            <div class="detail-row">
              <span class="detail-icon">⚖️</span>
              <span><strong>${r.quantity} ${r.unit}</strong> from ${r.donor_organization || r.donor_name}</span>
            </div>
            <div class="detail-row">
              <span class="detail-icon">📍</span>
              <span>${r.pickup_location}</span>
            </div>
          </div>
        </div>

        <div class="item-card-footer">
          <button class="btn btn-secondary btn-sm" onclick="App.openDonationDetailsModal(${r.id})">Details</button>
          <button class="btn btn-primary btn-sm" onclick="App.handleAcceptDonation(${r.id})">
            <span>🤝</span> Accept Match
          </button>
        </div>
      </div>
    `;
  },

  renderVolunteerTaskCard(t, isAssigned = false) {
    let actionBtn = '';
    if (!isAssigned) {
      actionBtn = `
        <button class="btn btn-primary btn-sm" onclick="App.handleAcceptTask(${t.id})">
          <span>🚴</span> Accept Task
        </button>
      `;
    } else {
      if (t.task_status === 'Assigned') {
        actionBtn = `
          <button class="btn btn-secondary btn-sm" onclick="App.openTrackingModal(${t.donation_id})">
            <span>📍</span> Track Route
          </button>
          <button class="btn btn-primary btn-sm" onclick="App.handleUpdateTaskStatus(${t.id}, 'Collected')">
            <span>📦</span> Confirm Pickup (Collected)
          </button>
        `;
      } else if (t.task_status === 'Collected') {
        actionBtn = `
          <button class="btn btn-secondary btn-sm" onclick="App.openTrackingModal(${t.donation_id})">
            <span>📍</span> Track Route
          </button>
          <button class="btn btn-primary btn-sm" style="background: linear-gradient(135deg, #059669, #047857);" onclick="App.handleUpdateTaskStatus(${t.id}, 'Delivered')">
            <span>✅</span> Confirm Delivery to NGO
          </button>
        `;
      } else if (t.task_status === 'Completed') {
        actionBtn = `
          <button class="btn btn-secondary btn-sm" onclick="App.openTrackingModal(${t.donation_id})">
            <span>📍</span> View Tracking
          </button>
          <button class="btn ${t.feedback_id ? 'btn-secondary' : 'btn-primary'} btn-sm" onclick="App.openFeedbackModal(${t.donation_id})">
            ${t.feedback_id ? `⭐ Rated (${t.feedback_rating}★)` : '⭐ Leave Feedback'}
          </button>
        `;
      }
    }

    return `
      <div class="item-card" id="task-card-${t.id}">
        <div>
          <div class="item-card-header">
            <div>
              <span class="item-code">${t.task_code}</span>
              <h3 class="item-title">${t.food_type}</h3>
            </div>
            <span class="badge badge-${t.task_status === 'Completed' ? 'completed' : (t.task_status === 'Collected' ? 'collected' : 'accepted')}">
              ${t.task_status}
            </span>
          </div>

          <div class="item-details-list">
            <div class="detail-row">
              <span class="detail-icon">⚖️</span>
              <span><strong>${t.food_quantity} ${t.unit}</strong></span>
            </div>
            <div class="detail-row">
              <span class="detail-icon">📍</span>
              <div>
                <strong>Pickup:</strong> ${t.pickup_location}
              </div>
            </div>
            <div class="detail-row">
              <span class="detail-icon">🏢</span>
              <div>
                <strong>Deliver to:</strong> ${t.delivery_location}
              </div>
            </div>
            <div class="detail-row">
              <span class="detail-icon">⏰</span>
              <span>Pickup Window: ${new Date(t.pickup_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          </div>
        </div>

        <div class="item-card-footer">
          <div style="font-size: 0.75rem; color: var(--text-muted);">
            Route: Donor → NGO
          </div>
          <div>
            ${actionBtn}
          </div>
        </div>
      </div>
    `;
  },

  getStatusBadge(status) {
    if (status === 'Available') return `<span class="badge badge-available">● Available</span>`;
    if (status === 'Accepted') return `<span class="badge badge-accepted">● Accepted</span>`;
    if (status === 'Completed') return `<span class="badge badge-completed">● Completed</span>`;
    return `<span class="badge">${status}</span>`;
  },

  // ----------------------------------------------------
  // WORKFLOW ACTION HANDLERS
  // ----------------------------------------------------

  async handleAcceptDonation(donationId) {
    try {
      const res = await API.acceptDonation(donationId);
      this.showToast(res.message || 'Donation accepted! Directing to Accepted Donations & Tracking...', 'success');

      if (this.currentRole === 'ngo') {
        // Direct to Accepted Donations tab and open tracking modal immediately
        await this.navigate('accepted-donations');
        setTimeout(async () => {
          const card = document.getElementById(`donation-card-${donationId}`);
          if (card) {
            card.scrollIntoView({ behavior: 'smooth', block: 'center' });
            card.classList.add('highlight-accepted');
          }
          await this.openTrackingModal(donationId);
        }, 150);
      } else {
        await this.loadActiveView();
      }
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  },

  async handleAcceptTask(taskId) {
    try {
      const res = await API.acceptTask(taskId);
      this.showToast(res.message, 'success');
      await this.navigate('my-tasks');
      if (res.task?.donation_id) {
        await this.openTrackingModal(res.task.donation_id);
      }
    } catch (err) {
      if (/already been accepted|already accepted|no longer available/i.test(err.message)) {
        this.showToast('This task was just claimed by another volunteer. The available task list has been refreshed.', 'info');
        await this.navigate('available-tasks');
      } else {
        this.showToast(err.message, 'error');
      }
    }
  },

  async handleUpdateTaskStatus(taskId, status) {
    try {
      const res = await API.updateTaskStatus(taskId, status);
      this.showToast(res.message, 'success');
      this.loadActiveView();
    } catch (err) {
      this.showToast(err.message, 'error');
    }
  },

  // ----------------------------------------------------
  // Modals and timeline tracking.
  // ----------------------------------------------------

  async openTrackingModal(donationId, isBackgroundRefresh = false) {
    this.activeTrackingDonationId = donationId;
    const modal = document.getElementById('genericModal');
    const content = document.getElementById('modalContent');
    if (!modal || !content) return;

    modal.classList.add('active');
    if (!isBackgroundRefresh) {
      content.innerHTML = `
        <div style="text-align: center; padding: 3rem 1.5rem;">
          <div style="display: inline-block; width: 32px; height: 32px; border: 3px solid var(--border-subtle); border-top-color: var(--primary); border-radius: 50%; animation: spin 0.8s linear infinite;"></div>
          <p style="margin-top: 1rem; color: var(--text-muted); font-size: 0.875rem;">Loading live tracking & route details...</p>
        </div>
      `;
    }

    try {
      const res = await API.getDonationTracking(donationId);
      const { donation, task, timeline } = res;
      const isCompleted = donation.status === 'Completed';

      content.innerHTML = `
        <div class="modal-header">
          <div>
            <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.25rem;">
              <span class="item-code">${donation.donation_code}</span>
              ${this.getStatusBadge(donation.status)}
            </div>
            <h2 class="modal-title" style="font-size: 1.25rem;">${donation.food_type} Tracking & Route</h2>
          </div>
          <button class="btn btn-secondary btn-sm" onclick="App.closeModal()" title="Close">✕</button>
        </div>

        <div class="modal-body" style="padding: 1.25rem 1.5rem;">
          <!-- Key Metrics Grid -->
          <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 0.75rem; background: var(--bg-card); padding: 1rem; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); margin-bottom: 1.25rem;">
            <div>
              <div style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Quantity</div>
              <div style="font-size: 1.1rem; font-weight: 700; color: var(--text-primary); margin-top: 2px;">${donation.quantity} ${donation.unit}</div>
            </div>
            <div>
              <div style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Donor Org</div>
              <div style="font-size: 0.95rem; font-weight: 600; color: var(--text-primary); margin-top: 2px;">${donation.donor_organization || donation.donor_name}</div>
            </div>
            <div>
              <div style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Recipient NGO</div>
              <div style="font-size: 0.95rem; font-weight: 600; color: var(--primary); margin-top: 2px;">${donation.ngo_organization || donation.ngo_name || 'Awaiting NGO'}</div>
            </div>
            <div>
              <div style="font-size: 0.75rem; color: var(--text-muted); text-transform: uppercase;">Task ID</div>
              <div style="font-size: 0.95rem; font-weight: 600; margin-top: 2px;"><code>${task ? task.task_code : 'Pending'}</code></div>
            </div>
          </div>

          <!-- Pickup & Delivery Route Card -->
          <div style="background: var(--bg-card); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 0.9rem 1.1rem; margin-bottom: 1.25rem;">
            <div style="display: flex; flex-direction: column; gap: 0.6rem; font-size: 0.875rem;">
              <div style="display: flex; gap: 0.5rem; align-items: flex-start;">
                <span style="font-size: 1rem;">📍</span>
                <div>
                  <strong style="color: var(--text-primary);">Pickup Address:</strong>
                  <span style="color: var(--text-secondary); margin-left: 0.25rem;">${donation.pickup_location}</span>
                  <div style="font-size: 0.75rem; color: var(--text-muted); margin-top: 2px;">Ready at: ${new Date(donation.pickup_time).toLocaleString()}</div>
                </div>
              </div>
              <div style="display: flex; gap: 0.5rem; align-items: flex-start; border-top: 1px dashed var(--border-subtle); padding-top: 0.5rem;">
                <span style="font-size: 1rem;">🏢</span>
                <div>
                  <strong style="color: var(--text-primary);">Delivery Destination:</strong>
                  <span style="color: var(--text-secondary); margin-left: 0.25rem;">${task ? task.delivery_location : (donation.ngo_organization || 'NGO Distribution Hub')}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Volunteer Courier Status Card -->
          <div style="background: var(--bg-card); border: 1px solid ${task && task.volunteer_name ? 'var(--primary-glow)' : 'var(--border-subtle)'}; border-radius: var(--radius-md); padding: 0.9rem 1.1rem; margin-bottom: 1.25rem;">
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem;">
              <div>
                <div style="font-size: 0.75rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.05em;">Volunteer Courier Dispatch</div>
                <div style="margin-top: 0.35rem; font-size: 0.9rem;">
                  ${task && task.volunteer_name ? `
                    <span style="color: var(--primary); font-weight: 700;">🚴 ${task.volunteer_name}</span>
                    <span style="color: var(--text-muted); margin-left: 0.5rem;">• Phone: ${task.volunteer_phone || 'Confidential'}</span>
                  ` : `
                    <span style="color: var(--accent-amber); font-weight: 600;">⏳ Route Posted to Volunteer Network</span>
                    <div style="font-size: 0.78rem; color: var(--text-muted); margin-top: 2px;">Nearby couriers can view and accept this delivery from their task list.</div>
                  `}
                </div>
              </div>
              <div>
                <span class="badge badge-${task && task.task_status === 'Completed' ? 'completed' : (task && (task.task_status === 'Collected' || task.task_status === 'Assigned') ? 'in_progress' : 'accepted')}">
                  ${task ? task.task_status : 'Available'}
                </span>
              </div>
            </div>
          </div>

          <!-- Timeline Stepper -->
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
            <h3 style="font-size: 0.95rem; font-weight: 700; color: var(--text-primary); margin: 0;">Donation Journey & Milestones</h3>
            <span style="font-size: 0.75rem; color: var(--text-muted);">Real-Time Updates Active</span>
          </div>

          <div class="timeline-stepper" style="margin: 0.5rem 0 1.25rem 0;">
            ${timeline.map((step, idx) => `
              <div class="timeline-step ${step.status}">
                <div class="timeline-dot">
                  ${step.status === 'completed' ? '✓' : (step.status === 'in_progress' ? '●' : idx + 1)}
                </div>
                <div class="timeline-content">
                  <div class="timeline-header">
                    <span class="timeline-title">${step.title}</span>
                    <span class="timeline-time">${step.timestamp ? new Date(step.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : (step.status === 'in_progress' ? 'In Progress' : 'Pending')}</span>
                  </div>
                  <div class="timeline-desc">${step.description}</div>
                </div>
              </div>
            `).join('')}
          </div>

          ${donation.feedbacks?.length ? `
            <div style="border-top: 1px solid var(--border-subtle); padding-top: 1rem; margin-top: 1rem;">
              <h3 style="font-size: 0.95rem; font-weight: 700; margin-bottom: 0.75rem;">Feedback from Participants</h3>
              ${donation.feedbacks.map(item => `
                <div style="padding: 0.75rem; margin-bottom: 0.5rem; background: var(--bg-card); border-radius: var(--radius-md);">
                  <div style="display: flex; justify-content: space-between; gap: 0.75rem;">
                    <strong>${item.user_name} · ${item.rating}/5</strong>
                    <span style="color: var(--text-muted); font-size: 0.75rem;">${new Date(item.created_at).toLocaleString()}</span>
                  </div>
                  <div style="color: var(--text-secondary); margin-top: 0.3rem;">${item.comment}</div>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <div class="modal-footer" style="display: flex; justify-content: space-between; align-items: center;">
          <button class="btn btn-secondary btn-sm" onclick="App.openTrackingModal(${donationId})">
            <span>🔄</span> Refresh Status
          </button>
          <div style="display: flex; gap: 0.5rem;">
            ${isCompleted ? `
              <button class="btn btn-primary btn-sm" onclick="App.openFeedbackModal(${donation.id})">⭐ Leave Rating</button>
            ` : ''}
            <button class="btn btn-secondary" onclick="App.closeModal()">Close</button>
          </div>
        </div>
      `;
    } catch (err) {
      content.innerHTML = `
        <div style="padding: 2rem; text-align: center;">
          <div style="font-size: 2rem; margin-bottom: 0.5rem;">⚠️</div>
          <p style="color: var(--accent-rose); font-weight: 600;">Error loading tracking details: ${err.message}</p>
          <button class="btn btn-secondary btn-sm" style="margin-top: 1rem;" onclick="App.closeModal()">Close</button>
        </div>
      `;
    }
  },

  async openDonationDetailsModal(donationId) {
    const modal = document.getElementById('genericModal');
    const content = document.getElementById('modalContent');
    if (!modal || !content) return;

    modal.classList.add('active');
    content.innerHTML = `<div style="text-align: center; padding: 2rem;">Loading details...</div>`;

    try {
      const res = await API.getDonationById(donationId);
      const d = res.donation;

      content.innerHTML = `
        <div class="modal-header">
          <div>
            <span class="item-code">${d.donation_code}</span>
            <h2 class="modal-title">${d.food_type}</h2>
          </div>
          <button class="btn btn-secondary btn-sm" onclick="App.closeModal()">✕</button>
        </div>

        <div class="modal-body">
          <div class="item-details-list" style="font-size: 0.95rem;">
            <div class="detail-row">
              <span class="detail-icon">⚖️</span>
              <span><strong>Quantity:</strong> ${d.quantity} ${d.unit}</span>
            </div>
            <div class="detail-row">
              <span class="detail-icon">🏢</span>
              <span><strong>Donor Organization:</strong> ${d.donor_organization || d.donor_name}</span>
            </div>
            <div class="detail-row">
              <span class="detail-icon">📍</span>
              <span><strong>Pickup Location:</strong> ${d.pickup_location}</span>
            </div>
            <div class="detail-row">
              <span class="detail-icon">⏰</span>
              <span><strong>Ready at:</strong> ${new Date(d.pickup_time).toLocaleString()}</span>
            </div>
            <div class="detail-row">
              <span class="detail-icon">⏳</span>
              <span><strong>Best before:</strong> ${new Date(d.expiry_time).toLocaleString()}</span>
            </div>
            ${d.special_notes ? `
              <div style="margin-top: 0.75rem; padding: 0.75rem; background: var(--bg-card); border-radius: var(--radius-md);">
                <strong>Special Notes:</strong> ${d.special_notes}
              </div>
            ` : ''}
          </div>
        </div>

        <div class="modal-footer">
          <button class="btn btn-secondary" onclick="App.closeModal()">Close</button>
          ${this.currentRole === 'ngo' && d.status === 'Available' ? `
            <button class="btn btn-primary" onclick="App.closeModal(); App.handleAcceptDonation(${d.id})">
              <span>🤝</span> Accept Donation
            </button>
          ` : ''}
        </div>
      `;
    } catch (err) {
      content.innerHTML = `<div style="padding: 2rem; color: var(--accent-rose);">Error: ${err.message}</div>`;
    }
  },

  // Feedback modal.
  openFeedbackModal(donationId) {
    const modal = document.getElementById('genericModal');
    const content = document.getElementById('modalContent');
    if (!modal || !content) return;

    this.selectedRating = 5;
    modal.classList.add('active');

    content.innerHTML = `
      <div class="modal-header">
        <div>
          <h2 class="modal-title">Submit Donation Feedback</h2>
          <span style="font-size: 0.8rem; color: var(--text-muted);">Rate your coordination experience for this completed activity</span>
        </div>
        <button class="btn btn-secondary btn-sm" onclick="App.closeModal()">✕</button>
      </div>

      <div class="modal-body">
        <form id="feedbackForm" onsubmit="App.handleSubmitFeedback(event, ${donationId})">
          <div style="text-align: center; margin-bottom: 1.25rem;">
            <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Your Rating</label>
            <div class="star-rating-container" style="justify-content: center;">
              <button type="button" class="star-btn active" data-star="1" onclick="App.setStarRating(1)">★</button>
              <button type="button" class="star-btn active" data-star="2" onclick="App.setStarRating(2)">★</button>
              <button type="button" class="star-btn active" data-star="3" onclick="App.setStarRating(3)">★</button>
              <button type="button" class="star-btn active" data-star="4" onclick="App.setStarRating(4)">★</button>
              <button type="button" class="star-btn active" data-star="5" onclick="App.setStarRating(5)">★</button>
            </div>
            <span id="starRatingLabel" style="font-size: 0.85rem; font-weight: 600; color: #fbbf24;">5 Stars — Excellent Coordination</span>
          </div>

          <div style="margin-bottom: 1.25rem;">
            <label class="filter-label" style="display: block; margin-bottom: 0.5rem;">Written Review Comment <span style="color: var(--accent-rose);">*</span></label>
            <textarea id="feedbackCommentInput" class="form-control" rows="4" placeholder="Share your experience (food packaging, pickup timeliness, communication)..." required></textarea>
          </div>

          <div id="feedbackValidationMsg" style="display: none; margin-bottom: 1rem; color: var(--accent-rose); font-size: 0.85rem;"></div>

          <div class="modal-footer" style="padding: 0; margin-top: 1rem; border: none;">
            <button type="button" class="btn btn-secondary" onclick="App.closeModal()">Cancel</button>
            <button type="submit" id="submitFeedbackBtn" class="btn btn-primary">
              <span>⭐</span> Submit Feedback
            </button>
          </div>
        </form>
      </div>
    `;
  },

  setStarRating(num) {
    this.selectedRating = num;
    const labels = {
      1: '1 Star — Poor Experience',
      2: '2 Stars — Needs Improvement',
      3: '3 Stars — Average / Satisfactory',
      4: '4 Stars — Very Good Coordination',
      5: '5 Stars — Excellent Experience'
    };
    document.getElementById('starRatingLabel').innerText = labels[num] || `${num} Stars`;

    document.querySelectorAll('.star-btn').forEach(btn => {
      const star = Number(btn.getAttribute('data-star'));
      if (star <= num) btn.classList.add('active');
      else btn.classList.remove('active');
    });
  },

  async handleSubmitFeedback(e, donationId) {
    e.preventDefault();
    const btn = document.getElementById('submitFeedbackBtn');
    const comment = document.getElementById('feedbackCommentInput').value.trim();
    const msg = document.getElementById('feedbackValidationMsg');

    if (!comment) {
      msg.style.display = 'block';
      msg.innerText = 'Written comment is required.';
      return;
    }

    btn.disabled = true;
    btn.innerHTML = 'Submitting...';

    try {
      const res = await API.submitFeedback(donationId, this.selectedRating, comment);
      this.showToast(res.message, 'success');
      this.closeModal();
      this.loadActiveView();
    } catch (err) {
      msg.style.display = 'block';
      msg.innerText = err.message;
      btn.disabled = false;
      btn.innerHTML = '<span>⭐</span> Submit Feedback';
    }
  },

  closeModal() {
    this.activeTrackingDonationId = null;
    const modal = document.getElementById('genericModal');
    if (modal) modal.classList.remove('active');
  },

  // ----------------------------------------------------
  // Real-time notifications drawer and toasts.
  // ----------------------------------------------------

  async fetchNotifications(showDrawerToast = false) {
    if (!this.currentUser) return;
    try {
      const res = await API.getNotifications();
      this.notifications = res.notifications || [];
      this.unreadCount = res.unread_count || 0;
      this.updateNotifBadge();
      this.renderNotifDrawerList();
    } catch (_) {}
  },

  updateNotifBadge() {
    const badge = document.getElementById('notifBadge');
    if (!badge) return;
    if (this.unreadCount > 0) {
      badge.style.display = 'inline-block';
      badge.innerText = this.unreadCount > 99 ? '99+' : this.unreadCount;
    } else {
      badge.style.display = 'none';
    }
  },

  toggleNotifDrawer(forceState) {
    const drawer = document.getElementById('notifDrawer');
    if (!drawer) return;
    if (forceState !== undefined) {
      if (forceState) drawer.classList.add('open');
      else drawer.classList.remove('open');
    } else {
      drawer.classList.toggle('open');
    }
  },

  renderNotifDrawerList() {
    const list = document.getElementById('notifDrawerList');
    if (!list) return;

    if (this.notifications.length === 0) {
      list.innerHTML = `
        <div class="empty-state" style="padding: 2rem 1rem;">
          <div class="empty-icon">🔔</div>
          <p style="color: var(--text-muted); font-size: 0.85rem;">No notifications yet.</p>
        </div>
      `;
      return;
    }

    list.innerHTML = this.notifications.map(n => `
      <div class="notif-item ${n.is_read ? '' : 'unread'}" onclick="App.handleNotifClick(${n.id}, ${n.donation_id})">
        <div class="notif-item-title">${n.title}</div>
        <div class="notif-item-msg">${n.message}</div>
        <div class="notif-item-time">${new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • ${new Date(n.created_at).toLocaleDateString()}</div>
      </div>
    `).join('');
  },

  async handleNotifClick(notifId, donationId) {
    try {
      await API.markNotificationRead(notifId);
      this.fetchNotifications();
      if (donationId) {
        this.openTrackingModal(donationId);
      }
    } catch (_) {}
  },

  async markAllNotificationsRead() {
    try {
      await API.markAllNotificationsRead();
      this.fetchNotifications();
      this.showToast('All notifications marked as read', 'info');
    } catch (_) {}
  },

  onNewNotification(notif) {
    this.unreadCount++;
    this.notifications.unshift(notif);
    this.updateNotifBadge();
    this.renderNotifDrawerList();
    this.showToast(`🔔 ${notif.title}: ${notif.message}`, 'info');
  },

  onDataChanged(event) {
    if (['available-donations', 'recommendations', 'available-tasks', 'dashboard', 'accepted-donations', 'my-donations', 'my-tasks'].includes(this.activeTab)) {
      this.loadActiveView();
    }
    if (this.activeTrackingDonationId) {
      this.openTrackingModal(this.activeTrackingDonationId, true);
    }
  },

  showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type === 'error' ? 'toast-error' : ''}`;
    toast.innerHTML = `
      <div style="font-size: 1.1rem;">${type === 'error' ? '⚠️' : (type === 'success' ? '✅' : '⚡')}</div>
      <div style="font-size: 0.85rem; color: var(--text-primary); line-height: 1.4;">${message}</div>
    `;

    container.appendChild(toast);
    setTimeout(() => {
      toast.style.transition = 'opacity 0.4s';
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 400);
    }, 4500);
  }
};

window.App = App;
document.addEventListener('DOMContentLoaded', () => App.init());
