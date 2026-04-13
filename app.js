import { HandLandmarker, FilesetResolver } from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/vision_bundle.mjs";

const video = document.getElementById("webcam");
const canvasElement = document.getElementById("lighting-canvas");
const canvasCtx = canvasElement.getContext("2d");
const trackingCanvas = document.getElementById("tracking-overlay");
const trackingCtx = trackingCanvas.getContext("2d");

const pillarBar = document.getElementById("pillar-bar");
const wallMarker = document.getElementById("wall-marker");
const handStatus = document.getElementById("hand-status");
const recordBtn = document.getElementById("record-btn");
const exportStatus = document.getElementById("export-status");
const loadingOverlay = document.getElementById("loading-overlay");

let handLandmarker;
let runningMode = "VIDEO";
let lastVideoTime = -1;

// Lighting State (v2 Euphoria)
let intensity = 0.5; // Right Hand Height
let beamTilt = 0.5; // Left Hand Position
let shadowHue = 240; // Midnight Blue

// Assets
const backgroundImg = new Image();
backgroundImg.src = 'assets/background.png';

// GIF Recording State
let isRecording = false;
let recordedFrames = [];
const MAX_FRAMES = 60; // 3 seconds at 20fps

// Initialize MediaPipe
async function initMediaPipe() {
    try {
        const vision = await FilesetResolver.forVisionTasks(
            "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision/wasm"
        );
        handLandmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: {
                modelAssetPath: `https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`,
                delegate: "GPU"
            },
            runningMode: runningMode,
            numHands: 2
        });
        
        setupWebcam();
    } catch (error) {
        console.error("Failed to init MediaPipe:", error);
        loadingOverlay.innerHTML = `<p style="color:red; font-family: Outfit;">Error: ${error.message}<br>Make sure you are on a secure (HTTPS/localhost) connection.</p>`;
    }
}

async function setupWebcam() {
    const constraints = { video: { width: 1280, height: 720 } };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    video.srcObject = stream;
    video.addEventListener("loadeddata", () => {
        loadingOverlay.style.display = 'none';
        render();
    });
}

function processGestures(results) {
    if (results.landmarks.length > 0) {
        handStatus.querySelector('.indicator').className = 'indicator green';
        handStatus.querySelector('.label').innerText = `Euphoria Mode: ${results.landmarks.length} Hand(s)`;

        results.landmarks.forEach((landmark, index) => {
            const label = results.handedness[index][0].categoryName; 
            const wrist = landmark[0]; 

            if (label === 'Right') {
                // Intensity & Bloom (Y Axis)
                intensity = Math.max(0.1, 1.0 - wrist.y);
                pillarBar.style.width = `${intensity * 100}%`;
                pillarBar.style.backgroundColor = '#ffbf00'; // Amber
            } else if (label === 'Left') {
                // Beam Tilt (X Axis)
                beamTilt = wrist.x;
                wallMarker.style.left = `${beamTilt * 100}%`;
            }
        });
    } else {
        handStatus.querySelector('.indicator').className = 'indicator red';
        handStatus.querySelector('.label').innerText = 'Hands not detected';
    }
}

function drawVolumetricBeam(ctx, originX, originY, tilt, intensity, width, height) {
    const beamWidthTop = 40;
    const beamWidthBottom = 400 * intensity;
    const targetX = width * tilt;
    
    ctx.beginPath();
    ctx.moveTo(originX - beamWidthTop/2, originY);
    ctx.lineTo(originX + beamWidthTop/2, originY);
    ctx.lineTo(targetX + beamWidthBottom/2, height);
    ctx.lineTo(targetX - beamWidthBottom/2, height);
    ctx.closePath();

    const grad = ctx.createLinearGradient(originX, originY, targetX, height);
    grad.addColorStop(0, `rgba(255, 191, 0, ${intensity * 0.8})`);
    grad.addColorStop(0.4, `rgba(255, 191, 0, ${intensity * 0.3})`);
    grad.addColorStop(1, 'transparent');
    
    ctx.fillStyle = grad;
    ctx.fill();
}

