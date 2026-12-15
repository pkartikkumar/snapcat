import React, { useState, useRef, useEffect, useCallback } from 'react';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Helper: trigger a reliable browser download even after async encoding
function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// Convert rational float to [numerator, denominator] pair for ISO 21496-1 binary APP2
function toRational(val, scale = 1000000) {
  const num = Math.round(val * scale);
  return [num, scale];
}

// Build ISO/TS 21496-1 APP2 payload (with URN prefix) for Gain Map JPEG
function buildIso21496GainMapApp2({
  gainMapMinLog2 = 0.0,
  gainMapMaxLog2 = 2.0,
  gamma = 1.0,
  offsetSdr = 0.015625, // 1/64 standard Ultra HDR offset
  offsetHdr = 0.015625,
  hdrCapacityMinLog2 = 0.0,
  hdrCapacityMaxLog2 = 2.0,
}) {
  const urn = 'urn:iso:std:iso:ts:21496:-1\0'; // 28 bytes
  const bodyLen = 89;
  const segmentLen = 2 + bodyLen; // includes 2-byte length field
  const out = new Uint8Array(2 + segmentLen);
  const view = new DataView(out.buffer);

  out[0] = 0xff;
  out[1] = 0xe2; // APP2
  view.setUint16(2, segmentLen, false);

  let offset = 4;
  for (let i = 0; i < urn.length; i++) {
    out[offset++] = urn.charCodeAt(i);
  }

  view.setUint16(offset, 0, false); // min_version
  offset += 2;
  view.setUint16(offset, 0, false); // writer_version
  offset += 2;
  out[offset++] = 0x40; // single-channel (bit 7 = 0), use_base_colour_space (bit 6 = 1)

  const [baseCapN, baseCapD] = toRational(hdrCapacityMinLog2);
  const [altCapN, altCapD] = toRational(hdrCapacityMaxLog2);
  view.setUint32(offset, baseCapN >>> 0, false);
  offset += 4;
  view.setUint32(offset, baseCapD >>> 0, false);
  offset += 4;
  view.setUint32(offset, altCapN >>> 0, false);
  offset += 4;
  view.setUint32(offset, altCapD >>> 0, false);
  offset += 4;

  const [minN, minD] = toRational(gainMapMinLog2);
  const [maxN, maxD] = toRational(gainMapMaxLog2);
  const [gamN, gamD] = toRational(gamma);
  const [sdrOffN, sdrOffD] = toRational(offsetSdr);
  const [hdrOffN, hdrOffD] = toRational(offsetHdr);

  // Signed numerator + unsigned denominator pairs
  view.setInt32(offset, minN, false);
  offset += 4;
  view.setUint32(offset, minD >>> 0, false);
  offset += 4;

  view.setInt32(offset, maxN, false);
  offset += 4;
  view.setUint32(offset, maxD >>> 0, false);
  offset += 4;

  view.setUint32(offset, gamN >>> 0, false);
  offset += 4;
  view.setUint32(offset, gamD >>> 0, false);
  offset += 4;

  view.setInt32(offset, sdrOffN, false);
  offset += 4;
  view.setUint32(offset, sdrOffD >>> 0, false);
  offset += 4;

  view.setInt32(offset, hdrOffN, false);
  offset += 4;
  view.setUint32(offset, hdrOffD >>> 0, false);
  offset += 4;

  return out;
}

// Build minimal ISO 21496-1 version-only APP2 marker for Primary JPEG
function buildIso21496PrimaryApp2() {
  const urn = 'urn:iso:std:iso:ts:21496:-1\0'; // 28 bytes
  const bodyLen = 28 + 4; // URN + min_version(u16) + writer_version(u16)
  const segmentLen = 2 + bodyLen;
  const out = new Uint8Array(2 + segmentLen);
  const view = new DataView(out.buffer);
  out[0] = 0xff;
  out[1] = 0xe2;
  view.setUint16(2, segmentLen, false);
  for (let i = 0; i < urn.length; i++) {
    out[4 + i] = urn.charCodeAt(i);
  }
  view.setUint16(32, 0, false);
  view.setUint16(34, 0, false);
  return out;
}

// Build XMP APP1 segment helper
function buildXmpApp1Segment(xmpXmlString) {
  const header = 'http://ns.adobe.com/xap/1.0/\0'; // 29 bytes
  const encoder = new TextEncoder();
  const xmlBytes = encoder.encode(xmpXmlString);
  const bodyLen = header.length + xmlBytes.length;
  const segmentLen = 2 + bodyLen;

  const out = new Uint8Array(2 + segmentLen);
  const view = new DataView(out.buffer);
  out[0] = 0xff;
  out[1] = 0xe1; // APP1
  view.setUint16(2, segmentLen, false);

  for (let i = 0; i < header.length; i++) {
    out[4 + i] = header.charCodeAt(i);
  }
  out.set(xmlBytes, 4 + header.length);
  return out;
}

