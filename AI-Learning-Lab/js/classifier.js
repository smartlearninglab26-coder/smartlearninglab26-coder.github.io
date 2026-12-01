(() => {
  const $ = id => document.getElementById(id);
  const video = $("camera-video");
  let mobilenetModel = null;
  let classifier = null;
  let classes = [];
  let busy = false;
  let autoPredict = false;
  let autoTimer = null;

  async function loadModel() {
    if (mobilenetModel) return true;
    $("classifier-status").textContent = "Loading MobileNet feature model… (first load needs internet)";
    try {
      await tf.ready();
      mobilenetModel = await mobilenet.load({ version: 2, alpha: 0.5 });
      classifier = knnClassifier.create();
      $("classifier-status").textContent = "Model ready. Add two or more classes.";
      return true;
    } catch (e) {
      $("classifier-status").textContent = `Could not load model: ${e.message}. Check your internet connection.`;
      return false;
    }
  }

  async function captureForClass(target) {
    if (!AILab.cameraOn || !target || busy) return;
    busy = true;
    updateList();
    try {
      const ready = await loadModel();
      if (!ready) return;
      const embedding = mobilenetModel.infer(video, true);
      classifier.addExample(embedding, target.id);
      embedding.dispose();
      target.count++;
      $("classifier-status").textContent = `Captured example for “${target.name}” (${target.count} total).`;
    } catch (e) {
      $("classifier-status").textContent = `Could not capture example: ${e.message}`;
    } finally {
      busy = false;
      updateList();
    }
  }

  async function runPrediction() {
    if (!AILab.cameraOn || !classifier || busy) return;
    if (classes.filter(c => c.count > 0).length < 2) {
      $("classifier-status").textContent = "Capture at least 1 example for two different classes first.";
      return;
    }
    busy = true;
    try {
      const embedding = mobilenetModel.infer(video, true);
      const result = await classifier.predictClass(embedding);
      embedding.dispose();
      const label = classes.find(c => c.id === result.label)?.name || "Unknown";
      const confidence = Math.round((result.confidences[result.label] || 0) * 100);
      $("class-result").textContent = label;
      $("class-confidence").textContent = `${confidence}% match confidence`;
      $("class-confidence-bar").style.width = `${confidence}%`;
      if (!autoPredict) {
        $("classifier-status").textContent = "Prediction complete. Try changing the object or angle.";
      }
    } catch (e) {
      $("classifier-status").textContent = `Prediction failed: ${e.message}`;
    } finally {
      busy = false;
      updateList();
    }
  }

  function stopAutoPredict() {
    autoPredict = false;
    clearInterval(autoTimer);
    autoTimer = null;
    $("toggle-auto-predict").textContent = "▶ Live Predict: Off";
  }

  function updateList() {
    const list = $("class-list");
    list.innerHTML = "";
    if (!classes.length) {
      list.innerHTML = '<div class="empty-state">No classes yet. Add at least two classes above to begin training.</div>';
    } else {
      classes.forEach(item => {
        const row = document.createElement("div");
        row.className = "class-item";

        const name = document.createElement("strong");
        name.textContent = item.name;

        const actions = document.createElement("div");
        actions.className = "class-item-actions";

        const count = document.createElement("small");
        count.textContent = `${item.count} example${item.count === 1 ? "" : "s"}`;

        const capBtn = document.createElement("button");
        capBtn.type = "button";
        capBtn.className = "btn btn-secondary btn-xs";
        capBtn.textContent = "＋ Capture";
        capBtn.disabled = !AILab.cameraOn || busy;
        capBtn.addEventListener("click", () => captureForClass(item));

        actions.append(count, capBtn);
        row.append(name, actions);
        list.append(row);
      });
    }
    const readyToPredict = AILab.cameraOn && classifier && classes.filter(c => c.count > 0).length >= 2;
    $("predict-class").disabled = !readyToPredict || busy;
    $("toggle-auto-predict").disabled = !readyToPredict;
    $("reset-classifier").disabled = !classes.length || busy;
  }

  $("add-class-form").addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("class-name").value.trim();
    if (!name) {
      $("classifier-status").textContent = "Enter a name for this class.";
      return;
    }
    if (classes.some(c => c.name.toLowerCase() === name.toLowerCase())) {
      $("classifier-status").textContent = "That class name already exists.";
      return;
    }
    if (!(await loadModel())) return;
    const id = String(classes.length);
    classes.push({ id, name, count: 0 });
    $("class-name").value = "";
    $("classifier-status").textContent = `Added “${name}”. Hold the object up and click ＋ Capture.`;
    updateList();
  });

  $("predict-class").addEventListener("click", runPrediction);

  $("toggle-auto-predict").addEventListener("click", () => {
    if (autoPredict) {
      stopAutoPredict();
      $("classifier-status").textContent = "Live prediction paused.";
      return;
    }
    autoPredict = true;
    $("toggle-auto-predict").textContent = "⏸ Live Predict: On";
    $("classifier-status").textContent = "Live prediction active…";
    autoTimer = setInterval(runPrediction, 350);
  });

  $("reset-classifier").addEventListener("click", () => {
    stopAutoPredict();
    if (classifier) classifier.clearAllClasses();
    classes = [];
    $("class-result").textContent = "—";
    $("class-confidence").textContent = "Capture examples for 2+ classes, then predict.";
    $("class-confidence-bar").style.width = "0%";
    $("classifier-status").textContent = "Classifier cleared. Add new classes to start again.";
    updateList();
  });

  document.addEventListener("camera-ready", updateList);
  document.addEventListener("camera-stopping", () => {
    stopAutoPredict();
    updateList();
    $("classifier-status").textContent = "Start the camera to continue your classifier experiment.";
  });
  updateList();
})();
