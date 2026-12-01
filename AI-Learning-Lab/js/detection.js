(() => {
  const $ = id => document.getElementById(id);
  let model = null, running = false, frame = null, busy = false;
  const video = $("camera-video");
  const overlay = $("overlay-canvas");
  const button = $("toggle-detection");
  const slider = $("score-threshold");
  const thresholdVal = $("threshold-val");

  slider.addEventListener("input", () => {
    thresholdVal.textContent = `${slider.value}%`;
  });

  function drawBoxes(predictions) {
    const ctx = overlay.getContext("2d");
    overlay.width = 220;
    overlay.height = 220;
    ctx.clearRect(0, 0, 220, 220);

    const vw = video.videoWidth || 640;
    const vh = video.videoHeight || 480;
    const side = Math.min(vw, vh);
    const offsetX = (vw - side) / 2;
    const offsetY = (vh - side) / 2;
    const scale = 220 / side;

    ctx.lineWidth = 2;
    ctx.font = "bold 11px 'DM Sans', sans-serif";

    predictions.forEach(pred => {
      const [bx, by, bw, bh] = pred.bbox;
      const x = (bx - offsetX) * scale;
      const y = (by - offsetY) * scale;
      const w = bw * scale;
      const h = bh * scale;

      ctx.strokeStyle = "#35c99a";
      ctx.strokeRect(x, y, w, h);

      // Un-mirror text so labels read forward inside the mirrored preview
     // Draw labels normally without mirroring
      const label = `${pred.class} ${Math.round(pred.score * 100)}%`;
      const tw = ctx.measureText(label).width + 8;

      ctx.fillStyle = "#10172ad9";
      ctx.fillRect(x, Math.max(16, y) - 14, tw, 16);

      ctx.fillStyle = "#a9f0dc";
      ctx.fillText(label, x + 4, Math.max(16, y) - 2);
      ctx.save();
      ctx.translate(x + w, Math.max(16, y));
      ctx.scale(-1, 1);
      ctx.fillStyle = "#10172ad9";
      ctx.fillRect(0, -14, tw, 16);
      ctx.fillStyle = "#a9f0dc";
      ctx.fillText(label, 4, -2);
      ctx.restore();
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

        const strip = $("detection-results");
        if (sorted.length) {
          strip.innerHTML = sorted
            .slice(0, 8)
            .map(p => `<span class="det-pill">${p.class} · ${Math.round(p.score * 100)}%</span>`)
            .join("");
        } else {
          strip.textContent = "No objects above threshold. Hold a phone, bottle, cup, book, or person 1–2 ft from camera.";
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
      button.textContent = "Start Object Detection";
      $("detection-status").textContent = "Detection paused.";
      return;
    }
    if (!AILab.cameraOn) {
      $("detection-status").textContent = "Start the camera first.";
      return;
    }
    button.disabled = true;
    $("detection-status").textContent = "Loading COCO-SSD model… (first load needs internet)";
    try {
      if (!model) model = await cocoSsd.load({ base: "lite_mobilenet_v2" });
      running = true;
      button.textContent = "Pause Object Detection";
      $("detection-status").textContent = "Scanning camera feed…";
      loop();
    } catch (e) {
      $("detection-status").textContent = `Could not load model: ${e.message}. Check your internet connection.`;
    } finally {
      button.disabled = false;
    }
  });

  document.addEventListener("camera-stopping", () => {
    running = false;
    cancelAnimationFrame(frame);
    AILab.clearOverlay();
    button.textContent = "Start Object Detection";
    $("detection-status").textContent = "Camera stopped. Detection paused.";
  });
})();