// Build Multi-Picture Format (MPF) APP2 segment indexing Primary + GainMap JPEGs
function buildMpfApp2Segment(primaryTotalSize, gainMapTotalSize, mpfOffsetFromSof) {
  // MPF payload: "MPF\0" (4 bytes) + TIFF header (8 bytes) + IFD0 (42 bytes) + 2 MPEntries (32 bytes) = 86 bytes
  const payloadLen = 86;
  const segmentLen = 2 + payloadLen;
  const out = new Uint8Array(2 + segmentLen);
  const view = new DataView(out.buffer);

  out[0] = 0xff;
  out[1] = 0xe2;
  view.setUint16(2, segmentLen, false);

  // "MPF\0"
  out[4] = 0x4d;
  out[5] = 0x50;
  out[6] = 0x46;
  out[7] = 0x00;

  const tiffBase = 8;
  // Big-endian TIFF header "MM\x00\x2A" + IFD0 offset (8)
  out[tiffBase] = 0x4d;
  out[tiffBase + 1] = 0x4d;
  view.setUint16(tiffBase + 2, 0x002a, false);
  view.setUint32(tiffBase + 4, 8, false);

  const ifdPos = tiffBase + 8;
  view.setUint16(ifdPos, 3, false); // 3 tags

  // Tag 1: MPFVersion (0xB000), UNDEFINED (7), count 4, value "0100"
  view.setUint16(ifdPos + 2, 0xb000, false);
  view.setUint16(ifdPos + 4, 7, false);
  view.setUint32(ifdPos + 6, 4, false);
  out[ifdPos + 10] = 0x30;
  out[ifdPos + 11] = 0x31;
  out[ifdPos + 12] = 0x30;
  out[ifdPos + 13] = 0x30;

  // Tag 2: NumberOfImages (0xB001), LONG (4), count 1, value 2
  view.setUint16(ifdPos + 14, 0xb001, false);
  view.setUint16(ifdPos + 16, 4, false);
  view.setUint32(ifdPos + 18, 1, false);
  view.setUint32(ifdPos + 22, 2, false);

  // Tag 3: MPEntry (0xB002), UNDEFINED (7), count 32, offset 50 (relative to tiffBase)
  view.setUint16(ifdPos + 26, 0xb002, false);
  view.setUint16(ifdPos + 28, 7, false);
  view.setUint32(ifdPos + 30, 32, false);
  view.setUint32(ifdPos + 34, 50, false);

  // Next IFD = 0
  view.setUint32(ifdPos + 38, 0, false);

  // MPEntry 1 (Primary Image): attr=0x030000 (Baseline MP Primary), size=primaryTotalSize, offset=0
  const entriesPos = tiffBase + 50;
  view.setUint32(entriesPos, 0x030000, false);
  view.setUint32(entriesPos + 4, primaryTotalSize, false);
  view.setUint32(entriesPos + 8, 0, false);
  view.setUint16(entriesPos + 12, 0, false);
  view.setUint16(entriesPos + 14, 0, false);

  // MPEntry 2 (GainMap Image): attr=0x000000, size=gainMapTotalSize, offset relative to TIFF header
  const gainMapOffsetRelTiff = primaryTotalSize - mpfOffsetFromSof;
  view.setUint32(entriesPos + 16, 0x000000, false);
  view.setUint32(entriesPos + 20, gainMapTotalSize, false);
  view.setUint32(entriesPos + 24, gainMapOffsetRelTiff, false);
  view.setUint16(entriesPos + 28, 0, false);
  view.setUint16(entriesPos + 30, 0, false);

  return out;
}

// Assemble a genuine dual-standard Ultra HDR + ISO 21496-1 JPEG container
async function encodeUltraHdrJpeg({
  sdrCanvas,
  gainMapCanvas,
  maxBoostStops = 2.2,
  gamma = 1.0,
  jpegQuality = 0.92,
}) {
  const sdrBlob = await new Promise((res) => sdrCanvas.toBlob(res, 'image/jpeg', jpegQuality));
  const gmBlob = await new Promise((res) => gainMapCanvas.toBlob(res, 'image/jpeg', 0.88));

  const sdrRaw = new Uint8Array(await sdrBlob.arrayBuffer());
  const gmRaw = new Uint8Array(await gmBlob.arrayBuffer());

  // 1. Prepare GainMap JPEG with both hdrgm XMP (APP1) and ISO 21496-1 binary (APP2)
  const gmXmp = `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/"
    hdrgm:Version="1.0"
    hdrgm:GainMapMin="0.0"
    hdrgm:GainMapMax="${maxBoostStops.toFixed(4)}"
    hdrgm:Gamma="${gamma.toFixed(4)}"
    hdrgm:OffsetSDR="0.015625"
    hdrgm:OffsetHDR="0.015625"
    hdrgm:HDRCapacityMin="0.0"
    hdrgm:HDRCapacityMax="${maxBoostStops.toFixed(4)}"
    hdrgm:BaseRenditionIsHDR="False"/>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

  const gmApp1 = buildXmpApp1Segment(gmXmp);
  const gmApp2Iso = buildIso21496GainMapApp2({
    gainMapMinLog2: 0.0,
    gainMapMaxLog2: maxBoostStops,
    gamma,
    hdrCapacityMinLog2: 0.0,
    hdrCapacityMaxLog2: maxBoostStops,
  });

  // Splice APP1 + APP2 right after GainMap SOI (0xFF 0xD8)
  const gmFinal = new Uint8Array(2 + gmApp1.length + gmApp2Iso.length + (gmRaw.length - 2));
  gmFinal.set(gmRaw.subarray(0, 2), 0);
  gmFinal.set(gmApp1, 2);
  gmFinal.set(gmApp2Iso, 2 + gmApp1.length);
  gmFinal.set(gmRaw.subarray(2), 2 + gmApp1.length + gmApp2Iso.length);

  // 2. Prepare Primary SDR JPEG with GContainer XMP (APP1), ISO 21496-1 APP2, and MPF APP2
  const primaryXmp = `<?xpacket begin="\ufeff" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/"
    xmlns:Container="http://ns.google.com/photos/1.0/container/"
    xmlns:Item="http://ns.google.com/photos/1.0/container/item/"
    hdrgm:Version="1.0">
   <Container:Directory>
    <rdf:Seq>
     <rdf:li rdf:parseType="Resource">
      <Container:Item Item:Semantic="Primary" Item:Mime="image/jpeg"/>
     </rdf:li>
     <rdf:li rdf:parseType="Resource">
      <Container:Item Item:Semantic="GainMap" Item:Mime="image/jpeg" Item:Length="${gmFinal.length}"/>
     </rdf:li>
    </rdf:Seq>
   </Container:Directory>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

  const priApp1 = buildXmpApp1Segment(primaryXmp);
  const priApp2Iso = buildIso21496PrimaryApp2();

  // Compute exact MPF offsets before assembling final Primary JPEG
  const mpfPlaceholder = buildMpfApp2Segment(0, 0, 0);
  const primaryTotalSize =
    2 + priApp1.length + priApp2Iso.length + mpfPlaceholder.length + (sdrRaw.length - 2);
  // TIFF header inside MPF begins 8 bytes after MPF segment start (FF E2 + len(2) + "MPF\0"(4))
  const mpfTiffStartOffset = 2 + priApp1.length + priApp2Iso.length + 8;
  const priApp2Mpf = buildMpfApp2Segment(primaryTotalSize, gmFinal.length, mpfTiffStartOffset);

  const combined = new Uint8Array(primaryTotalSize + gmFinal.length);
  let pos = 0;
  combined.set(sdrRaw.subarray(0, 2), pos);
  pos += 2;
  combined.set(priApp1, pos);
  pos += priApp1.length;
  combined.set(priApp2Iso, pos);
  pos += priApp2Iso.length;
  combined.set(priApp2Mpf, pos);
  pos += priApp2Mpf.length;
  combined.set(sdrRaw.subarray(2), pos);
  pos += sdrRaw.length - 2;
  combined.set(gmFinal, pos);

  return new Blob([combined], { type: 'image/jpeg' });
}

