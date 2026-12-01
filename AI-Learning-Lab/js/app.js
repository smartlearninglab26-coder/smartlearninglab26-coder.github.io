(() => {
  const video = document.getElementById("camera-video");
  const overlay = document.getElementById("overlay-canvas");
  const select = document.getElementById("camera-select");
  const status = document.getElementById("camera-status");
  const sideStatus = document.getElementById("side-cam-status");
  const camChip = document.getElementById("cam-chip");
  const startBtn = document.getElementById("start-camera");
  const stopBtn = document.getElementById("stop-camera");
  const mirrorBtn = document.getElementById("toggle-mirror");
  const placeholder = document.getElementById("video-placeholder");
  const badge = document.getElementById("video-badge");

  let stream = null;
  let selectedDevice = "";
  let isMirrored = false;

  function applyMirrorTransform() {
    const transformValue = isMirrored ? "scaleX(-1)" : "none";
    if (video) video.style.transform = transformValue;
    if (mirrorBtn) {
      mirrorBtn.textContent = isMirrored ? "⇄ Flip Mirror: On" : "⇄ Flip Mirror: Off";
    }
    document.dispatchEvent(
      new CustomEvent("camera-mirror-changed", { detail: { mirrored: isMirrored } })
    );
  }

  function clearOverlay() {
    const ctx = overlay.getContext("2d");
    ctx.clearRect(0, 0, overlay.width, overlay.height);
  }

  async function refreshCameras(keepStatus = false) {
    if (!navigator.mediaDevices?.enumerateDevices) {
      status.textContent = "Camera access is not supported. Use Chrome or Edge.";
      return;
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter(d => d.kind === "videoinput");

      select.innerHTML = "";

      if (!cameras.length) {
        select.add(new Option("No camera found", ""));
        if (!keepStatus) status.textContent = "No camera detected.";
        return;
      }

      cameras.forEach((camera, index) => {
        select.add(new Option(
          camera.label || `Camera ${index + 1}`,
          camera.deviceId
        ));
      });

      if (selectedDevice && cameras.some(c => c.deviceId === selectedDevice)) {
        select.value = selectedDevice;
      } else {
        selectedDevice = select.value;
      }

      if (!keepStatus) {
        status.textContent = `${cameras.length} camera(s) found. Click Start Camera.`;
      }
    } catch (error) {
      if (!keepStatus) {
        status.textContent = `Could not list cameras: ${error.message}`;
      }
    }
  }

  async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = "Camera access requires HTTPS or localhost.";
      return;
    }

    stopCamera(true);

    try {
      selectedDevice = select.value;

      const constraints = {
        audio: false,
        video: selectedDevice
          ? {
              deviceId: { exact: selectedDevice },
              width: { ideal: 640 },
              height: { ideal: 480 }
            }
          : {
              facingMode: "user",
              width: { ideal: 640 },
              height: { ideal: 480 }
            }
      };

      stream = await navigator.mediaDevices.getUserMedia(constraints);

      video.srcObject = stream;
      video.style.display = "block";
      applyMirrorTransform();

      await video.play();

      overlay.width = 220;
      overlay.height = 220;

      placeholder.style.display = "none";
      badge.hidden = false;

      const activeTrack = stream.getVideoTracks()[0];
      const activeId = activeTrack?.getSettings?.().deviceId;

      if (activeId) selectedDevice = activeId;

      startBtn.disabled = true;
      stopBtn.disabled = false;

      camChip.textContent = "LIVE";
      camChip.classList.add("online");

      sideStatus.textContent = "Camera active";
      status.textContent = `Camera running: ${activeTrack?.label || "selected camera"}.`;

      await refreshCameras(true);

      document.dispatchEvent(new CustomEvent("camera-ready"));

    } catch (error) {
      const messages = {
        NotAllowedError: "Camera permission was denied. Allow camera access in browser settings.",
        NotFoundError: "No camera was found.",
        NotReadableError: "Camera is being used by another application.",
        OverconstrainedError: "Selected camera could not open with those settings."
      };

      status.textContent = messages[error.name] ||
        `Could not start camera: ${error.message}`;
    }
  }

  function stopCamera(silent = false) {
    document.dispatchEvent(new CustomEvent("camera-stopping"));

    if (stream) {
      stream.getTracks().forEach(track => track.stop());
    }

    stream = null;
    video.srcObject = null;
    video.style.display = "none";

    placeholder.style.display = "grid";
    badge.hidden = true;

    clearOverlay();

    startBtn.disabled = false;
    stopBtn.disabled = true;

    camChip.textContent = "OFFLINE";
    camChip.classList.remove("online");

    sideStatus.textContent = "Camera off";

    if (!silent) status.textContent = "Camera is off.";
  }

  select.addEventListener("change", () => {
    selectedDevice = select.value;
    if (stream) startCamera();
  });

  document.getElementById("refresh-cameras")
    .addEventListener("click", () => refreshCameras(false));

  if (mirrorBtn) {
    mirrorBtn.addEventListener("click", () => {
      isMirrored = !isMirrored;
      applyMirrorTransform();
    });
  }

  startBtn.addEventListener("click", startCamera);
  stopBtn.addEventListener("click", () => stopCamera(false));

  navigator.mediaDevices?.addEventListener?.(
    "devicechange",
    () => refreshCameras(!!stream)
  );

  applyMirrorTransform();
  refreshCameras();

  window.AILab = {
    video,
    overlay,
    clearOverlay,
    get stream() {
      return stream;
    },
    get cameraOn() {
      return !!stream;
    },
    get mirrored() {
      return isMirrored;
    },
    setMirrored(value) {
      isMirrored = Boolean(value);
      applyMirrorTransform();
    }
  };
})();
