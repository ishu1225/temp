// --- DOM Elements ---
const video = document.getElementById('video');
const registerButton = document.getElementById('register-button');
const loginButton = document.getElementById('login-button');
const usernameInput = document.getElementById('username');
const loader = document.getElementById('loader');
const loaderText = document.getElementById('loader-text');
const statusText = document.getElementById('status-text');
const loginView = document.getElementById('login-view');
const registerView = document.getElementById('register-view');
const showRegisterLink = document.getElementById('show-register-link');
const showLoginLink = document.getElementById('show-login-link');

let blinkDetected = false;

// --- View Toggling Logic ---
showRegisterLink.addEventListener('click', (e) => {
    e.preventDefault();
    loginView.classList.add('hidden');
    registerView.classList.remove('hidden');
});

showLoginLink.addEventListener('click', (e) => {
    e.preventDefault();
    registerView.classList.add('hidden');
    loginView.classList.remove('hidden');
});

// --- Helper Functions ---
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

function showLoader(message) {
    loaderText.innerText = message;
    loader.classList.remove('hidden');
}

function hideLoader() {
    loader.classList.add('hidden');
}

function getEAR(eyeLandmarks) {
    const A = faceapi.euclideanDistance([eyeLandmarks[1].x, eyeLandmarks[1].y], [eyeLandmarks[5].x, eyeLandmarks[5].y]);
    const B = faceapi.euclideanDistance([eyeLandmarks[2].x, eyeLandmarks[2].y], [eyeLandmarks[4].x, eyeLandmarks[4].y]);
    const C = faceapi.euclideanDistance([eyeLandmarks[0].x, eyeLandmarks[0].y], [eyeLandmarks[3].x, eyeLandmarks[3].y]);
    return (A + B) / (2.0 * C);
}

// --- Main Application Logic ---
showLoader('Loading Models...');
loader.classList.remove('hidden');

Promise.all([
    faceapi.nets.ssdMobilenetv1.loadFromUri('/models'),
    faceapi.nets.faceLandmark68Net.loadFromUri('/models'),
    faceapi.nets.faceRecognitionNet.loadFromUri('/models')
]).then(startVideo);

function startVideo() {
    navigator.mediaDevices.getUserMedia({ video: {} })
        .then(stream => { 
            video.srcObject = stream; 
            hideLoader();
        })
        .catch(err => { 
            console.error('Error accessing webcam:', err);
            showLoader('Webcam access denied.');
        });
}

video.addEventListener('play', () => {
    const canvas = faceapi.createCanvasFromMedia(video);
    document.querySelector('.video-container').append(canvas);

    const updateCanvasSize = () => {
        const rect = video.getBoundingClientRect();
        canvas.width = rect.width;
        canvas.height = rect.height;
        faceapi.matchDimensions(canvas, { width: rect.width, height: rect.height });
    };

    updateCanvasSize();
    window.addEventListener('resize', updateCanvasSize);

    const EAR_THRESHOLD = 0.25;
    let consecutiveFrames = 0;

    setInterval(async () => {
        const rect = video.getBoundingClientRect();
        const displaySize = { width: rect.width, height: rect.height };
        const detections = await faceapi
            .detectAllFaces(video, new faceapi.SsdMobilenetv1Options())
            .withFaceLandmarks();
        const resizedDetections = faceapi.resizeResults(detections, displaySize);
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        faceapi.draw.drawDetections(canvas, resizedDetections);
        
        if (detections.length > 0 && !blinkDetected) {
            const landmarks = detections[0].landmarks;
            const leftEye = landmarks.getLeftEye();
            const rightEye = landmarks.getRightEye();
            const leftEAR = getEAR(leftEye);
            const rightEAR = getEAR(rightEye);
            const avgEAR = (leftEAR + rightEAR) / 2.0;
            
            if (avgEAR < EAR_THRESHOLD) {
                consecutiveFrames++;
            } else {
                if (consecutiveFrames > 1) {
                    blinkDetected = true;
                    statusText.innerText = 'Blink Detected! Ready.';
                    registerButton.disabled = false;
                    loginButton.disabled = false;
                }
                consecutiveFrames = 0;
            }
        }
    }, 100);
});

// --- API Call Event Listeners ---
registerButton.addEventListener('click', async () => {
    const username = usernameInput.value;
    if (!username) {
        showToast("Please enter a username.", true);
        return;
    }
    showLoader('Processing Registration...');
    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = video.width;
    captureCanvas.height = video.height;
    const context = captureCanvas.getContext('2d');
    context.drawImage(video, 0, 0, video.width, video.height);
    const imageData = captureCanvas.toDataURL('image/jpeg');
    try {
        const response = await fetch('/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: username, imageData: imageData })
        });
        const result = await response.json();
        if (!response.ok) {
            showToast(result.message, true);
        } else {
            showToast(result.message);
        }
    } catch (error) {
        console.error('Error during registration:', error);
        showToast('Registration failed. See console for details.', true);
    } finally {
        hideLoader();
    }
});

loginButton.addEventListener('click', async () => {
    showLoader('Processing Login...');
    const captureCanvas = document.createElement('canvas');
    captureCanvas.width = video.width;
    captureCanvas.height = video.height;
    const context = captureCanvas.getContext('2d');
    context.drawImage(video, 0, 0, video.width, video.height);
    const imageData = captureCanvas.toDataURL('image/jpeg');
    try {
        const response = await fetch('/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ imageData: imageData })
        });
        const result = await response.json();
        if (result.status === 'success') {
            showToast('Login successful! Redirecting...');
            localStorage.setItem('token', result.token);
            setTimeout(() => {
                window.location.href = '/dashboard.html';
            }, 1500);
        } else {
            showToast(result.message, true);
        }
    } catch (error) {
        console.error('Error during login:', error);
        showToast('Login failed. See console for details.', true);
    } finally {
        if (!localStorage.getItem('token')) {
            hideLoader();
        }
    }
});