// Parse & strip an incoming Ultra HDR / Gain-Map JPEG for the HDR Dimmer / Stripper mode
function inspectUltraHdrBytes(uint8) {
  let secondSoiOffset = -1;
  // Scan after byte 2 for a secondary JPEG SOI marker (0xFF 0xD8 0xFF)
  for (let i = 4; i < uint8.length - 3; i++) {
    if (uint8[i] === 0xff && uint8[i + 1] === 0xd8 && uint8[i + 2] === 0xff) {
      secondSoiOffset = i;
      break;
    }
  }

  const asciiChunk = new TextDecoder('latin1').decode(
    uint8.subarray(0, Math.min(uint8.length, 65536))
  );
  const hasIsoUrn = asciiChunk.includes('urn:iso:std:iso:ts:21496:-1');
  const hasHdrgmXmp = asciiChunk.includes('ns.adobe.com/hdr-gain-map/1.0/');

  // Extract GainMapMax if present in XMP
  let detectedMaxBoost = null;
  const fullTailText =
    secondSoiOffset > 0
      ? new TextDecoder('latin1').decode(
          uint8.subarray(secondSoiOffset, Math.min(uint8.length, secondSoiOffset + 16384))
        )
      : asciiChunk;
  const maxMatch = fullTailText.match(/hdrgm:GainMapMax="([^"]+)"/);
  if (maxMatch) {
    detectedMaxBoost = parseFloat(maxMatch[1]);
  }

  return {
    isGainMapHdr: secondSoiOffset > 0 || hasIsoUrn || hasHdrgmXmp,
    hasIso21496: hasIsoUrn,
    hasUltraHdrXmp: hasHdrgmXmp,
    secondSoiOffset,
    detectedMaxBoost,
    gainMapBytes: secondSoiOffset > 0 ? uint8.subarray(secondSoiOffset) : null,
  };
}

// WebGPU WGSL Shader that renders SDR base * exp2(gain * maxBoostStops) in extended HDR float16
const WEBGPU_HDR_WGSL = `
struct Uniforms {
  maxBoostStops : f32,
  splitRatio : f32,
  showHeatMap : f32,
  pad : f32,
};

@group(0) @binding(0) var samp : sampler;
@group(0) @binding(1) var sdrTex : texture_2d<f32>;
@group(0) @binding(2) var gainTex : texture_2d<f32>;
@group(0) @binding(3) var<uniform> uni : Uniforms;

struct VSOut {
  @builtin(position) pos : vec4<f32>,
  @location(0) uv : vec2<f32>,
};

@vertex
fn vsMain(@builtin(vertex_index) vid : u32) -> VSOut {
  var pos = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0), vec2<f32>( 1.0, -1.0), vec2<f32>(-1.0,  1.0),
    vec2<f32>(-1.0,  1.0), vec2<f32>( 1.0, -1.0), vec2<f32>( 1.0,  1.0)
  );
  var uv = array<vec2<f32>, 6>(
    vec2<f32>(0.0, 1.0), vec2<f32>(1.0, 1.0), vec2<f32>(0.0, 0.0),
    vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 1.0), vec2<f32>(1.0, 0.0)
  );
  var out : VSOut;
  out.pos = vec4<f32>(pos[vid], 0.0, 1.0);
  out.uv = uv[vid];
  return out;
}

fn srgbToLinear(c : vec3<f32>) -> vec3<f32> {
  let lo = c / 12.92;
  let hi = pow((c + 0.055) / 1.055, vec3<f32>(2.4));
  return select(hi, lo, c <= vec3<f32>(0.04045));
}

fn linearToSrgb(c : vec3<f32>) -> vec3<f32> {
  let lo = c * 12.92;
  let hi = 1.055 * pow(max(c, vec3<f32>(0.0)), vec3<f32>(1.0 / 2.4)) - 0.055;
  return select(hi, lo, c <= vec3<f32>(0.0031308));
}

@fragment
fn fsMain(in : VSOut) -> @location(0) vec4<f32> {
  let sdrSample = textureSample(sdrTex, samp, in.uv).rgb;
  let gainVal = textureSample(gainTex, samp, in.uv).r;

  if (uni.showHeatMap > 0.5) {
    let glow = vec3<f32>(gainVal * 1.4, gainVal * 0.45, 0.1 + gainVal * 0.8);
    return vec4<f32>(mix(sdrSample * 0.45, glow, clamp(gainVal * 1.2, 0.0, 0.92)), 1.0);
  }

  // Left of split line = pure SDR; Right of split line = Extended HDR boost (> 1.0)
  if (in.uv.x < uni.splitRatio) {
    return vec4<f32>(sdrSample, 1.0);
  }

  let linSdr = srgbToLinear(sdrSample);
  let boost = exp2(gainVal * uni.maxBoostStops);
  let linHdr = linSdr * boost;
  // Extended-range sRGB preserves values > 1.0 on rgba16float HDR swapchains
  let outExtended = linearToSrgb(linHdr);
  return vec4<f32>(outExtended, 1.0);
}
`;

