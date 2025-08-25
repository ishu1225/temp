document.addEventListener('DOMContentLoaded', () => {
    // --- DOM Elements ---
    const token = localStorage.getItem('token');
    const logoutButton = document.getElementById('logout-button');
    const fileGrid = document.getElementById('file-grid');
    const contextMenu = document.getElementById('context-menu');
    const contextDelete = document.getElementById('context-delete');
    const contextDownload = document.getElementById('context-download');
    const fabMainBtn = document.getElementById('fab-main-btn');
    const fabOptions = document.getElementById('fab-options');
    const uploadFileBtn = document.getElementById('upload-file-btn');
    const fileInput = document.getElementById('file-upload-input');
    const keyModal = document.getElementById('key-modal');
    const modalTitle = document.getElementById('modal-title');
    const modalFilename = document.getElementById('modal-filename');
    const modalKeyInput = document.getElementById('modal-key-input');
    const modalGenerateBtn = document.getElementById('modal-generate-btn');
    const modalConfirmBtn = document.getElementById('modal-confirm-btn');
    const modalCancelBtn = document.getElementById('modal-cancel-btn');
    const searchBar = document.getElementById('search-bar');

    let currentFiles = [];
    let actionContext = {};
    let debounceTimer;

    // --- Toastify Helper ---
    function showToast(message, isError = false) {
        Toastify({
            text: message,
            duration: 3000,
            close: true,
            gravity: "top",
            position: "right",
            style: {
                background: isError ? "linear-gradient(to right, #ff5f6d, #ffc371)" : "linear-gradient(to right, #00b09b, #96c93d)",
            }
        }).showToast();
    }
    
    // --- Authentication & Initial Setup ---
    if (!token) {
        window.location.href = '/index.html';
        return;
    }

    // --- Modal Logic ---
    function openKeyModal(title, filename, callback) {
        modalTitle.textContent = title;
        modalFilename.textContent = filename ? `File: ${filename}` : '';
        modalKeyInput.value = '';
        keyModal.classList.remove('hidden');
        document.body.classList.add('modal-open');
        actionContext = { callback };
        setTimeout(() => modalKeyInput.focus(), 0);
    }

    modalGenerateBtn.addEventListener('click', () => {
        const randomKey = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
        modalKeyInput.value = randomKey;
    });

    modalCancelBtn.addEventListener('click', () => {
        keyModal.classList.add('hidden');
        document.body.classList.remove('modal-open');
    });

    modalConfirmBtn.addEventListener('click', () => {
        const key = modalKeyInput.value;
        if (!key) {
            showToast('Key cannot be empty.', true);
            return;
        }
        if (actionContext.callback) {
            actionContext.callback(key);
        }
        keyModal.classList.add('hidden');
        document.body.classList.remove('modal-open');
    });

    // Close when clicking outside modal content
    keyModal.addEventListener('click', (e) => {
        if (e.target === keyModal) {
            keyModal.classList.add('hidden');
            document.body.classList.remove('modal-open');
        }
    });

    // Trap focus inside modal and close on Escape
    keyModal.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            keyModal.classList.add('hidden');
            document.body.classList.remove('modal-open');
            return;
        }
        if (e.key === 'Tab') {
            const focusables = keyModal.querySelectorAll('button, [href], input, [tabindex]:not([tabindex="-1"])');
            if (focusables.length === 0) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    });

    // Remove list view; always grid
    fileGrid.classList.remove('list-view');

    // --- File Rendering Logic ---
    const renderFiles = (files) => {
        const isListView = fileGrid.classList.contains('list-view');
        fileGrid.innerHTML = '';
        if (files.length === 0) {
            fileGrid.innerHTML = '<div class="empty-state">No files yet. Click the + to upload.</div>';
            return;
        }
        files.forEach(file => {
            const fileItem = document.createElement('div');
            fileItem.className = 'file-item';
            fileItem.dataset.id = file._id;
            
            const formattedDate = new Date(file.createdAt).toLocaleDateString();
            const formattedSize = file.keyHash ? (file.size / 1024).toFixed(2) + ' KB' : 'Unknown Size';

            // Action buttons removed; operations are via context menu in grid view only
            const actionButtonsHTML = '';

            if (isListView) {
                fileItem.innerHTML = `
                    <div class="icon">${getFileIcon(file.mimetype, file.keyHash)}</div>
                    <div class="filename">${file.filename}</div>
                    <div class="file-details">${formattedDate}</div>
                    <div class="file-details">${formattedSize}</div>
                `;
            } else {
                fileItem.innerHTML = `
                    <div class="icon">${getFileIcon(file.mimetype, file.keyHash)}</div>
                    <div class="filename">${file.filename}</div>
                `;
            }
            fileGrid.appendChild(fileItem);
        });
    };
    
    const getFileIcon = (mimetype, keyHash) => {
        const lockIcon = keyHash ? '<i class="fa-solid fa-lock file-lock-icon"></i>' : '';
        let fileIcon = '<i class="fa-solid fa-file"></i>';
        if (mimetype.startsWith('image/')) fileIcon = '<i class="fa-solid fa-file-image"></i>';
        if (mimetype === 'application/pdf') fileIcon = '<i class="fa-solid fa-file-pdf"></i>';
        if (mimetype.startsWith('video/')) fileIcon = '<i class="fa-solid fa-file-video"></i>';
        if (mimetype.startsWith('audio/')) fileIcon = '<i class="fa-solid fa-file-audio"></i>';
        if (mimetype.startsWith('text/')) fileIcon = '<i class="fa-solid fa-file-alt"></i>';
        
        return `<span class="fa-stack fa-2x">${fileIcon.replace('fa-solid', 'fa-solid fa-stack-2x')}${lockIcon.replace('fa-solid', 'fa-solid fa-stack-1x')}</span>`;
    };

    const fetchFiles = async (searchTerm = '') => {
        try {
            let url = '/api/files';
            if (searchTerm) {
                url += `?search=${encodeURIComponent(searchTerm)}`;
            }
            const response = await fetch(url, { 
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (!response.ok) throw new Error('Failed to fetch files');
            const data = await response.json();
            currentFiles = data.files;
            renderFiles(currentFiles);
        } catch (error) { 
            console.error(error);
            showToast(error.message, true); 
        }
    };
    
    // --- Event Listeners ---
    logoutButton.addEventListener('click', () => {
        localStorage.removeItem('token');
        window.location.href = '/index.html';
    });

    searchBar.addEventListener('input', (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            fetchFiles(e.target.value.trim());
        }, 300);
    });
    
    fabMainBtn.addEventListener('click', () => {
        fabOptions.classList.toggle('hidden');
        fabMainBtn.classList.toggle('active');
    });
    
    uploadFileBtn.addEventListener('click', () => {
        fileInput.click();
        fabOptions.classList.add('hidden');
        fabMainBtn.classList.remove('active');
    });
    
    fileInput.addEventListener('change', (event) => {
        const file = event.target.files[0];
        if (!file) return;
        openKeyModal('Encrypt & Upload File', file.name, (fileKey) => {
            const formData = new FormData();
            formData.append('files', file);
            formData.append('fileKey', fileKey);
            showToast('Encrypting and uploading...');
            fetch('/api/files/upload', {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}` },
                body: formData
            })
            .then(res => res.json().then(data => ({ ok: res.ok, data })))
            .then(({ ok, data }) => {
                if (!ok) throw new Error(data.message);
                showToast(data.message);
                fetchFiles();
            })
            .catch(err => showToast(err.message, true))
            .finally(() => fileInput.value = '');
        });
    });

    // --- Context Menu & Action Logic ---
    fileGrid.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        const targetFile = e.target.closest('.file-item');
        if (!targetFile || !contextMenu) return;
        // Only allow context menu in grid view
        if (fileGrid.classList.contains('list-view')) return;
        const fileId = targetFile.dataset.id;
        contextMenu.dataset.id = fileId;
        contextMenu.classList.remove('hidden');
        requestAnimationFrame(() => {
            const pad = 8;
            const maxX = window.innerWidth - contextMenu.offsetWidth - pad;
            const maxY = window.innerHeight - contextMenu.offsetHeight - pad;
            contextMenu.style.left = `${Math.min(e.clientX, maxX)}px`;
            contextMenu.style.top = `${Math.min(e.clientY, maxY)}px`;
        });
    });

    window.addEventListener('click', (e) => {
        if (!e.target.closest('.context-menu')) if(contextMenu) contextMenu.classList.add('hidden');
        if (!e.target.closest('.fab-container')) {
            if(fabOptions) fabOptions.classList.add('hidden');
            if(fabMainBtn) fabMainBtn.classList.remove('active');
        }
    });

    if(contextDownload) contextDownload.addEventListener('click', () => handleDownload(contextMenu.dataset.id));
    if(contextDelete) contextDelete.addEventListener('click', () => handleDelete(contextMenu.dataset.id));

    fileGrid.addEventListener('click', (e) => {
        const downloadBtn = e.target.closest('.btn-download');
        const deleteBtn = e.target.closest('.btn-delete');
        // Only allow actions in grid view
        if (!fileGrid.classList.contains('list-view')) {
            if (downloadBtn) handleDownload(downloadBtn.closest('.file-item').dataset.id);
            if (deleteBtn) handleDelete(deleteBtn.closest('.file-item').dataset.id);
        }
    });

    // --- Action Handler Functions ---
    const handleDownload = (fileId) => {
        const file = currentFiles.find(f => f._id === fileId);
        openKeyModal('Decrypt & Download File', file.filename, (fileKey) => {
            showToast('Decrypting...');
            fetch(`/api/files/download/${fileId}`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ fileKey })
            })
            .then(res => {
                if (!res.ok) return res.json().then(err => { throw new Error(err.message) });
                return res.blob();
            })
            .then(blob => {
                const url = window.URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.style.display = 'none';
                a.href = url;
                a.download = file.filename;
                document.body.appendChild(a);
                a.click();
                window.URL.revokeObjectURL(url);
                a.remove();
            })
            .catch(err => showToast(err.message, true));
        });
    };

    const handleDelete = (fileId) => {
        const file = currentFiles.find(f => f._id === fileId);
        openKeyModal('Enter Key to Delete File', file.filename, (fileKey) => {
            fetch(`/api/files/delete/${fileId}`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ fileKey })
            })
            .then(res => res.json().then(data => ({ ok: res.ok, data })))
            .then(({ ok, data }) => {
                if (!ok) throw new Error(data.message);
                showToast(data.message);
                fetchFiles();
            })
            .catch(err => showToast(err.message, true));
        });
    };
    
    // --- Initial Call ---
    fetchFiles();
});