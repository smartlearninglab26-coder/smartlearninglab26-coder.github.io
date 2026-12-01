(() => {
  const $ = id => document.getElementById(id);
  let model = null, running = false, frame = null, busy = false;
  const video = $("camera-video");
  const overlay = $("overlay-canvas");
  const stage = $("main-video-slot");
  const button = $("toggle-detection");
  const slider = $("score-threshold");
  const thresholdVal = $("threshold-val");
  const objectCountEl = $("object-count");
  const modelStatusEl = $("model-status");

  slider.addEventListener("input", () => {
    thresholdVal.textContent = `${slider.value}%`;
  });

  function drawBoxes(predictions) {
    const rect = stage ? stage.getBoundingClientRect() : { width: 540, height: 405 };
    const cw = Math.max(1, Math.round(rect.width || 540));
    const ch = Math.max(1, Math.round(rect.height || 405));

    if (overlay.width !== cw || overlay.height !== ch) {
      overlay.width = cw;
      overlay.height = ch;
    }

    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, cw, ch);

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;

    // Match CSS object-fit: cover mapping
    const scale = Math.max(cw / vw, ch / vh);
    const renderedW = vw * scale;
    const renderedH = vh * scale;
    const cropX = (renderedW - cw) / 2;
    const cropY = (renderedH - ch) / 2;
    const mirrored = Boolean(window.AILab?.mirrored);

    ctx.lineWidth = 2.5;
    ctx.font = "bold 12px 'DM Sans', Arial, sans-serif";

    predictions.forEach(pred => {
      const [bx, by, bw, bh] = pred.bbox;
      let x = bx * scale - cropX;
      const y = by * scale - cropY;
      const w = bw * scale;
      const h = bh * scale;

      if (mirrored) {
        x = cw - (x + w);
      }

      ctx.strokeStyle = "#35c99a";
      ctx.strokeRect(x, y, w, h);

      // Draw readable forward label once (no duplicate mirrored text)
      const label = `${pred.class} ${Math.round(pred.score * 100)}%`;
      const tw = ctx.measureText(label).width + 10;
      const labelY = Math.max(18, y);

      ctx.fillStyle = "rgba(16, 23, 42, 0.85)";
      ctx.fillRect(x, labelY - 18, tw, 18);

      ctx.fillStyle = "#a9f0dc";
      ctx.fillText(label, x + 5, labelY - 5);
    });
  }

  async function loop() {
    if (!running || !AILab.cameraOn) return;
    if (!busy && video.readyState >= 2) {
      busy = true;
      try {
        const minScore = Number(slider.value) / 100;
        const predictions = await model.detect(video, 10, minScore);
        const sorted = predictions.sort((a, b) => b.score - a.score);
        drawBoxes(sorted);

        if (objectCountEl) {
          objectCountEl.textContent = String(sorted.length);
        }

        const strip = $("detection-results");
        if (sorted.length) {
          strip.innerHTML = sorted
            .slice(0, 8)
            .map(p => `<span class="detection-item">${p.class} · ${Math.round(p.score * 100)}%</span>`)
            .join("");
        } else {
          strip.innerHTML = '<div class="empty">No objects above threshold. Hold a phone, bottle, cup, book, or person 1–2 ft from camera.</div>';
        }
        $("detection-status").textContent = `${sorted.length} object${sorted.length === 1 ? "" : "s"} detected.`;
      } catch (e) {
        $("detection-status").textContent = `Detection error: ${e.message}`;
      }
      busy = false;
    }
    frame = requestAnimationFrame(loop);
  }

  button.addEventListener("click", async () => {
    if (running) {
      running = false;
      cancelAnimationFrame(frame);
      AILab.clearOverlay();
      if (objectCountEl) objectCountEl.textContent = "0";
      button.textContent = "▶ Start Object Detection";
      $("detection-status").textContent = "Detection paused.";
      return;
    }
    if (!AILab.cameraOn) {
      $("detection-status").textContent = "Start the camera first.";
      return;
    }
    button.disabled = true;
    if (modelStatusEl) modelStatusEl.textContent = "Loading...";
    $("detection-status").textContent = "Loading COCO-SSD model… (first load needs internet)";
    try {
      if (!model) model = await cocoSsd.load({ base: "lite_mobilenet_v2" });
      if (modelStatusEl) modelStatusEl.textContent = "Ready";
      running = true;
      button.textContent = "⏸ Pause Object Detection";
      $("detection-status").textContent = "Scanning camera feed…";
      loop();
    } catch (e) {
      if (modelStatusEl) modelStatusEl.textContent = "Error";
      $("detection-status").textContent = `Could not load model: ${e.message}. Check your internet connection.`;
    } finally {
      button.disabled = false;
    }
  });

  document.addEventListener("camera-stopping", () => {
    running = false;
    cancelAnimationFrame(frame);
    AILab.clearOverlay();
    if (objectCountEl) objectCountEl.textContent = "0";
    button.textContent = "▶ Start Object Detection";
    $("detection-status").textContent = "Camera stopped. Detection paused.";
  });
})();
