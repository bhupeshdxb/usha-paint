const toggle = document.querySelector('.menu-toggle');
const nav = document.querySelector('.main-nav');
if (nav && !nav.querySelector('a[href="news.html"]')) {
  const newsLink = document.createElement('a');
  newsLink.href = 'news.html';
  newsLink.textContent = 'Industry news';
  const contactLink = nav.querySelector('a[href="#contact"]');
  nav.insertBefore(newsLink, contactLink || null);
}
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
  let wallSegmenter = null, wallSegmenterPromise = null, wallLabels = null;
  const wallModelId = "Xenova/segformer-b0-finetuned-ade-512-512";

  async function getWallSegmenter() {
    if (wallSegmenter) return wallSegmenter;
    if (!wallSegmenterPromise) {
      wallSegmenterPromise = (async () => {
        setStatus("Loading wall detection model · first use downloads a small on-device model…");
        const transformers = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2");
        transformers.env.allowLocalModels = false;
        transformers.env.useBrowserCache = true;
        return await transformers.pipeline("image-segmentation", wallModelId, {
          device: "wasm",
          dtype: "q8"
        });
      })().catch(error => {
        wallSegmenterPromise = null;
        throw error;
      });
    }
    wallSegmenter = await wallSegmenterPromise;
    return wallSegmenter;
  }

  async function getWallLabels() {
    if (wallLabels) return wallLabels;
    const segmenter = await getWallSegmenter();
    setStatus("Analysing the room · detecting wall surfaces…");
    const transformers = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2");
    const modelImage = await transformers.RawImage.fromCanvas(beforeCanvas);
    const results = await segmenter(modelImage);
    const wallResult = results.find(item => String(item.label).toLowerCase() === "wall");
    if (!wallResult || !wallResult.mask || !wallResult.mask.data) {
      throw new Error("The room model did not identify a wall surface");
    }
    wallLabels = {
      data: wallResult.mask.data,
      width: wallResult.mask.width,
      height: wallResult.mask.height,
      channels: wallResult.mask.channels || 1
    };
    return wallLabels;
  }

  function connectedWallAt(point, labels) {
    const width = labels.width, height = labels.height;
    const count = width * height;
    const channels = labels.channels;
    const binary = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      binary[i] = labels.data[i * channels] >= 128 ? 1 : 0;
    }

    const sx = Math.max(0, Math.min(width - 1, Math.round(point.x / canvas.width * (width - 1))));
    const sy = Math.max(0, Math.min(height - 1, Math.round(point.y / canvas.height * (height - 1))));
    let seed = sy * width + sx;
    if (!binary[seed]) {
      const maxRadius = Math.max(8, Math.round(Math.min(width, height) * 0.075));
      let bestDistance = Infinity;
      let bestSeed = -1;
      for (let dy = -maxRadius; dy <= maxRadius; dy++) {
        const y = sy + dy;
        if (y < 0 || y >= height) continue;
        for (let dx = -maxRadius; dx <= maxRadius; dx++) {
          const x = sx + dx;
          if (x < 0 || x >= width) continue;
          const distance = dx * dx + dy * dy;
          if (distance < bestDistance && binary[y * width + x]) {
            bestDistance = distance;
            bestSeed = y * width + x;
          }
        }
      }
      if (bestSeed < 0) throw new Error("Tap closer to the centre of the wall");
      seed = bestSeed;
    }

    const visited = new Uint8Array(count);
    const queue = new Int32Array(count);
    let head = 0, tail = 0;
    queue[tail++] = seed;
    visited[seed] = 1;
    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = (index / width) | 0;
      if (x > 0) {
        const n = index - 1;
        if (binary[n] && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
      }
      if (x + 1 < width) {
        const n = index + 1;
        if (binary[n] && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
      }
      if (y > 0) {
        const n = index - width;
        if (binary[n] && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
      }
      if (y + 1 < height) {
        const n = index + width;
        if (binary[n] && !visited[n]) { visited[n] = 1; queue[tail++] = n; }
      }
    }

    const component = document.createElement("canvas");
    component.width = width;
    component.height = height;
    const componentCtx = component.getContext("2d");
    const imageData = componentCtx.createImageData(width, height);
    for (let i = 0; i < count; i++) {
      if (visited[i]) {
        const offset = i * 4;
        imageData.data[offset] = 255;
        imageData.data[offset + 1] = 255;
        imageData.data[offset + 2] = 255;
        imageData.data[offset + 3] = 255;
      }
    }
    componentCtx.putImageData(imageData, 0, 0);
    return component;
  }

  async function smartSelectAt(point) {
    if (!photo) return;
    try {
      const labels = await getWallLabels();
      const component = connectedWallAt(point, labels);
      maskCtx.globalCompositeOperation = "lighter";
      maskCtx.drawImage(component, 0, 0, mask.width, mask.height);
      maskCtx.globalCompositeOperation = "source-over";
      previewDirty = true;
      render();
      setStatus("Wall selected · tap another wall to add it, or use Erase to refine");
    } catch (error) {
      console.error("USHA PAINTS wall detection failed:", error);
      setStatus(error && error.message ? error.message : "Wall detection could not start. Use Brush to mark the wall manually.");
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
    undoStack = []; redoStack = []; variations = []; wallLabels = null; 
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
    
    previewDirty=false; render();
  });
  document.getElementById("visualiser-reset").addEventListener("click", () => {
    if(!photo)return;
    maskCtx.clearRect(0,0,mask.width,mask.height);
    activeColour="#F2E8D5";
    document.querySelectorAll(".shade-choice").forEach(b=>b.classList.toggle("selected",b.dataset.colour===activeColour));
    opacity.value=65; opacityValue.textContent="65%";
    undoStack=[]; redoStack=[]; variations=[];  variationList.replaceChildren();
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