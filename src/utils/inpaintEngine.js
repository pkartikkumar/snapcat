import * as ort from 'onnxruntime-web';

const INPAINT_MODEL_URL =
  'https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx';

let cachedSessionPromise = null;

async function getLaMaWasmSession() {
  if (!cachedSessionPromise) {
    cachedSessionPromise = ort.InferenceSession.create(INPAINT_MODEL_URL, {
      // Force WASM because LaMa's Fast Fourier Convolution (FFC) layers fail on WebGPU Add kernels
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    }).catch((err) => {
      cachedSessionPromise = null;
      throw err;
    });
  }
  return cachedSessionPromise;
}

export async function runInpainting(imageCanvas, maskCanvas) {
  const session = await getLaMaWasmSession();
  const size = 512;

  const tmpImg = document.createElement('canvas');
  const tmpMask = document.createElement('canvas');
  tmpImg.width = tmpMask.width = size;
  tmpImg.height = tmpMask.height = size;

  const imgCtx = tmpImg.getContext('2d');
  const maskCtx = tmpMask.getContext('2d');
  imgCtx.drawImage(imageCanvas, 0, 0, size, size);
  maskCtx.drawImage(maskCanvas, 0, 0, size, size);

  const imgPixels = imgCtx.getImageData(0, 0, size, size).data;
  const maskPixels = maskCtx.getImageData(0, 0, size, size).data;

  const imgTensorData = new Float32Array(3 * size * size);
  const maskTensorData = new Float32Array(1 * size * size);

  for (let i = 0; i < size * size; i++) {
    const isMasked = maskPixels[i * 4 + 3] > 20 ? 1.0 : 0.0;
    maskTensorData[i] = isMasked;

    // Zero out masked pixels in the input image so LaMa doesn't copy the erased object back
    const keep = 1.0 - isMasked;
    imgTensorData[i] = (imgPixels[i * 4] / 255.0) * keep;
    imgTensorData[size * size + i] = (imgPixels[i * 4 + 1] / 255.0) * keep;
    imgTensorData[2 * size * size + i] = (imgPixels[i * 4 + 2] / 255.0) * keep;
  }

  const results = await session.run({
    image: new ort.Tensor('float32', imgTensorData, [1, 3, size, size]),
    mask: new ort.Tensor('float32', maskTensorData, [1, 1, size, size]),
  });

  const outData = results[session.outputNames[0]].data;
  const outImgData = imgCtx.createImageData(size, size);

  // Detect whether model outputs [0, 1] or [0, 255] across the tensor
  let maxVal = 0;
  for (let i = 0; i < 1000 && i < outData.length; i++) {
    if (outData[i] > maxVal) maxVal = outData[i];
  }
  const scale = maxVal <= 1.5 ? 255 : 1;

  for (let i = 0; i < size * size; i++) {
    outImgData.data[i * 4] = Math.min(255, Math.max(0, outData[i] * scale));
    outImgData.data[i * 4 + 1] = Math.min(255, Math.max(0, outData[size * size + i] * scale));
    outImgData.data[i * 4 + 2] = Math.min(255, Math.max(0, outData[2 * size * size + i] * scale));
    outImgData.data[i * 4 + 3] = 255;
  }

  imgCtx.putImageData(outImgData, 0, 0);

  // Build a solid 100%-opaque alpha mask (since brush stroke uses 0.75 visual opacity)
  const solidMaskCanvas = document.createElement('canvas');
  solidMaskCanvas.width = imageCanvas.width;
  solidMaskCanvas.height = imageCanvas.height;
  const smCtx = solidMaskCanvas.getContext('2d');
  smCtx.drawImage(maskCanvas, 0, 0);
  const smData = smCtx.getImageData(0, 0, solidMaskCanvas.width, solidMaskCanvas.height);
  for (let i = 0; i < smData.data.length; i += 4) {
    smData.data[i + 3] = smData.data[i + 3] > 20 ? 255 : 0;
  }
  smCtx.putImageData(smData, 0, 0);

  // Composite inpainted region cleanly over original high-res photo
  const maskOverlay = document.createElement('canvas');
  maskOverlay.width = imageCanvas.width;
  maskOverlay.height = imageCanvas.height;
  const moCtx = maskOverlay.getContext('2d');
  moCtx.drawImage(tmpImg, 0, 0, imageCanvas.width, imageCanvas.height);
  moCtx.globalCompositeOperation = 'destination-in';
  moCtx.drawImage(solidMaskCanvas, 0, 0);

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = imageCanvas.width;
  finalCanvas.height = imageCanvas.height;
  const finalCtx = finalCanvas.getContext('2d');
  finalCtx.drawImage(imageCanvas, 0, 0);
  finalCtx.drawImage(maskOverlay, 0, 0);

  return finalCanvas;
}