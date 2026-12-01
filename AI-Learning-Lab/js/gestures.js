(() => {
    "use strict";

    // ==========================================
    // SMART LEARNING LAB - HAND GESTURE RECOGNITION
    // ==========================================

    const $ = id => document.getElementById(id);

    const video = $("camera-video");
    const overlay = $("overlay-canvas");
    const button = $("toggle-hands");
    const stage = $("main-video-slot");

    if (!video || !overlay || !button || !stage) {
        console.error("Gesture app: Required HTML elements are missing.");
        return;
    }

    let hands = null;
    let running = false;
    let busy = false;
    let raf = null;
    let lastGesture = "";

    const CONNECTIONS = [
        [0, 1], [1, 2], [2, 3], [3, 4],
        [0, 5], [5, 6], [6, 7], [7, 8],
        [5, 9], [9, 10], [10, 11], [11, 12],
        [9, 13], [13, 14], [14, 15], [15, 16],
        [13, 17], [17, 18], [18, 19], [19, 20],
        [0, 17]
    ];

    const FINGER_TIPS = [8, 12, 16, 20];
    const FINGER_PIPS = [6, 10, 14, 18];
    const FINGER_MCPS = [5, 9, 13, 17];

    // ==========================================
    // UI HELPERS
    // ==========================================

    function setText(id, value) {
        const element = $(id);
        if (element) element.textContent = value;
    }

    function clearOverlay() {
        const ctx = overlay.getContext("2d");
        ctx.clearRect(0, 0, overlay.width, overlay.height);
    }

    function showNoHand() {
        setText("gesture-emoji", "✋");
        setText("gesture-name", "No hand detected");
        setText(
            "gesture-detail",
            "Hold one hand clearly inside the camera view."
        );
        setText("hands-status", "Waiting for a hand...");

        lastGesture = "";
    }

    // ==========================================
    // CANVAS SIZE AND VIDEO ALIGNMENT
    // ==========================================

    function prepareCanvas() {
        const rect = stage.getBoundingClientRect();

        if (!rect.width || !rect.height) return null;

        const dpr = Math.max(1, window.devicePixelRatio || 1);
        const width = Math.round(rect.width * dpr);
        const height = Math.round(rect.height * dpr);

        if (overlay.width !== width || overlay.height !== height) {
            overlay.width = width;
            overlay.height = height;
        }

        const ctx = overlay.getContext("2d");

        // Draw using CSS pixel coordinates.
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        return {
            ctx,
            width: rect.width,
            height: rect.height
        };
    }

    function mapLandmark(point, canvasWidth, canvasHeight) {
        const videoWidth = video.videoWidth || 640;
        const videoHeight = video.videoHeight || 480;

        // Match the video's CSS object-fit: cover behaviour.
        const scale = Math.max(
            canvasWidth / videoWidth,
            canvasHeight / videoHeight
        );

        const renderedWidth = videoWidth * scale;
        const renderedHeight = videoHeight * scale;

        const cropX = (renderedWidth - canvasWidth) / 2;
        const cropY = (renderedHeight - canvasHeight) / 2;

        const normalizedX = window.AILab?.mirrored ? (1 - point.x) : point.x;

        return {
            x: normalizedX * renderedWidth - cropX,
            y: point.y * renderedHeight - cropY
        };
    }

    // ==========================================
    // DRAW HAND LANDMARKS
    // ==========================================

    function drawHand(landmarks) {
        const canvas = prepareCanvas();

        if (!canvas) return;

        const { ctx, width, height } = canvas;

        ctx.clearRect(0, 0, width, height);

        if (!landmarks) return;

        const points = landmarks.map(point =>
            mapLandmark(point, width, height)
        );

        // Draw hand connections.
        ctx.strokeStyle = "#a8f0d9";
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";

        CONNECTIONS.forEach(([a, b]) => {
            const p1 = points[a];
            const p2 = points[b];

            ctx.beginPath();
            ctx.moveTo(p1.x, p1.y);
            ctx.lineTo(p2.x, p2.y);
            ctx.stroke();
        });

        // Draw landmark points.
        landmarks.forEach((point, index) => {
            const p = points[index];

            ctx.beginPath();
            ctx.arc(
                p.x,
                p.y,
                index % 4 === 0 && index > 0 ? 5 : 3,
                0,
                Math.PI * 2
            );

            ctx.fillStyle =
                index % 4 === 0 && index > 0
                    ? "#ffb86c"
                    : "#8e80f2";

            ctx.fill();
        });
    }

    // ==========================================
    // GEOMETRY HELPERS
    // ==========================================

    function distance(a, b) {
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        const dz = (a.z || 0) - (b.z || 0);

        return Math.sqrt(dx * dx + dy * dy + dz * dz);
    }

    function isFingerExtended(landmarks, tip, pip, mcp) {
        const wrist = landmarks[0];
        const fingertip = landmarks[tip];
        const middleJoint = landmarks[pip];
        const baseJoint = landmarks[mcp];

        const tipDistance = distance(fingertip, baseJoint);
        const pipDistance = distance(middleJoint, baseJoint);

        const wristDistance = distance(fingertip, wrist);
        const wristMiddleDistance = distance(middleJoint, wrist);

        return (
            tipDistance > pipDistance * 1.12 &&
            wristDistance > wristMiddleDistance * 1.08
        );
    }

    // ==========================================
    // FINGER DETECTION
    // ==========================================

    function fingersUp(landmarks) {
        const fingers = FINGER_TIPS.map((tip, index) => {
            return isFingerExtended(
                landmarks,
                tip,
                FINGER_PIPS[index],
                FINGER_MCPS[index]
            );
        });

        const thumbTip = landmarks[4];
        const thumbIP = landmarks[3];
        const indexBase = landmarks[5];
        const thumbBase = landmarks[2];

        const thumbOut =
            distance(thumbTip, indexBase) >
                distance(thumbIP, indexBase) * 1.12 &&
            distance(thumbTip, thumbBase) >
                distance(thumbIP, thumbBase) * 1.08;

        return { fingers, thumbOut };
    }

    // ==========================================
    // GESTURE CLASSIFICATION
    // ==========================================

    function describe(landmarks) {
        const { fingers, thumbOut } = fingersUp(landmarks);

        const fingerCount = fingers.filter(Boolean).length;

        if (fingerCount === 0) {
            return [
                "✊",
                "Fist (0)",
                "All four fingers are folded."
            ];
        }

        if (fingerCount === 4 && thumbOut) {
            return [
                "✋",
                "Open Palm (5)",
                "All five fingers are extended."
            ];
        }

        if (fingerCount === 4) {
            return [
                "🖐️",
                "Four Fingers (4)",
                "Four fingers extended, thumb tucked."
            ];
        }

        if (
            fingers[0] &&
            !fingers[1] &&
            !fingers[2] &&
            !fingers[3]
        ) {
            return [
                "☝️",
                "Pointing (1)",
                "Index finger extended."
            ];
        }

        if (
            fingers[0] &&
            fingers[1] &&
            !fingers[2] &&
            !fingers[3]
        ) {
            return [
                "✌️",
                "Two Fingers (2)",
                "Index and middle fingers extended."
            ];
        }

        if (
            fingers[0] &&
            fingers[1] &&
            fingers[2] &&
            !fingers[3]
        ) {
            return [
                "🤟",
                "Three Fingers (3)",
                "Index, middle and ring fingers extended."
            ];
        }

        const total = fingerCount + (thumbOut ? 1 : 0);

        return [
            "🤚",
            `${total} Fingers Extended`,
            "Hand detected. Try another gesture."
        ];
    }

    // ==========================================
    // MEDIAPIPE INITIALIZATION
    // ==========================================

    async function init() {
        if (hands) return;

        if (typeof Hands === "undefined") {
            throw new Error(
                "MediaPipe Hands failed to load. Check your internet connection."
            );
        }

        hands = new Hands({
            locateFile: file =>
                `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`
        });

        hands.setOptions({
            maxNumHands: 1,
            modelComplexity: 1,
            minDetectionConfidence: 0.65,
            minTrackingConfidence: 0.6
        });

        hands.onResults(results => {
            if (!running) return;

            const landmarks = results.multiHandLandmarks?.[0];

            drawHand(landmarks);

            if (!landmarks) {
                showNoHand();
                return;
            }

            const [emoji, name, detail] = describe(landmarks);

            setText("gesture-emoji", emoji);
            setText("gesture-name", name);
            setText("gesture-detail", detail);

            if (lastGesture !== name) {
                lastGesture = name;
                setText("hands-status", `Recognized: ${name}`);
            }
        });
    }

    // ==========================================
    // CAMERA PROCESSING LOOP
    // ==========================================

    async function loop() {
        if (!running) return;

        if (!window.AILab || !AILab.cameraOn) {
            stopTracking("Camera stopped. Tracking paused.");
            return;
        }

        if (!busy && video.readyState >= 2) {
            busy = true;

            try {
                await hands.send({ image: video });
            } catch (error) {
                setText(
                    "hands-status",
                    `Tracking error: ${error.message}`
                );
            } finally {
                busy = false;
            }
        }

        if (running) {
            raf = requestAnimationFrame(loop);
        }
    }

    // ==========================================
    // START / STOP TRACKING
    // ==========================================

    function stopTracking(message = "Hand tracking paused.") {
        running = false;

        if (raf !== null) {
            cancelAnimationFrame(raf);
            raf = null;
        }

        clearOverlay();

        button.textContent = "▶ Start Hand Tracking";

        setText("hands-status", message);
        setText("gesture-emoji", "✋");
        setText("gesture-name", "Tracking paused");
        setText(
            "gesture-detail",
            "Start tracking to detect hand gestures."
        );

        lastGesture = "";
    }

    button.addEventListener("click", async () => {
        if (running) {
            stopTracking();
            return;
        }

        if (!window.AILab || !AILab.cameraOn) {
            setText("hands-status", "Start the camera first.");
            return;
        }

        button.disabled = true;

        try {
            setText("hands-status", "Loading hand tracking model...");

            await init();

            if (!window.AILab || !AILab.cameraOn) {
                throw new Error("Camera stopped before tracking could start.");
            }

            running = true;

            button.textContent = "⏸ Pause Hand Tracking";

            setText(
                "hands-status",
                "Show one hand clearly inside the camera view."
            );

            loop();

        } catch (error) {
            running = false;

            clearOverlay();

            setText(
                "hands-status",
                `Unable to start tracking: ${error.message}`
            );

            button.textContent = "▶ Start Hand Tracking";

        } finally {
            button.disabled = false;
        }
    });

    // ==========================================
    // CAMERA EVENTS
    // ==========================================

    document.addEventListener("camera-stopping", () => {
        stopTracking("Camera stopped. Tracking paused.");
    });

    window.addEventListener("resize", () => {
        if (running) {
            clearOverlay();
        }
    });

    // ==========================================
    // INITIAL STATE
    // ==========================================

    showNoHand();
    clearOverlay();

})();
