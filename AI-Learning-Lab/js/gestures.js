
(() => {
  "use strict";

  // ==========================================
  // SMART LEARNING LAB - HAND GESTURE RECOGNITION
  // ==========================================

  const $ = id => document.getElementById(id);

  const video = $("camera-video");
  const overlay = $("overlay-canvas");
  const button = $("toggle-hands");

  if (!video || !overlay || !button) {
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
      "Hold one hand clearly inside the camera square."
    );
    setText("hands-status", "Waiting for a hand...");
    lastGesture = "";
  }

  // ==========================================
  // DRAW HAND LANDMARKS
  // ==========================================

  function drawHand(landmarks) {
    const ctx = overlay.getContext("2d");

    const width = 220;
    const height = 220;

    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width;
      overlay.height = height;
    }

    ctx.clearRect(0, 0, width, height);

    if (!landmarks) return;

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;

    const side = Math.min(vw, vh);
    const offsetX = (vw - side) / 2;
    const offsetY = (vh - side) / 2;

    const mapPt = pt => ({
      x: ((pt.x * vw - offsetX) / side) * width,
      y: ((pt.y * vh - offsetY) / side) * height
    });

    // Draw connections.
    ctx.strokeStyle = "#a8f0d9";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";

    CONNECTIONS.forEach(([a, b]) => {
      const p1 = mapPt(landmarks[a]);
      const p2 = mapPt(landmarks[b]);

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    });

    // Draw landmarks.
    landmarks.forEach((pt, idx) => {
      const p = mapPt(pt);

      ctx.beginPath();
      ctx.arc(
        p.x,
        p.y,
        idx % 4 === 0 && idx > 0 ? 4 : 2.5,
        0,
        Math.PI * 2
      );

      ctx.fillStyle =
        idx % 4 === 0 && idx > 0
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

  // Check if a finger is extended by comparing
  // its fingertip and joint positions relative
  // to the base of that finger.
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
    const fingers = FINGER_TIPS.map((tip, i) => {
      const pip = FINGER_PIPS[i];
      const mcp = [5, 9, 13, 17][i];

      return isFingerExtended(landmarks, tip, pip, mcp);
    });

    // Thumb detection: compare thumb tip and joint
    // distances from the index finger base.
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

    // Fist: all four fingers folded.
    // Thumb position does not change this result.
    if (fingerCount === 0) {
      return [
        "✊",
        "Fist (0)",
        "All four fingers are folded."
      ];
    }

    // Open palm.
    if (fingerCount === 4 && thumbOut) {
      return [
        "✋",
        "Open Palm (5)",
        "All five fingers are extended."
      ];
    }

    // Four fingers, thumb tucked.
    if (fingerCount === 4) {
      return [
        "🖐",
        "Four Fingers (4)",
        "Four fingers extended, thumb tucked."
      ];
    }

    // One finger.
    if (
      fingers[0] &&
      !fingers[1] &&
      !fingers[2] &&
      !fingers[3]
    ) {
      return [
        "☝",
        "Pointing (1)",
        "Index finger extended."
      ];
    }

    // Two fingers.
    if (
      fingers[0] &&
      fingers[1] &&
      !fingers[2] &&
      !fingers[3]
    ) {
      return [
        "✌",
        "Two Fingers (2)",
        "Index and middle fingers extended."
      ];
    }

    // Three fingers.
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

    // Other combinations.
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

    button.textContent = "Start Hand Tracking";

    setText("hands-status", message);
    setText("gesture-emoji", "✋");
    setText("gesture-name", "Tracking paused");
    setText("gesture-detail", "Start tracking to detect hand gestures.");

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

      running = true;

      button.textContent = "Pause Hand Tracking";

      setText(
        "hands-status",
        "Show one hand clearly inside the camera square."
      );

      loop();

    } catch (error) {
      running = false;

      setText(
        "hands-status",
        `Unable to start tracking: ${error.message}`
      );

      button.textContent = "Start Hand Tracking";

    } finally {
      button.disabled = false;
    }
  });

  // ==========================================
  // CAMERA STOP EVENT
  // ==========================================

  document.addEventListener("camera-stopping", () => {
    stopTracking("Camera stopped. Tracking paused.");
  });

  // ==========================================
  // INITIAL STATE
  // ==========================================

  showNoHand();

})();
