const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');
if (toggle && nav) {
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  });
  nav.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    nav.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open navigation');
  }));
}
document.getElementById('year').textContent = new Date().getFullYear();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
      console.error("USHA PAINTS offline support could not be enabled:", error);
    });
  });
}

/* USHA PAINTS browser-only paint visualiser */
(() => {
  const fileInput = document.getElementById("visualiser-upload");
  const canvas = document.getElementById("visualiser-canvas");
  if (!fileInput || !canvas) return;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const mask = document.createElement("canvas");
  const maskCtx = mask.getContext("2d");
  const beforeCanvas = document.createElement("canvas");
  beforeCanvas.id = "visualiser-before-canvas";
  beforeCanvas.setAttribute("aria-hidden", "true");
  canvas.parentNode.insertBefore(beforeCanvas, canvas);
  const beforeCtx = beforeCanvas.getContext("2d");
  const empty = document.getElementById("visualiser-empty");
  const status = document.getElementById("visualiser-status");
  const brush = document.getElementById("visualiser-brush");
  const brushValue = document.getElementById("visualiser-brush-value");
  const opacity = document.getElementById("visualiser-opacity");
  const opacityValue = document.getElementById("visualiser-opacity-value");
  const download = document.getElementById("visualiser-download");
  const compare = document.getElementById("visualiser-compare");
  const compareValue = document.getElementById("visualiser-compare-value");
  const undoButton = document.getElementById("visualiser-undo");
  const redoButton = document.getElementById("visualiser-redo");
  const saveVariation = document.getElementById("visualiser-save-variation");
  const variationList = document.getElementById("visualiser-variations");
  let photo = null, activeTool = "paint", activeColour = "#F2E8D5";
  let drawing = false, previewDirty = false;
  let undoStack = [], redoStack = [], variations = [];
  let segmenter = null, segmenterPromise = null, smartStrokes = [];
  const smartModelUrl = "https://huggingface.co/litert-community/MediaPipe-InteractiveSegmenter-MagicTouch/resolve/main/interactive_segmentation.task";
  async function getSegmenter() {
    if (segmenter) return segmenter;
    if (!segmenterPromise) {
      segmenterPromise = (async () => {
        setStatus("Loading smart selection · first use downloads the on-device model…");
        const visionTasks = await import("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs");
        const vision = await visionTasks.FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm"
        );
        const instance = await visionTasks.InteractiveSegmenter.createFromOptions(vision, {
          baseOptions: { modelAssetPath: smartModelUrl, delegate: "CPU" }
        });
        return instance;
      })().catch(error => {
        segmenterPromise = null;
        throw error;
      });
    }
    segmenter = await segmenterPromise;
    return segmenter;
  }
  async function smartSelectAt(point) {
    if (!photo) return;
    try {
      const model = await getSegmenter();
      if (!smartStrokes.length) {
        model.setImage(photo);
      }
      // A tiny multi-point positive stroke is more reliable than a
      // single point in browser builds of the Interactive Segmenter.
      const nx = point.x / canvas.width;
      const ny = point.y / canvas.height;
      const radiusX = Math.min(0.004, 3 / canvas.width);
      const radiusY = Math.min(0.004, 3 / canvas.height);
      smartStrokes.push({
        brushMode: 1,
        point: [
          { x: Math.max(0, nx - radiusX), y: ny },
          { x: nx, y: ny },
          { x: Math.min(1, nx + radiusX), y: ny },
          { x: nx, y: Math.min(1, ny + radiusY) }
        ],
        isCompleted: true
      });
      const result = model.segment(smartStrokes);
      const values = result.getAsFloat32Array();
      const maskWidth = result.width, maskHeight = result.height;
      if (!maskWidth || !maskHeight || values.length !== maskWidth * maskHeight) {
        result.close();
        throw new Error("Unexpected segmentation mask dimensions");
      }
      const temp = document.createElement("canvas");
      temp.width = maskWidth; temp.height = maskHeight;
      const tempCtx = temp.getContext("2d");
      const pixels = tempCtx.createImageData(maskWidth, maskHeight);
      for (let i = 0; i < values.length; i++) {
        const alpha = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
        pixels.data[i * 4] = 255;
        pixels.data[i * 4 + 1] = 255;
        pixels.data[i * 4 + 2] = 255;
        pixels.data[i * 4 + 3] = alpha >= 90 ? alpha : 0;
      }
      tempCtx.putImageData(pixels, 0, 0);
      maskCtx.clearRect(0, 0, mask.width, mask.height);
      maskCtx.drawImage(temp, 0, 0, mask.width, mask.height);
      result.close();
      previewDirty = true;
      render();
      setStatus("Smart selection ready · tap another point to refine, or use Erase to correct");
    } catch (error) {
      console.error("USHA PAINTS smart selection failed:", error);
      setStatus("Smart selection could not start. Use the brush instead, or check your internet connection.");
      activeTool = "paint";
      document.querySelectorAll(".visualiser-tool").forEach(item => item.classList.toggle("active", item.dataset.tool === "paint"));
    }
  }
  const maxDimension = 1800;
  const historyLimit = 20;

  function setStatus(message) { status.textContent = message; }
  function updateHistoryButtons() {
    undoButton.disabled = !photo || undoStack.length === 0;
    redoButton.disabled = !photo || redoStack.length === 0;
  }
  function saveHistory() {
    undoStack.push(maskCtx.getImageData(0, 0, mask.width, mask.height));
    if (undoStack.length > historyLimit) undoStack.shift();
    redoStack = [];
    updateHistoryButtons();
  }
  function restoreMask(imageData) {
    smartStrokes = [];
    maskCtx.clearRect(0, 0, mask.width, mask.height);
    maskCtx.putImageData(imageData, 0, 0);
    previewDirty = true;
    render();
    updateHistoryButtons();
  }
  function fitPhoto(image) {
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = beforeCanvas.width = mask.width = Math.round(image.naturalWidth * scale);
    canvas.height = beforeCanvas.height = mask.height = Math.round(image.naturalHeight * scale);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    beforeCtx.drawImage(image, 0, 0, beforeCanvas.width, beforeCanvas.height);
    maskCtx.clearRect(0, 0, mask.width, mask.height);
    canvas.style.display = "block";
    beforeCanvas.style.display = "block";
    empty.hidden = true;
    download.disabled = false;
    saveVariation.disabled = false;
    undoStack = []; redoStack = []; variations = []; smartStrokes = [];
    variationList.replaceChildren();
    compare.value = 100;
    updateCompare();
    updateHistoryButtons();
    previewDirty = false;
    setStatus("Photo ready · mark the wall area");
  }
  function loadFile(file) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setStatus("Please choose a JPG, PNG or WEBP image"); return; }
    if (file.size > 12 * 1024 * 1024) { setStatus("Please choose an image smaller than 12 MB"); return; }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { photo = image; fitPhoto(image); URL.revokeObjectURL(url); };
    image.onerror = () => { URL.revokeObjectURL(url); setStatus("This image could not be opened"); };
    image.src = url;
  }
  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
  }
  function stroke(event) {
    if (!photo) return;
    const p = pointFromEvent(event);
    maskCtx.globalCompositeOperation = activeTool === "erase" ? "destination-out" : "source-over";
    maskCtx.fillStyle = "#fff";
    maskCtx.strokeStyle = "#fff";
    maskCtx.lineWidth = Number(brush.value) * canvas.width / canvas.getBoundingClientRect().width;
    maskCtx.lineCap = "round";
    maskCtx.lineJoin = "round";
    if (event.type === "pointerdown") {
      maskCtx.beginPath(); maskCtx.moveTo(p.x, p.y); maskCtx.lineTo(p.x + .01, p.y + .01); maskCtx.stroke();
    } else {
      maskCtx.lineTo(p.x, p.y); maskCtx.stroke();
    }
    previewDirty = true;
    render();
  }
  function render() {
    if (!photo) return;
    ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
    const selected = maskCtx.getImageData(0, 0, mask.width, mask.height);
    const original = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const colour = [parseInt(activeColour.slice(1,3),16),parseInt(activeColour.slice(3,5),16),parseInt(activeColour.slice(5,7),16)];
    const strength = Number(opacity.value) / 100;
    for (let i=0;i<selected.data.length;i+=4) {
      const coverage = selected.data[i+3] / 255 * strength;
      if (!coverage) continue;
      const lum = (original.data[i]*.299 + original.data[i+1]*.587 + original.data[i+2]*.114) / 255;
      const shadeFactor = .48 + lum * .68;
      for (let channel=0;channel<3;channel++) {
        const tinted = colour[channel] * shadeFactor;
        original.data[i+channel] = original.data[i+channel] * (1-coverage) + tinted * coverage;
      }
    }
    ctx.putImageData(original,0,0);
    updateCompare();
    setStatus(previewDirty ? "Preview updated · adjust your selection or shade" : "Photo ready · mark the wall area");
  }
  function updateCompare() {
    if (!photo) return;
    const reveal = Number(compare.value);
    canvas.style.clipPath = `inset(0 ${100 - reveal}% 0 0)`;
    compareValue.textContent = reveal + "%";
  }
  function saveCurrentVariation() {
    if (!photo) return;
    if (variations.length >= 4) {
      setStatus("You can save up to four variations. Remove one to save another.");
      return;
    }
    const name = "Variation " + (variations.length + 1);
    variations.push({ name, mask: maskCtx.getImageData(0,0,mask.width,mask.height), colour: activeColour, opacity: opacity.value });
    const button = document.createElement("button");
    button.type = "button";
    button.className = "visualiser-variation";
    button.textContent = name + " · " + (document.querySelector(`.shade-choice[data-colour="${activeColour}"] span`)?.textContent || activeColour);
    button.addEventListener("click", () => {
      const variation = variations.find(v => v.name === name);
      activeColour = variation.colour;
      opacity.value = variation.opacity;
      opacityValue.textContent = opacity.value + "%";
      document.querySelectorAll(".shade-choice").forEach(b => b.classList.toggle("selected", b.dataset.colour === activeColour));
      restoreMask(variation.mask);
      setStatus(name + " restored");
    });
    variationList.appendChild(button);
    setStatus(name + " saved. Change the shade and save another version.");
  }
  fileInput.addEventListener("change", e => loadFile(e.target.files[0]));
  canvas.addEventListener("pointerdown", e => {
    if (!photo) return;
    const p = pointFromEvent(e);
    if (activeTool === "smart") {
      e.preventDefault();
      saveHistory();
      smartSelectAt(p);
      return;
    }
    drawing = true;
    saveHistory();
    canvas.setPointerCapture(e.pointerId);
    maskCtx.beginPath();
    maskCtx.moveTo(p.x,p.y);
    stroke(e);
  });
  canvas.addEventListener("pointermove", e => { if (drawing) stroke(e); });
  ["pointerup","pointercancel","lostpointercapture"].forEach(type => canvas.addEventListener(type, () => { drawing=false; }));
  document.querySelectorAll(".visualiser-tool").forEach(button => button.addEventListener("click", () => {
    activeTool=button.dataset.tool;
    document.querySelectorAll(".visualiser-tool").forEach(item => item.classList.toggle("active",item===button));
  }));
  document.querySelectorAll(".shade-choice").forEach(button => button.addEventListener("click", () => {
    activeColour=button.dataset.colour;
    document.querySelectorAll(".shade-choice").forEach(item => item.classList.toggle("selected",item===button));
    if (photo) render();
  }));
  brush.addEventListener("input", () => { brushValue.value=brush.value; brushValue.textContent=brush.value; });
  opacity.addEventListener("input", () => { opacityValue.value=opacity.value+"%"; opacityValue.textContent=opacity.value+"%"; if(photo) render(); });
  compare.addEventListener("input", updateCompare);
  undoButton.addEventListener("click", () => {
    if (!undoStack.length) return;
    redoStack.push(maskCtx.getImageData(0,0,mask.width,mask.height));
    restoreMask(undoStack.pop());
  });
  redoButton.addEventListener("click", () => {
    if (!redoStack.length) return;
    undoStack.push(maskCtx.getImageData(0,0,mask.width,mask.height));
    restoreMask(redoStack.pop());
  });
  saveVariation.addEventListener("click", saveCurrentVariation);
  document.getElementById("visualiser-clear").addEventListener("click", () => {
    if(!photo)return;
    saveHistory();
    maskCtx.clearRect(0,0,mask.width,mask.height);
    smartStrokes = [];
    previewDirty=false; render();
  });
  document.getElementById("visualiser-reset").addEventListener("click", () => {
    if(!photo)return;
    maskCtx.clearRect(0,0,mask.width,mask.height);
    activeColour="#F2E8D5";
    document.querySelectorAll(".shade-choice").forEach(b=>b.classList.toggle("selected",b.dataset.colour===activeColour));
    opacity.value=65; opacityValue.textContent="65%";
    undoStack=[]; redoStack=[]; variations=[]; smartStrokes=[]; variationList.replaceChildren();
    previewDirty=false; render(); updateHistoryButtons();
  });
  download.addEventListener("click", async () => {
    if (!photo) { setStatus("Upload a photo first."); return; }
    download.disabled = true;
    setStatus("Preparing your preview…");
    try {
      const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Image export failed")), "image/png"));
      const file = new File([blob], "usha-paints-room-preview.png", { type: "image/png" });
      if (navigator.share && (!navigator.canShare || navigator.canShare({ files: [file] }))) {
        try {
          await navigator.share({ files: [file], title: "USHA PAINTS room preview" });
          setStatus("Preview shared. Choose Save Image or Save to Files in the share menu.");
          return;
        } catch (error) {
          if (error && error.name === "AbortError") { setStatus("Share cancelled. Tap Save / Share preview to try again."); return; }
        }
      }
      const imageUrl = URL.createObjectURL(blob);
      const viewer = window.open("", "_blank");
      if (viewer) {
        viewer.document.write('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>USHA PAINTS preview</title><style>body{margin:0;padding:16px;background:#171717;color:white;font:16px -apple-system;text-align:center}img{display:block;max-width:100%;height:auto;margin:16px auto}p{line-height:1.5}</style></head><body><p>Touch and hold the image, then choose <b>Save to Photos</b> or use the Share button.</p><img id="preview" alt="USHA PAINTS room colour preview"></body></html>');
        viewer.document.close();
        viewer.document.getElementById("preview").src = imageUrl;
        setStatus("Preview opened. Touch and hold it to save to Photos.");
      } else {
        setStatus("Your browser blocked the preview window. Allow pop-ups, then try again.");
      }
    } catch (error) {
      console.error("USHA PAINTS preview save failed:", error);
      setStatus("Could not prepare the image. Please try again.");
    } finally {
      download.disabled = false;
    }
  });
})();