// Faixa de qualidade testada na busca binária
const MIN_QUALITY = 0.3;
const MAX_QUALITY = 1;
const SEARCH_STEPS = 7;
// Janela do SSIM (em px)
const SSIM_WINDOW = 8;

// Similaridade mínima (SSIM) que a imagem comprimida precisa ter em relação à original
export const LEVELS = {
  lossless: { label: "Sem perda visível", target: 0.99 },
  balanced: { label: "Equilibrado", target: 0.98 },
  max: { label: "Máximo", target: 0.95 },
};

export const FORMATS = {
  auto: { label: "Automático" },
  webp: { label: "WebP", type: "image/webp", ext: "webp" },
  jpeg: { label: "JPEG", type: "image/jpeg", ext: "jpg" },
};

export const EXT_BY_TYPE = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/avif": "avif",
};

// Formatos que podem ter transparência (JPEG não suporta, então é descartado nesses casos)
const ALPHA_TYPES = ["image/png", "image/webp", "image/gif", "image/avif"];

export const formatBytes = (bytes) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
};

export const loadImage = (url) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });

const canvasToBlob = (canvas, type, quality) =>
  new Promise((resolve) => canvas.toBlob(resolve, type, quality));

// Atalhos pro lado maior da imagem final (0 = mantém o original).
// 1600 é o padrão: as fotos do site já são 1600x1200 e as da câmera vêm em 4000x3000.
export const SIZES = [1280, 1600, 1920, 0];
export const DEFAULT_MAX_SIDE = 1600;

// Calcula o tamanho final respeitando o lado maior máximo (0 = mantém o original)
export const getTargetSize = (width, height, maxSide) => {
  const biggest = Math.max(width, height);
  if (!maxSide || biggest <= maxSide) return { width, height };
  const scale = maxSide / biggest;
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
};

const drawToCanvas = (source, width, height, background) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
};

const hasTransparency = (canvas) => {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 255) return true;
  }
  return false;
};

// Luminância da imagem (fundo branco pra imagens transparentes)
export const getLuma = (source, width, height) => {
  const canvas = drawToCanvas(source, width, height, "#ffffff");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const { data } = ctx.getImageData(0, 0, width, height);
  // Uint8 em vez de Float32: 4x menos memória em fotos grandes, sem diferença no SSIM
  const luma = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    luma[p] = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return luma;
};

// SSIM médio em janelas de SSIM_WINDOW x SSIM_WINDOW. 1 = idêntica.
export const getSSIM = (a, b, width, height) => {
  const C1 = (0.01 * 255) ** 2;
  const C2 = (0.03 * 255) ** 2;
  let total = 0;
  let count = 0;

  for (let by = 0; by + SSIM_WINDOW <= height; by += SSIM_WINDOW) {
    for (let bx = 0; bx + SSIM_WINDOW <= width; bx += SSIM_WINDOW) {
      let sumA = 0;
      let sumB = 0;
      let sumAA = 0;
      let sumBB = 0;
      let sumAB = 0;
      for (let y = by; y < by + SSIM_WINDOW; y++) {
        for (let x = bx; x < bx + SSIM_WINDOW; x++) {
          const i = y * width + x;
          const va = a[i];
          const vb = b[i];
          sumA += va;
          sumB += vb;
          sumAA += va * va;
          sumBB += vb * vb;
          sumAB += va * vb;
        }
      }
      const n = SSIM_WINDOW * SSIM_WINDOW;
      const meanA = sumA / n;
      const meanB = sumB / n;
      const varA = sumAA / n - meanA * meanA;
      const varB = sumBB / n - meanB * meanB;
      const cov = sumAB / n - meanA * meanB;
      total +=
        ((2 * meanA * meanB + C1) * (2 * cov + C2)) /
        ((meanA * meanA + meanB * meanB + C1) * (varA + varB + C2));
      count++;
    }
  }
  return count ? total / count : 1;
};

export const scoreBlob = async (blob, reference) => {
  const bitmap = await createImageBitmap(blob);
  const luma = getLuma(bitmap, reference.width, reference.height);
  bitmap.close?.();
  return getSSIM(reference.luma, luma, reference.width, reference.height);
};

// Busca binária pela menor qualidade que ainda fica acima do SSIM alvo
const findBestQuality = async (canvas, type, reference, target) => {
  let lo = MIN_QUALITY;
  let hi = MAX_QUALITY;
  let best = null;

  for (let step = 0; step < SEARCH_STEPS; step++) {
    const quality = Math.round(((lo + hi) / 2) * 100) / 100;
    const blob = await canvasToBlob(canvas, type, quality);
    // Navegador sem suporte ao formato (ex: Safari antigo com WebP) devolve PNG
    if (!blob || blob.type !== type) return null;
    const score = await scoreBlob(blob, reference);
    if (score >= target) {
      best = { blob, quality, score, type };
      hi = quality;
    } else {
      lo = quality;
    }
  }

  if (best) return best;
  const blob = await canvasToBlob(canvas, type, MAX_QUALITY);
  if (!blob || blob.type !== type) return null;
  return {
    blob,
    quality: MAX_QUALITY,
    score: await scoreBlob(blob, reference),
    type,
  };
};

export const compressFile = async (file, { level, format, maxSide }) => {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const size = getTargetSize(img.naturalWidth, img.naturalHeight, maxSide);
    const resized =
      size.width !== img.naturalWidth || size.height !== img.naturalHeight;

    const canvas = drawToCanvas(img, size.width, size.height);
    const alpha = ALPHA_TYPES.includes(file.type) && hasTransparency(canvas);

    // A referência é a imagem já no tamanho final, pra comparar só a perda da compressão.
    // Compara pixel a pixel, na resolução real: reduzir antes de comparar esconde artefatos
    // e o redimensionamento do navegador sozinho já gera diferença do tamanho do alvo.
    const reference = {
      ...size,
      luma: getLuma(canvas, size.width, size.height),
    };

    const types = [];
    if (format === "auto" || format === "webp") types.push("image/webp");
    if ((format === "auto" || format === "jpeg") && !alpha) {
      types.push("image/jpeg");
    }

    const target = LEVELS[level].target;
    const candidates = [];
    for (const type of types) {
      // JPEG não tem transparência, então desenha sobre fundo branco
      const source =
        type === "image/jpeg"
          ? drawToCanvas(img, size.width, size.height, "#ffffff")
          : canvas;
      const result = await findBestQuality(source, type, reference, target);
      if (result) candidates.push(result);
    }

    // Se o original já for menor (e no formato pedido), mantém ele
    const keepsFormat =
      format === "auto" || FORMATS[format].type === file.type;
    if (!resized && keepsFormat) {
      candidates.push({ blob: file, quality: null, score: 1, type: file.type });
    }

    if (candidates.length === 0) {
      throw new Error("Teu navegador não consegue gerar esse formato");
    }

    const best = candidates.reduce((a, b) => (b.blob.size < a.blob.size ? b : a));
    return {
      ...best,
      width: size.width,
      height: size.height,
      alpha,
      unchanged: best.blob === file,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
};