export default function UltraHdrGlowTool() {
  const [mode, setMode] = useState('glow'); // 'glow' | 'stripper'

  // Glow Studio State
  const [imageObj, setImageObj] = useState(null);
  const [baseName, setBaseName] = useState('ultra-hdr-photo');
  const [brushMode, setBrushMode] = useState('boost'); // 'boost' | 'erase'
  const [brushSize, setBrushSize] = useState(48);
  const [brushIntensity, setBrushIntensity] = useState(0.75);
  const [maxBoostStops, setMaxBoostStops] = useState(2.3); // ~4.9x peak HDR luminance
  const [autoThreshold, setAutoThreshold] = useState(205);
  const [splitSliderPct, setSplitSliderPct] = useState(0); // 0 = full HDR, 50 = split comparison
  const [showGainOverlay, setShowGainOverlay] = useState(false);

  // Hardware & WebGPU Capability Status
  const [displayHdrSupported, setDisplayHdrSupported] = useState(false);
  const [webGpuReady, setWebGpuReady] = useState(false);
  const [exporting, setExporting] = useState(false);

  // HDR Dimmer / Stripper State
  const [stripInfo, setStripInfo] = useState(null);
  const [strippedSdrBlob, setStrippedSdrBlob] = useState(null);
  const [strippedSdrUrl, setStrippedSdrUrl] = useState('');
  const [extractedGmUrl, setExtractedGmUrl] = useState('');
  const [dimExposure, setDimExposure] = useState(100);

  const sdrCanvasRef = useRef(null);
  const gainCanvasRef = useRef(null);
  const webGpuCanvasRef = useRef(null);
  const fallback2dCanvasRef = useRef(null);
  const gpuStateRef = useRef(null);
  const isPaintingRef = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia && window.matchMedia('(dynamic-range: high)');
    setDisplayHdrSupported(Boolean(mq && mq.matches));
  }, []);

  // Initialize WebGPU HDR Extended-Range Pipeline when an image is loaded
  const initWebGpuPipeline = useCallback(async (width, height) => {
    if (!navigator.gpu || !webGpuCanvasRef.current) {
      setWebGpuReady(false);
      return;
    }
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) {
        setWebGpuReady(false);
        return;
      }
      const device = await adapter.requestDevice();
      const canvas = webGpuCanvasRef.current;
      canvas.width = width;
      canvas.height = height;

      const context = canvas.getContext('webgpu');
      context.configure({
        device,
        format: 'rgba16float',
        toneMapping: { mode: 'extended' },
        alphaMode: 'opaque',
      });

      const shaderModule = device.createShaderModule({ code: WEBGPU_HDR_WGSL });
      const pipeline = device.createRenderPipeline({
        layout: 'auto',
        vertex: { module: shaderModule, entryPoint: 'vsMain' },
        fragment: {
          module: shaderModule,
          entryPoint: 'fsMain',
          targets: [{ format: 'rgba16float' }],
        },
        primitive: { topology: 'triangle-list' },
      });

      const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
      const sdrTex = device.createTexture({
        size: [width, height],
        format: 'rgba8unorm',
        usage:
          GPUTextureUsage.TEXTURE_BINDING |
          GPUTextureUsage.COPY_DST |
          GPUTextureUsage.RENDER_ATTACHMENT,
      });
      const gainTex = device.createTexture({
        size: [width, height],
        format: 'rgba8unorm',
        usage:
          GPUTextureUsage.TEXTURE_BINDING |
          GPUTextureUsage.COPY_DST |
          GPUTextureUsage.RENDER_ATTACHMENT,
      });

      const uniformBuffer = device.createBuffer({
        size: 16,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      });

      const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: sampler },
          { binding: 1, resource: sdrTex.createView() },
          { binding: 2, resource: gainTex.createView() },
          { binding: 3, resource: { buffer: uniformBuffer } },
        ],
      });

      gpuStateRef.current = {
        device,
        context,
        pipeline,
        sdrTex,
        gainTex,
        uniformBuffer,
        bindGroup,
        width,
        height,
      };
      setWebGpuReady(true);
    } catch (err) {
      console.warn('WebGPU HDR init fallback to 2D preview:', err);
      setWebGpuReady(false);
    }
  }, []);

  // Render frame onto either WebGPU Extended HDR swapchain or 2D Simulator Canvas
  const renderLiveViewport = useCallback(() => {
    const sdr = sdrCanvasRef.current;
    const gain = gainCanvasRef.current;
    if (!sdr || !gain) return;

    const gpu = gpuStateRef.current;
    if (gpu && webGpuReady) {
      const { device, context, pipeline, sdrTex, gainTex, uniformBuffer, bindGroup, width, height } =
        gpu;

      device.queue.copyExternalImageToTexture({ source: sdr }, { texture: sdrTex }, [width, height]);
      device.queue.copyExternalImageToTexture({ source: gain }, { texture: gainTex }, [width, height]);

      const uniforms = new Float32Array([
        maxBoostStops,
        splitSliderPct / 100,
        showGainOverlay ? 1.0 : 0.0,
        0.0,
      ]);
      device.queue.writeBuffer(uniformBuffer, 0, uniforms);

      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            loadOp: 'clear',
            clearValue: { r: 0, g: 0, b: 0, a: 1 },
            storeOp: 'store',
          },
        ],
      });
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, bindGroup);
      pass.draw(6);
      pass.end();
      device.queue.submit([encoder.finish()]);
      return;
    }

    // 2D Canvas Simulator (works on all SDR & non-WebGPU browsers)
    const fb = fallback2dCanvasRef.current;
    if (!fb) return;
    fb.width = sdr.width;
    fb.height = sdr.height;
    const ctx = fb.getContext('2d');
    ctx.drawImage(sdr, 0, 0);

    if (showGainOverlay) {
      // High-visibility thermal heatmap of the painted gain map
      const w = fb.width;
      const h = fb.height;
      const gData = gain.getContext('2d').getImageData(0, 0, w, h).data;
      const heatImg = ctx.createImageData(w, h);
      const out = heatImg.data;

      for (let i = 0; i < gData.length; i += 4) {
        const val = gData[i]; // 0..255
        if (val > 4) {
          out[i] = Math.min(255, Math.round(val * 1.3));
          out[i + 1] = Math.min(255, Math.round(val * 0.45));
          out[i + 2] = Math.min(255, Math.round(60 + val * 0.75));
          out[i + 3] = Math.min(220, Math.round(val * 0.85));
        }
      }
      const tmp = document.createElement('canvas');
      tmp.width = w;
      tmp.height = h;
      tmp.getContext('2d').putImageData(heatImg, 0, 0);
      ctx.drawImage(tmp, 0, 0);
    } else {
      // Simulate HDR luminance boost past split line
      const splitX = Math.round((splitSliderPct / 100) * fb.width);
      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, 0, fb.width - splitX, fb.height);
      ctx.clip();

      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(0.95, 0.25 + maxBoostStops / 3.5);
      ctx.drawImage(gain, 0, 0);

      if (maxBoostStops > 1.5) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = Math.min(0.65, (maxBoostStops - 1.2) / 3.2);
        ctx.drawImage(gain, 0, 0);
      }
      ctx.restore();

      if (splitSliderPct > 0 && splitSliderPct < 100) {
        ctx.save();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = Math.max(2, Math.round(fb.width / 400));
        ctx.beginPath();
        ctx.moveTo(splitX, 0);
        ctx.lineTo(splitX, fb.height);
        ctx.stroke();
        ctx.restore();
      }
    }
  }, [webGpuReady, maxBoostStops, splitSliderPct, showGainOverlay]);

  useEffect(() => {
    renderLiveViewport();
  }, [renderLiveViewport]);

  // Auto-detect bright highlights (neon lights, fireworks, headlights, specular glints) into Gain Map
  const autoDetectHighlights = useCallback(
    (threshVal) => {
      const sdr = sdrCanvasRef.current;
      const gain = gainCanvasRef.current;
      if (!sdr || !gain) return;

      const w = sdr.width;
      const h = sdr.height;
      const sData = sdr.getContext('2d').getImageData(0, 0, w, h).data;
      const gCtx = gain.getContext('2d');
      const gImg = gCtx.createImageData(w, h);
      const gData = gImg.data;

      const range = Math.max(10, 255 - threshVal);
      for (let i = 0; i < w * h; i++) {
        const p = i * 4;
        const peak = Math.max(sData[p], sData[p + 1], sData[p + 2]);
        const lum = 0.299 * sData[p] + 0.587 * sData[p + 1] + 0.114 * sData[p + 2];
        const energy = peak * 0.65 + lum * 0.35;

        let boostByte = 0;
        if (energy > threshVal) {
          const norm = Math.min(1, (energy - threshVal) / range);
          boostByte = Math.round(Math.pow(norm, 1.3) * 255);
        }
        gData[p] = boostByte;
        gData[p + 1] = boostByte;
        gData[p + 2] = boostByte;
        gData[p + 3] = 255;
      }

      // Soft Gaussian-like blur so gain map transitions smoothly without banding
      const temp = document.createElement('canvas');
      temp.width = w;
      temp.height = h;
      temp.getContext('2d').putImageData(gImg, 0, 0);

      gCtx.fillStyle = '#000000';
      gCtx.fillRect(0, 0, w, h);
      gCtx.save();
      gCtx.filter = 'blur(6px)';
      gCtx.drawImage(temp, 0, 0);
      gCtx.restore();

      renderLiveViewport();
    },
    [renderLiveViewport]
  );

  const handleLoadGlowImage = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBaseName(file.name.replace(/\.[^/.]+$/, ''));

    const img = new Image();
    img.onload = async () => {
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(2, Math.round((img.width * scale) / 2) * 2);
      const h = Math.max(2, Math.round((img.height * scale) / 2) * 2);

      const sdr = document.createElement('canvas');
      sdr.width = w;
      sdr.height = h;
      sdr.getContext('2d').drawImage(img, 0, 0, w, h);
      sdrCanvasRef.current = sdr;

      const gain = document.createElement('canvas');
      gain.width = w;
      gain.height = h;
      const gCtx = gain.getContext('2d');
      gCtx.fillStyle = '#000000';
      gCtx.fillRect(0, 0, w, h);
      gainCanvasRef.current = gain;

      setImageObj(img);
      await initWebGpuPipeline(w, h);
      autoDetectHighlights(autoThreshold);
    };
    img.src = URL.createObjectURL(file);
  };

  // Paint HDR Glow or Erase Gain Map with soft radial brush
  const paintGainAtEvent = (e) => {
    const gain = gainCanvasRef.current;
    const activeCanvas = webGpuReady ? webGpuCanvasRef.current : fallback2dCanvasRef.current;
    if (!gain || !activeCanvas) return;

    const rect = activeCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    const x = ((clientX - rect.left) / rect.width) * gain.width;
    const y = ((clientY - rect.top) / rect.height) * gain.height;

    // Scale brush radius relative to natural image resolution so strokes feel consistent
    const resScale = Math.max(1, gain.width / Math.max(1, rect.width));
    const r = Math.max(10, brushSize * resScale);

    const ctx = gain.getContext('2d');
    const grad = ctx.createRadialGradient(x, y, r * 0.12, x, y, r);

    if (brushMode === 'boost') {
      const alpha = Math.min(0.85, Math.max(0.18, brushIntensity * 0.65));
      grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.globalCompositeOperation = 'lighter';
    } else {
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    renderLiveViewport();
  };

  const handleClearGainMap = () => {
    const gain = gainCanvasRef.current;
    if (!gain) return;
    const ctx = gain.getContext('2d');
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, gain.width, gain.height);
    renderLiveViewport();
  };

  const handleExportUltraHdrJpeg = async () => {
    const sdr = sdrCanvasRef.current;
    const gain = gainCanvasRef.current;
    if (!sdr || !gain) return;

    setExporting(true);
    try {
      // Half-res gain map (per Ultra HDR / ISO 21496-1 efficiency recommendation)
      const gmScaled = document.createElement('canvas');
      gmScaled.width = Math.max(2, Math.round(gain.width / 2));
      gmScaled.height = Math.max(2, Math.round(gain.height / 2));
      gmScaled.getContext('2d').drawImage(gain, 0, 0, gmScaled.width, gmScaled.height);

      const blob = await encodeUltraHdrJpeg({
        sdrCanvas: sdr,
        gainMapCanvas: gmScaled,
        maxBoostStops,
        gamma: 1.0,
        jpegQuality: 0.93,
      });

      triggerBlobDownload(blob, `${baseName}-ultrahdr-iso21496.jpg`);
    } catch (err) {
      console.error('Ultra HDR export failed:', err);
      alert(`Export error: ${err?.message || 'Unable to encode Ultra HDR JPEG'}`);
    } finally {
      setExporting(false);
    }
  };

  // Bonus Mode: HDR Dimmer / Stripper handler
  const handleInspectAndStripHdr = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const bytes = new Uint8Array(await file.arrayBuffer());
    const meta = inspectUltraHdrBytes(bytes);

    if (meta.gainMapBytes) {
      const gmBlob = new Blob([meta.gainMapBytes], { type: 'image/jpeg' });
      setExtractedGmUrl(URL.createObjectURL(gmBlob));
    } else {
      setExtractedGmUrl('');
    }

    // Decode SDR base rendition onto clean Canvas and re-encode stripped of all HDR gain-map markers
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      const factor = dimExposure / 100;
      ctx.filter = `brightness(${factor})`;
      ctx.drawImage(img, 0, 0);

      c.toBlob(
        (cleanBlob) => {
          setStrippedSdrBlob(cleanBlob);
          setStrippedSdrUrl(URL.createObjectURL(cleanBlob));
          setStripInfo({
            fileName: file.name,
            originalSize: file.size,
            strippedSize: cleanBlob.size,
            width: img.width,
            height: img.height,
            ...meta,
          });
        },
        'image/jpeg',
        0.92
      );
    };
    img.src = URL.createObjectURL(file);
  };

  return (
    <div className="card border-0 shadow-sm rounded-4 p-4 bg-body">
      {/* Mode Switcher: Ultra HDR Glow Painter vs HDR Dimmer / Stripper */}
      <div className="d-flex flex-wrap align-items-center justify-content-between gap-2 mb-4 pb-3 border-bottom">
        <div className="btn-group" role="group">
          <button
            type="button"
            onClick={() => setMode('glow')}
            className={`btn px-4 fw-semibold ${
              mode === 'glow' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
            }`}
          >
            <i className="bi bi-brightness-high-fill me-2"></i>1. Ultra HDR &ldquo;Glow&rdquo; Painter
          </button>
          <button
            type="button"
            onClick={() => setMode('stripper')}
            className={`btn px-4 fw-semibold ${
              mode === 'stripper' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
            }`}
          >
            <i className="bi bi-brightness-low-fill me-2"></i>2. HDR Dimmer / Gain-Map Stripper
          </button>
        </div>

        <div className="d-flex flex-wrap gap-2">
          <span
            className={`badge ${
              displayHdrSupported ? 'bg-success' : 'bg-secondary'
            } py-2 px-3 rounded-pill`}
          >
            {displayHdrSupported ? '✓ HDR Display Detected' : 'SDR Display (Simulator Active)'}
          </span>
          <span
            className={`badge ${
              webGpuReady ? 'bg-primary' : 'bg-secondary'
            } py-2 px-3 rounded-pill`}
          >
            {webGpuReady ? 'WebGPU float16 Extended' : '2D Gain-Map Preview'}
          </span>
        </div>
      </div>

      {mode === 'glow' ? (
        !imageObj ? (
          <label
            className="border border-2 border-dashed rounded-4 p-5 text-center d-block"
            style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
          >
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="d-none"
              onChange={handleLoadGlowImage}
            />
            <i className="bi bi-sun-fill fs-1 mb-2 d-block" style={{ color: 'var(--primary-orange)' }}></i>
            <h2 className="h5 fw-bold text-body mb-1">
              Upload an SDR Photo to Paint Custom Ultra HDR Glow (ISO 21496-1)
            </h2>
            <p className="text-secondary small mb-0">
              Brush brightness boost onto neon signs, fireworks, headlights, or product highlights—preview on a WebGPU extended-range canvas and export a genuine Ultra HDR JPEG.
            </p>
          </label>
        ) : (
          <div>
            <div className="row g-4 align-items-start">
              {/* Left Column: Live WebGPU HDR / Split Viewport */}
              <div className="col-12 col-lg-7">
                <div className="p-3 rounded-4 bg-body-tertiary border text-center">
                  <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                    <span className="small text-secondary">
                      <i className="bi bi-brush text-warning me-1"></i>
                      Paint directly over lights &amp; highlights to boost HDR luminance
                    </span>

                    <div className="form-check form-switch mb-0">
                      <input
                        className="form-check-input"
                        type="checkbox"
                        id="gainHeatmapSwitch"
                        checked={showGainOverlay}
                        onChange={(e) => setShowGainOverlay(e.target.checked)}
                      />
                      <label className="form-check-label small text-secondary" htmlFor="gainHeatmapSwitch">
                        Gain-Map Heatmap
                      </label>
                    </div>
                  </div>

                  {webGpuReady ? (
                    <canvas
                      ref={webGpuCanvasRef}
                      onMouseDown={(e) => {
                        isPaintingRef.current = true;
                        paintGainAtEvent(e);
                      }}
                      onMouseMove={(e) => {
                        if (isPaintingRef.current) paintGainAtEvent(e);
                      }}
                      onMouseUp={() => {
                        isPaintingRef.current = false;
                      }}
                      onMouseLeave={() => {
                        isPaintingRef.current = false;
                      }}
                      onTouchStart={(e) => {
                        isPaintingRef.current = true;
                        paintGainAtEvent(e);
                      }}
                      onTouchMove={(e) => {
                        if (isPaintingRef.current) paintGainAtEvent(e);
                      }}
                      onTouchEnd={() => {
                        isPaintingRef.current = false;
                      }}
                      className="rounded-3 shadow-sm d-inline-block"
                      style={{
                        maxWidth: '100%',
                        maxHeight: '440px',
                        height: 'auto',
                        cursor: 'crosshair',
                        touchAction: 'none',
                      }}
                    />
                  ) : (
                    <canvas
                      ref={fallback2dCanvasRef}
                      onMouseDown={(e) => {
                        isPaintingRef.current = true;
                        paintGainAtEvent(e);
                      }}
                      onMouseMove={(e) => {
                        if (isPaintingRef.current) paintGainAtEvent(e);
                      }}
                      onMouseUp={() => {
                        isPaintingRef.current = false;
                      }}
                      onMouseLeave={() => {
                        isPaintingRef.current = false;
                      }}
                      onTouchStart={(e) => {
                        isPaintingRef.current = true;
                        paintGainAtEvent(e);
                      }}
                      onTouchMove={(e) => {
                        if (isPaintingRef.current) paintGainAtEvent(e);
                      }}
                      onTouchEnd={() => {
                        isPaintingRef.current = false;
                      }}
                      className="rounded-3 shadow-sm d-inline-block"
                      style={{
                        maxWidth: '100%',
                        maxHeight: '440px',
                        height: 'auto',
                        cursor: 'crosshair',
                        touchAction: 'none',
                      }}
                    />
                  )}

                  {/* SDR vs HDR Split-Screen Slider */}
                  <div className="mt-3 text-start">
                    <label className="form-label small text-secondary mb-1">
                      SDR vs. Ultra HDR Split Curtain:{' '}
                      <strong className="text-body">
                        {splitSliderPct === 0 ? 'Full HDR View' : `${splitSliderPct}% SDR / ${100 - splitSliderPct}% HDR`}
                      </strong>
                    </label>
                    <input
                      type="range"
                      className="form-range"
                      min="0"
                      max="100"
                      value={splitSliderPct}
                      onChange={(e) => setSplitSliderPct(Number(e.target.value))}
                    />
                  </div>
                </div>
              </div>

              {/* Right Column: Glow Brush, Headroom & ISO 21496-1 Export */}
              <div className="col-12 col-lg-5">
                <div className="p-3 rounded-4 bg-body-tertiary border mb-3">
                  <div className="d-flex justify-content-between align-items-center mb-3">
                    <div className="btn-group btn-group-sm">
                      <button
                        type="button"
                        onClick={() => setBrushMode('boost')}
                        className={`btn ${
                          brushMode === 'boost' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
                        }`}
                      >
                        <i className="bi bi-sun me-1"></i>Paint HDR Glow
                      </button>
                      <button
                        type="button"
                        onClick={() => setBrushMode('erase')}
                        className={`btn ${
                          brushMode === 'erase' ? 'btn-snapcat text-white' : 'btn-outline-secondary'
                        }`}
                      >
                        <i className="bi bi-eraser me-1"></i>Erase Glow
                      </button>
                    </div>

                    <button
                      type="button"
                      className="btn btn-sm btn-outline-secondary rounded-pill px-3"
                      onClick={handleClearGainMap}
                    >
                      Clear Map
                    </button>
                  </div>

                  <div className="mb-3">
                    <label className="form-label small text-secondary mb-1">
                      Peak HDR Headroom Boost:{' '}
                      <strong className="text-body">
                        +{maxBoostStops.toFixed(1)} stops ({Math.pow(2, maxBoostStops).toFixed(1)}× SDR White)
                      </strong>
                    </label>
                    <input
                      type="range"
                      className="form-range"
                      min="0.5"
                      max="3.5"
                      step="0.1"
                      value={maxBoostStops}
                      onChange={(e) => setMaxBoostStops(Number(e.target.value))}
                    />
                  </div>

                  <div className="mb-3">
                    <label className="form-label small text-secondary mb-1">
                      Glow Brush Size: <strong className="text-body">{brushSize}px</strong>
                    </label>
                    <input
                      type="range"
                      className="form-range"
                      min="12"
                      max="130"
                      value={brushSize}
                      onChange={(e) => setBrushSize(Number(e.target.value))}
                    />
                  </div>

                  <div className="mb-3">
                    <label className="form-label small text-secondary mb-1">
                      Brush Glow Strength: <strong className="text-body">{Math.round(brushIntensity * 100)}%</strong>
                    </label>
                    <input
                      type="range"
                      className="form-range"
                      min="0.15"
                      max="1"
                      step="0.05"
                      value={brushIntensity}
                      onChange={(e) => setBrushIntensity(Number(e.target.value))}
                    />
                  </div>

                  {/* One-Click Auto-Extract Highlights */}
                  <div className="pt-2 border-top">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <span className="small fw-semibold text-body">Auto-Seed Highlights Threshold</span>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-primary rounded-pill py-0 px-3"
                        onClick={() => autoDetectHighlights(autoThreshold)}
                      >
                        Re-Seed Highlights
                      </button>
                    </div>
                    <input
                      type="range"
                      className="form-range"
                      min="120"
                      max="248"
                      value={autoThreshold}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setAutoThreshold(val);
                        autoDetectHighlights(val);
                      }}
                    />
                  </div>
                </div>

                <div className="d-grid gap-2">
                  <button
                    type="button"
                    className="btn btn-snapcat rounded-pill py-2 fw-semibold"
                    onClick={handleExportUltraHdrJpeg}
                    disabled={exporting}
                  >
                    <i className="bi bi-download me-2"></i>
                    {exporting
                      ? 'Encoding ISO 21496-1 Gain Map...'
                      : 'Download Ultra HDR JPEG (ISO 21496-1 + XMP)'}
                  </button>

                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary rounded-pill"
                    onClick={() => setImageObj(null)}
                  >
                    Choose Another Photo
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      ) : (
        /* Bonus Mode: HDR Dimmer / Gain-Map Stripper */
        <div>
          <label
            className="border border-2 border-dashed rounded-4 p-4 text-center d-block mb-4"
            style={{ cursor: 'pointer', borderColor: 'var(--primary-orange)' }}
          >
            <input
              type="file"
              accept="image/jpeg,image/jpg,image/webp,image/png"
              className="d-none"
              onChange={handleInspectAndStripHdr}
            />
            <i className="bi bi-brightness-low fs-2 mb-1 d-block" style={{ color: 'var(--primary-orange)' }}></i>
            <div className="fw-bold text-body mb-1">
              Drop a Blindingly Bright HDR / iPhone / Pixel Photo to Strip Its Gain Map
            </div>
            <div className="small text-secondary">
              Inspects ISO 21496-1 &amp; Ultra HDR XMP metadata, extracts the hidden gain map, and exports a calm, standard SDR JPEG for blogs &amp; portfolios.
            </div>
          </label>

          {stripInfo && (
            <div className="p-4 rounded-4 bg-body-tertiary border">
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3 pb-3 border-bottom">
                <div>
                  <h3 className="h6 fw-bold text-body mb-1">{stripInfo.fileName}</h3>
                  <div className="d-flex flex-wrap gap-2 small">
                    <span className={`badge ${stripInfo.isGainMapHdr ? 'bg-warning text-dark' : 'bg-secondary'}`}>
                      {stripInfo.isGainMapHdr ? 'HDR Gain-Map Detected' : 'Standard SDR Image'}
                    </span>
                    {stripInfo.hasIso21496 && <span className="badge bg-info text-dark">ISO 21496-1</span>}
                    {stripInfo.hasUltraHdrXmp && <span className="badge bg-primary">Ultra HDR XMP</span>}
                    {stripInfo.detectedMaxBoost !== null && (
                      <span className="badge bg-dark">
                        Peak Boost: +{stripInfo.detectedMaxBoost.toFixed(2)} stops
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    strippedSdrBlob &&
                    triggerBlobDownload(
                      strippedSdrBlob,
                      `${stripInfo.fileName.replace(/\.[^/.]+$/, '')}-sdr-clean.jpg`
                    )
                  }
                  className="btn btn-snapcat rounded-pill px-4 fw-semibold"
                >
                  <i className="bi bi-download me-1"></i>Download Clean SDR JPEG (
                  {formatBytes(stripInfo.strippedSize)})
                </button>
              </div>

              <div className="row g-3 align-items-center">
                <div className={extractedGmUrl ? 'col-12 col-md-6 text-center' : 'col-12 text-center'}>
                  <div className="small fw-semibold text-secondary mb-1">
                    Clean SDR Output ({stripInfo.width}×{stripInfo.height} px)
                  </div>
                  <img
                    src={strippedSdrUrl}
                    alt="Stripped clean SDR output"
                    className="img-fluid rounded-3 border shadow-sm"
                    style={{ maxHeight: '280px' }}
                  />
                </div>

                {extractedGmUrl && (
                  <div className="col-12 col-md-6 text-center">
                    <div className="small fw-semibold text-secondary mb-1">
                      Extracted Hidden Gain-Map Layer (Stripped from Output)
                    </div>
                    <img
                      src={extractedGmUrl}
                      alt="Extracted HDR gain map"
                      className="img-fluid rounded-3 border shadow-sm bg-black"
                      style={{ maxHeight: '280px' }}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}