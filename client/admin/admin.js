document.addEventListener('DOMContentLoaded', () => {
    const path = window.location.pathname;

    if (path.includes('index.html') || path.endsWith('/admin/')) {
        // --- ADMIN LOGIN PAGE LOGIC ---
        const loginButton = document.getElementById('admin-login-btn');
        loginButton.addEventListener('click', async () => {
            const username = document.getElementById('username').value;
            const password = document.getElementById('password').value;
            const errorMessage = document.getElementById('error-message');
            
            try {
                // FIX: Added the full backend URL to the fetch request
                const response = await fetch('http://localhost:3001/login/password', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ username, password })
                });
                const result = await response.json();
                if (result.status === 'success') {
                    localStorage.setItem('admin_token', result.token);
                    window.location.href = '/admin/dashboard.html';
                } else {
                    errorMessage.textContent = result.message;
                }
            } catch (error) {
                errorMessage.textContent = 'Login failed. Please try again.';
            }
        });

    } else if (path.includes('dashboard.html')) {
        // --- ADMIN DASHBOARD PAGE LOGIC ---
        const token = localStorage.getItem('admin_token');
        if (!token) {
            window.location.href = '/admin/index.html';
            return;
        }

        const logoutButton = document.getElementById('logout-button');
        logoutButton.addEventListener('click', () => {
            localStorage.removeItem('admin_token');
            window.location.href = '/admin/index.html';
        });

        async function fetchUsers() {
            try {
                const response = await fetch('http://localhost:3001/api/admin/users', {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (response.status === 403 || response.status === 401) {
                    localStorage.removeItem('admin_token');
                    window.location.href = '/admin/index.html';
                    return;
                }
                const users = await response.json();
                const tableBody = document.querySelector('#users-table tbody');
                tableBody.innerHTML = ''; // Clear existing rows
                users.forEach(user => {
                    const row = document.createElement('tr');
                    row.innerHTML = `
                        <td>${user.username}</td>
                        <td>${user.role}</td>
                        <td><button class="btn-logout" data-id="${user._id}">Delete</button></td>
                    `;
                    tableBody.appendChild(row);
                });
            } catch (error) {
                console.error("Failed to fetch users:", error);
            }
        }
        
        document.querySelector('#users-table').addEventListener('click', async (e) => {
            if (e.target.tagName === 'BUTTON' && e.target.dataset.id) {
                const userId = e.target.dataset.id;
                if (confirm('Are you sure you want to delete this user?')) {
                    // FIX: Added the full backend URL to the fetch request
                    await fetch(`http://localhost:3001/api/admin/users/${userId}`, {
                        method: 'DELETE',
                        headers: { 'Authorization': `Bearer ${token}` }
                    });
                    fetchUsers(); // Refresh the list
                }
            }
        });

        fetchUsers();
    }
});