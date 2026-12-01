(() => {
  const $ = id => document.getElementById(id);
  const video = $("camera-video");
  const overlay = $("overlay-canvas");
  const button = $("toggle-hands");
  let hands = null, running = false, busy = false, raf = null;

  const CONNECTIONS = [
    [0,1],[1,2],[2,3],[3,4],
    [0,5],[5,6],[6,7],[7,8],
    [5,9],[9,10],[10,11],[11,12],
    [9,13],[13,14],[14,15],[15,16],
    [13,17],[17,18],[18,19],[19,20],[0,17]
  ];

  function drawHand(landmarks) {
    const ctx = overlay.getContext("2d");
    overlay.width = 220;
    overlay.height = 220;
    ctx.clearRect(0, 0, 220, 220);
    if (!landmarks) return;

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const side = Math.min(vw, vh);
    const offsetX = (vw - side) / 2;
    const offsetY = (vh - side) / 2;

    const mapPt = pt => ({
      x: ((pt.x * vw - offsetX) / side) * 220,
      y: ((pt.y * vh - offsetY) / side) * 220
    });

    ctx.strokeStyle = "#a8f0d9";
    ctx.lineWidth = 2;
    CONNECTIONS.forEach(([a, b]) => {
      const p1 = mapPt(landmarks[a]);
      const p2 = mapPt(landmarks[b]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    });

    landmarks.forEach((pt, idx) => {
      const p = mapPt(pt);
      ctx.beginPath();
      ctx.arc(p.x, p.y, idx % 4 === 0 && idx > 0 ? 4 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = idx % 4 === 0 && idx > 0 ? "#ffb86c" : "#8e80f2";
      ctx.fill();
    });
  }

  function fingersUp(landmarks) {
    const tips = [8, 12, 16, 20];
    const pips = [6, 10, 14, 18];
    const fingers = tips.map((tip, i) => landmarks[tip].y < landmarks[pips[i]].y);
    const thumbOut = Math.abs(landmarks[4].x - landmarks[2].x) > 0.05;
    return { fingers, thumbOut };
  }

  function describe(landmarks) {
    const { fingers, thumbOut } = fingersUp(landmarks);
    const fingerCount = fingers.filter(Boolean).length;
    const total = fingerCount + (thumbOut ? 1 : 0);

    if (fingerCount === 0 && !thumbOut) return ["✊", "Fist", "All fingers folded."];
    if (fingerCount === 4 && thumbOut) return ["✋", "Open Palm (5)", "All five fingers extended."];
    if (fingerCount === 4 && !thumbOut) return ["🖐", "Four Fingers", "Four fingers extended, thumb tucked."];
    if (fingers[0] && !fingers[1] && !fingers[2] && !fingers[3]) return ["☝", "Pointing (1)", "Index finger extended."];
    if (fingers[0] && fingers[1] && !fingers[2] && !fingers[3]) return ["✌", "Two Fingers (2)", "Index and middle fingers extended."];
    if (fingers[0] && fingers[1] && fingers[2] && !fingers[3]) return ["🤟", "Three Fingers (3)", "Three fingers extended."];
    return ["🤚", `${total} Finger${total === 1 ? "" : "s"} Extended`, "21 hand landmarks tracked."];
  }

  async function init() {
    if (hands) return;
    if (typeof Hands === "undefined") {
      throw new Error("MediaPipe Hands failed to load. Check your internet connection.");
    }
    hands = new Hands({
      locateFile: file => `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/${file}`
    });
    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 0,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.5
    });
    hands.onResults(results => {
      const landmarks = results.multiHandLandmarks?.[0];
      drawHand(landmarks);
      if (!landmarks) {
        $("gesture-emoji").textContent = "✋";
        $("gesture-name").textContent = "No hand detected";
        $("gesture-detail").textContent = "Hold one hand inside the camera square.";
        return;
      }
      const [emoji, name, detail] = describe(landmarks);
      $("gesture-emoji").textContent = emoji;
      $("gesture-name").textContent = name;
      $("gesture-detail").textContent = detail;
      $("hands-status").textContent = "Tracking 21 hand landmarks live.";
    });
  }

  async function loop() {
    if (!running || !AILab.cameraOn) return;
    if (!busy && video.readyState >= 2) {
      busy = true;
      try {
        await hands.send({ image: video });
      } catch (e) {
        $("hands-status").textContent = `Tracking error: ${e.message}`;
      }
      busy = false;
    }
    raf = requestAnimationFrame(loop);
  }

  button.addEventListener("click", async () => {
    if (running) {
      running = false;
      cancelAnimationFrame(raf);
      AILab.clearOverlay();
      button.textContent = "Start Hand Tracking";
      $("hands-status").textContent = "Hand tracking paused.";
      return;
    }
    if (!AILab.cameraOn) {
      $("hands-status").textContent = "Start the camera first.";
      return;
    }
    button.disabled = true;
    try {
      $("hands-status").textContent = "Loading hand tracking model…";
      await init();
      running = true;
      button.textContent = "Pause Hand Tracking";
      $("hands-status").textContent = "Show one hand clearly in the camera square.";
      loop();
    } catch (e) {
      $("hands-status").textContent = e.message;
    } finally {
      button.disabled = false;
    }
  });

  document.addEventListener("camera-stopping", () => {
    running = false;
    cancelAnimationFrame(raf);
    AILab.clearOverlay();
    button.textContent = "Start Hand Tracking";
    $("hands-status").textContent = "Camera stopped. Tracking paused.";
  });
})();