function render() {
    const width = canvasElement.width = 1200;
    const height = canvasElement.height = 800;

    // 1. Detect Hands
    let startTimeMs = performance.now();
    if (lastVideoTime !== video.currentTime) {
        lastVideoTime = video.currentTime;
        const results = handLandmarker.detectForVideo(video, startTimeMs);
        processGestures(results);
    }

    // 2. Draw Base Background (Cinematic Grade)
    canvasCtx.globalCompositeOperation = 'source-over';
    if (backgroundImg.complete) {
        // Draw slightly darker background for higher contrast
        canvasCtx.globalAlpha = 1.0;
        canvasCtx.drawImage(backgroundImg, 0, 0, width, height);
    }

    // 3. Shadow Tint (Midnight Blue Overlay)
    canvasCtx.globalCompositeOperation = 'multiply';
    canvasCtx.fillStyle = `rgba(10, 14, 26, ${0.4 + (1 - intensity) * 0.4})`; // Darker when intensity is low
    canvasCtx.fillRect(0, 0, width, height);

    // 4. Volumetric God Rays (Hand Reactive)
    canvasCtx.globalCompositeOperation = 'screen';
    // Main rays from top windows
    drawVolumetricBeam(canvasCtx, width * 0.3, 0, beamTilt, intensity, width, height);
    drawVolumetricBeam(canvasCtx, width * 0.7, 0, beamTilt, intensity, width, height);

    // 5. Cinematic Bloom / Spill
    canvasCtx.globalCompositeOperation = 'screen';
    // Glow around light origin
    const bloomGrad = canvasCtx.createRadialGradient(width * beamTilt, height * 0.7, 0, width * beamTilt, height * 0.7, 300);
    bloomGrad.addColorStop(0, `rgba(255, 191, 0, ${intensity * 0.4})`);
    bloomGrad.addColorStop(1, 'transparent');
    canvasCtx.fillStyle = bloomGrad;
    canvasCtx.fillRect(0, 0, width, height);

    // 6. Atmospheric Particles (Dust Motes)
    for (let i = 0; i < 40; i++) {
        const x = (Math.random() * width);
        const y = (Math.random() * height);
        // Only show particles near beams
        const distToBeam = Math.abs(x - (width * beamTilt + (y/height) * (width * beamTilt - width * 0.5)));
        if (distToBeam < 200 * intensity) {
            const size = Math.random() * 2;
            canvasCtx.fillStyle = `rgba(255, 255, 255, ${Math.random() * intensity * 0.5})`;
            canvasCtx.beginPath();
            canvasCtx.arc(x, y, size, 0, Math.PI * 2);
            canvasCtx.fill();
        }
    }

    // Capture Frame if Recording
    if (isRecording && recordedFrames.length < MAX_FRAMES) {
        recordedFrames.push(canvasElement.toDataURL('image/png'));
        exportStatus.innerText = `Euphoria Captured: ${Math.round((recordedFrames.length / MAX_FRAMES) * 100)}%`;
        if (recordedFrames.length === MAX_FRAMES) {
            finishRecording();
        }
    }

    requestAnimationFrame(render);
}

function startRecording() {
    isRecording = true;
    recordedFrames = [];
    recordBtn.disabled = true;
    recordBtn.innerText = "Processing...";
    exportStatus.innerText = "Rolling film...";
}

function finishRecording() {
    isRecording = false;
    exportStatus.innerText = "Developing the look (GIF)...";
    
    gifshot.createGIF({
        images: recordedFrames,
        gifWidth: 640,
        gifHeight: 360,
        interval: 0.05,
        numWorkers: 2
    }, function(obj) {
        if (!obj.error) {
            const link = document.createElement('a');
            link.href = obj.image;
            link.download = `euphoria-mood-${Date.now()}.gif`;
            link.click();
            exportStatus.innerText = "Euphoria Exported!";
        }
        recordBtn.disabled = false;
        recordBtn.innerHTML = `<span class="btn-icon">⏺</span> Capture 3s Loop`;
    });
}

recordBtn.addEventListener('click', startRecording);
initMediaPipe();
