(() => {
  const video = document.getElementById("camera-video");
  const overlay = document.getElementById("overlay-canvas");
  const select = document.getElementById("camera-select");
  const status = document.getElementById("camera-status");
  const sideStatus = document.getElementById("side-cam-status");
  const camChip = document.getElementById("cam-chip");
  const startBtn = document.getElementById("start-camera");
  const stopBtn = document.getElementById("stop-camera");
  const placeholder = document.getElementById("video-placeholder");
  const badge = document.getElementById("video-badge");
  const mainSlot = document.getElementById("main-video-slot");
  const sideStage = document.querySelector(".sidebar-card .video-stage");

  let stream = null;
  let selectedDevice = "";

  // Clone a mirrored live canvas preview in the Hardware Setup card so both
  // the pinned sidebar square and the Camera Control card show the live feed.
  const mirrorCanvas = document.createElement("canvas");
  mirrorCanvas.style.cssText = "width:100%;height:100%;object-fit:cover;display:none;";
  const mirrorPlaceholder = placeholder.cloneNode(true);
  mirrorPlaceholder.removeAttribute("id");
  mainSlot.append(mirrorCanvas, mirrorPlaceholder);

  function syncMirror() {
    if (!stream) return;
    if (video.readyState >= 2) {
      mirrorCanvas.width = 220;
      mirrorCanvas.height = 220;
      const ctx = mirrorCanvas.getContext("2d");
      // Crop center square from video just like object-fit: cover
      const vw = video.videoWidth || 640;
      const vh = video.videoHeight || 480;
      const side = Math.min(vw, vh);
      const sx = (vw - side) / 2;
      const sy = (vh - side) / 2;
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(video, sx, sy, side, side, -220, 0, 220, 220);
      ctx.restore();
      if (overlay.width && overlay.height) {
        ctx.save();
        ctx.scale(-1, 1);
        ctx.drawImage(overlay, -220, 0, 220, 220);
        ctx.restore();
      }
    }
    requestAnimationFrame(syncMirror);
  }

  function clearOverlay() {
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
  }

  async function refreshCameras(keepStatus = false) {
    if (!navigator.mediaDevices?.enumerateDevices) {
      status.textContent = "Camera access is not supported by this browser. Use Chrome or Edge.";
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter(d => d.kind === "videoinput");
      select.innerHTML = "";
      if (!cameras.length) {
        select.add(new Option("No camera found", ""));
        if (!keepStatus) status.textContent = "No camera detected. Connect a webcam and click Refresh.";
        return;
      }
      cameras.forEach((camera, index) => {
        const label = camera.label || `Camera ${index + 1}`;
        select.add(new Option(label, camera.deviceId));
      });
      if (selectedDevice && cameras.some(c => c.deviceId === selectedDevice)) {
        select.value = selectedDevice;
      } else {
        selectedDevice = select.value;
      }
      if (!keepStatus) {
        status.textContent = `${cameras.length} camera${cameras.length === 1 ? "" : "s"} found. Click Start Camera.`;
      }
    } catch (error) {
      if (!keepStatus) status.textContent = `Could not list cameras: ${error.message}`;
    }
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = "Camera access requires localhost or HTTPS. Run via python -m http.server.";
      return;
    }
    stopCamera(true);
    try {
      selectedDevice = select.value;
      const constraints = {
        audio: false,
        video: selectedDevice
          ? { deviceId: { exact: selectedDevice }, width: { ideal: 640 }, height: { ideal: 480 } }
          : { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
      };
      stream = await navigator.mediaDevices.getUserMedia(constraints);
      video.srcObject = stream;
      await video.play();

      overlay.width = 220;
      overlay.height = 220;

      const activeTrack = stream.getVideoTracks()[0];
      const activeId = activeTrack?.getSettings?.().deviceId;
      if (activeId) selectedDevice = activeId;

      video.style.display = "block";
      placeholder.style.display = "none";
      badge.hidden = false;

      mirrorCanvas.style.display = "block";
      mirrorPlaceholder.style.display = "none";

      startBtn.disabled = true;
      stopBtn.disabled = false;
      camChip.textContent = "LIVE";
      camChip.classList.add("online");
      sideStatus.textContent = "Camera active";
      status.textContent = `Camera running: ${activeTrack?.label || "selected camera"}.`;

      await refreshCameras(true);
      requestAnimationFrame(syncMirror);
      document.dispatchEvent(new CustomEvent("camera-ready"));
    } catch (error) {
      const messages = {
        NotAllowedError: "Camera permission was denied. Allow camera access in your browser site settings.",
        NotFoundError: "No camera was found. Connect a webcam and click Refresh.",
        NotReadableError: "The camera is in use by another app. Close other camera apps and try again.",
        OverconstrainedError: "That camera could not open with those settings. Choose another camera."
      };
      status.textContent = messages[error.name] || `Could not start camera: ${error.message}`;
    }
  }

  function stopCamera(silent = false) {
    document.dispatchEvent(new CustomEvent("camera-stopping"));
    if (stream) stream.getTracks().forEach(track => track.stop());
    stream = null;
    video.srcObject = null;
    video.style.display = "none";
    placeholder.style.display = "grid";
    badge.hidden = true;

    mirrorCanvas.style.display = "none";
    mirrorPlaceholder.style.display = "grid";

    clearOverlay();
    startBtn.disabled = false;
    stopBtn.disabled = true;
    camChip.textContent = "OFFLINE";
    camChip.classList.remove("online");
    sideStatus.textContent = "Camera off";
    if (!silent) status.textContent = "Camera is off.";
  }

  // Highlight active sidebar link on scroll
  const navLinks = [...document.querySelectorAll(".nav-link")];
  const sections = navLinks.map(a => document.querySelector(a.getAttribute("href"))).filter(Boolean);
  window.addEventListener("scroll", () => {
    const y = window.scrollY + 140;
    let current = sections[0]?.id;
    for (const sec of sections) {
      if (sec.offsetTop <= y) current = sec.id;
    }
    navLinks.forEach(a => a.classList.toggle("active", a.getAttribute("href") === `#${current}`));
  }, { passive: true });

  select.addEventListener("change", () => {
    selectedDevice = select.value;
    if (stream) startCamera();
  });
  document.getElementById("refresh-cameras").addEventListener("click", () => refreshCameras(false));
  startBtn.addEventListener("click", startCamera);
  stopBtn.addEventListener("click", () => stopCamera(false));
  navigator.mediaDevices?.addEventListener?.("devicechange", () => refreshCameras(!!stream));

  refreshCameras();
  window.AILab = {
    video,
    overlay,
    clearOverlay,
    get stream() { return stream; },
    get cameraOn() { return !!stream; }
  };
})();
