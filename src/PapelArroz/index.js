import { useEffect, useRef, useState } from "react";

// A4 em mm
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
// Resolução da exportação (300 DPI)
const EXPORT_DPI = 300;
const MM_PER_INCH = 25.4;

const EDITOR_SIZE = 360; // tamanho do canvas do editor (px CSS)
const EDITOR_CIRCLE = 300; // diâmetro do círculo no editor (px CSS)
const PREVIEW_WIDTH = 420; // largura da visualização da folha (px CSS)

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 5;

// Calcula as posições (em mm) de todos os círculos que cabem na folha
const getLayout = (diameter, gap, margin) => {
  const usableW = A4_WIDTH_MM - margin * 2;
  const usableH = A4_HEIGHT_MM - margin * 2;
  if (diameter <= 0 || usableW < diameter || usableH < diameter) {
    return { cols: 0, rows: 0, centers: [] };
  }
  const cols = Math.floor((usableW + gap) / (diameter + gap));
  const rows = Math.floor((usableH + gap) / (diameter + gap));
  const gridW = cols * diameter + (cols - 1) * gap;
  const gridH = rows * diameter + (rows - 1) * gap;
  const startX = (A4_WIDTH_MM - gridW) / 2 + diameter / 2;
  const startY = (A4_HEIGHT_MM - gridH) / 2 + diameter / 2;

  const centers = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      centers.push({
        x: startX + c * (diameter + gap),
        y: startY + r * (diameter + gap),
      });
    }
  }
  return { cols, rows, centers };
};

// Monta o caminho da forma (círculo ou quadrado) centrada em (cx, cy)
const tracePath = (ctx, shape, cx, cy, sizePx) => {
  ctx.beginPath();
  if (shape === "square") {
    ctx.rect(cx - sizePx / 2, cy - sizePx / 2, sizePx, sizePx);
  } else {
    ctx.arc(cx, cy, sizePx / 2, 0, Math.PI * 2);
  }
  ctx.closePath();
};

// Desenha a imagem recortada na forma. Usado no editor, na visualização e na exportação,
// garantindo que todos fiquem idênticos.
const drawImageInShape = (ctx, img, shape, cx, cy, diameterPx, transform) => {
  ctx.save();
  tracePath(ctx, shape, cx, cy, diameterPx);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  if (img) {
    ctx.clip();
    const { w, h, x, y } = getImageRect(img, cx, cy, diameterPx, transform);
    ctx.drawImage(img, x, y, w, h);
  }
  ctx.restore();
};

// Escala base = imagem "cobre" o círculo (lado menor = diâmetro), multiplicada pelo zoom.
// O deslocamento é guardado como fração do diâmetro, então funciona em qualquer resolução.
const getImageRect = (img, cx, cy, diameterPx, { zoom, offsetX, offsetY }) => {
  const base = diameterPx / Math.min(img.width, img.height);
  const w = img.width * base * zoom;
  const h = img.height * base * zoom;
  return {
    w,
    h,
    x: cx - w / 2 + offsetX * diameterPx,
    y: cy - h / 2 + offsetY * diameterPx,
  };
};

const drawSheet = (
  ctx,
  pxPerMm,
  img,
  shape,
  transform,
  layout,
  diameter,
  cutLine
) => {
  const width = A4_WIDTH_MM * pxPerMm;
  const height = A4_HEIGHT_MM * pxPerMm;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  const diameterPx = diameter * pxPerMm;
  layout.centers.forEach(({ x, y }) => {
    const cx = x * pxPerMm;
    const cy = y * pxPerMm;
    drawImageInShape(ctx, img, shape, cx, cy, diameterPx, transform);
    if (cutLine) {
      ctx.save();
      tracePath(ctx, shape, cx, cy, diameterPx);
      ctx.strokeStyle = "#bdbdbd";
      ctx.lineWidth = Math.max(1, 0.2 * pxPerMm);
      ctx.stroke();
      ctx.restore();
    }
  });
};

// Prepara o canvas para telas de alta densidade
const setupCanvas = (canvas, cssWidth, cssHeight) => {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(cssWidth * dpr);
  canvas.height = Math.round(cssHeight * dpr);
  canvas.style.width = `${cssWidth}px`;
  canvas.style.height = `${cssHeight}px`;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
};

const clampZoom = (value) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));

const PapelArroz = () => {
  const [image, setImage] = useState(null);
  const [imageUrl, setImageUrl] = useState(null);
  const [diameter, setDiameter] = useState(50);
  const [gap, setGap] = useState(5);
  const [margin, setMargin] = useState(5);
  const [cutLine, setCutLine] = useState(false);
  const [shape, setShape] = useState("circle");
  const [transform, setTransform] = useState({
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
  });
  const [exporting, setExporting] = useState(false);

  const editorRef = useRef(null);
  const previewRef = useRef(null);
  const dragRef = useRef(null);

  const diameterNum = Number(diameter) || 0;
  const gapNum = Math.max(0, Number(gap) || 0);
  const marginNum = Math.max(0, Number(margin) || 0);
  const layout = getLayout(diameterNum, gapNum, marginNum);
  const isSquare = shape === "square";
  const shapeName = isSquare ? "quadrado" : "círculo";
  const shapeNamePlural = isSquare ? "quadrados" : "círculos";

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImage(img);
      setImageUrl(url);
      setTransform({ zoom: 1, offsetX: 0, offsetY: 0 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      alert("Não consegui abrir essa imagem");
    };
    img.src = url;
  };

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  // Editor
  useEffect(() => {
    const canvas = editorRef.current;
    if (!canvas) return;
    const ctx = setupCanvas(canvas, EDITOR_SIZE, EDITOR_SIZE);
    const c = EDITOR_SIZE / 2;
    ctx.clearRect(0, 0, EDITOR_SIZE, EDITOR_SIZE);

    // Parte da imagem que fica fora da forma (só de referência)
    if (image) {
      const { w, h, x, y } = getImageRect(image, c, c, EDITOR_CIRCLE, transform);
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.drawImage(image, x, y, w, h);
      ctx.restore();
    }

    drawImageInShape(ctx, image, shape, c, c, EDITOR_CIRCLE, transform);

    // Crosshair do centro (somente no editor)
    ctx.save();
    ctx.strokeStyle = "#a467bd";
    ctx.lineWidth = 1;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(c, c - EDITOR_CIRCLE / 2);
    ctx.lineTo(c, c + EDITOR_CIRCLE / 2);
    ctx.moveTo(c - EDITOR_CIRCLE / 2, c);
    ctx.lineTo(c + EDITOR_CIRCLE / 2, c);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(c, c, 6, 0, Math.PI * 2);
    ctx.moveTo(c - 12, c);
    ctx.lineTo(c + 12, c);
    ctx.moveTo(c, c - 12);
    ctx.lineTo(c, c + 12);
    ctx.stroke();
    ctx.restore();
  }, [image, shape, transform]);

  // Visualização da folha
  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const pxPerMm = PREVIEW_WIDTH / A4_WIDTH_MM;
    const ctx = setupCanvas(
      canvas,
      PREVIEW_WIDTH,
      A4_HEIGHT_MM * pxPerMm
    );
    drawSheet(
      ctx,
      pxPerMm,
      image,
      shape,
      transform,
      layout,
      diameterNum,
      cutLine
    );
  }, [image, shape, transform, diameterNum, gapNum, marginNum, cutLine]);

  // Zoom com a roda do mouse (listener não passivo pra poder dar preventDefault)
  useEffect(() => {
    const canvas = editorRef.current;
    if (!canvas) return;
    const onWheel = (e) => {
      if (!image) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.05 : 1 / 1.05;
      setTransform((t) => ({ ...t, zoom: clampZoom(t.zoom * factor) }));
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [image]);

  // Arrastar a imagem dentro do círculo
  const handlePointerDown = (e) => {
    if (!image) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      offsetX: transform.offsetX,
      offsetY: transform.offsetY,
      // diâmetro do círculo na tela (o canvas pode estar reduzido no celular)
      circlePx:
        (e.currentTarget.getBoundingClientRect().width / EDITOR_SIZE) *
        EDITOR_CIRCLE,
    };
  };

  const handlePointerMove = (e) => {
    const drag = dragRef.current;
    if (!drag) return;
    const offsetX = drag.offsetX + (e.clientX - drag.x) / drag.circlePx;
    const offsetY = drag.offsetY + (e.clientY - drag.y) / drag.circlePx;
    setTransform((t) => ({ ...t, offsetX, offsetY }));
  };

  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const changeZoom = (factor) =>
    setTransform((t) => ({ ...t, zoom: clampZoom(t.zoom * factor) }));

  const handleExport = () => {
    if (!image || layout.centers.length === 0) return;
    setExporting(true);
    const pxPerMm = EXPORT_DPI / MM_PER_INCH;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(A4_WIDTH_MM * pxPerMm);
    canvas.height = Math.round(A4_HEIGHT_MM * pxPerMm);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    drawSheet(
      ctx,
      pxPerMm,
      image,
      shape,
      transform,
      layout,
      diameterNum,
      cutLine
    );
    canvas.toBlob((blob) => {
      setExporting(false);
      if (!blob) {
        alert("Deu ruim pra gerar a imagem");
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `papel-arroz-${shapeName}-${diameterNum}mm.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  };

  return (
    <div className="papel-arroz">
      <h1>Papel Arroz</h1>
      <p className="disclaimer">
        Nada é salvo, tudo acontece no teu navegador. Exporta em A4 a{" "}
        {EXPORT_DPI} DPI.
      </p>

      <div className="settings">
        <label className="file-input">
          {image ? "Trocar imagem" : "Escolher imagem"}
          <input type="file" accept="image/*" onChange={handleFile} />
        </label>
        <div className="shape-toggle">
          <label>Formato</label>
          <div>
            <button
              className={isSquare ? "secondary" : ""}
              onClick={() => setShape("circle")}
            >
              Círculo
            </button>
            <button
              className={isSquare ? "" : "secondary"}
              onClick={() => setShape("square")}
            >
              Quadrado
            </button>
          </div>
        </div>
        <div>
          <label>{isSquare ? "Lado" : "Diâmetro"} (mm)</label>
          <input
            type="number"
            min="1"
            step="0.5"
            value={diameter}
            onChange={(e) => setDiameter(e.target.value)}
          />
        </div>
        <div>
          <label>Distância entre {shapeNamePlural} (mm)</label>
          <input
            type="number"
            min="0"
            step="0.5"
            value={gap}
            onChange={(e) => setGap(e.target.value)}
          />
        </div>
        <div>
          <label>Margem da folha (mm)</label>
          <input
            type="number"
            min="0"
            step="0.5"
            value={margin}
            onChange={(e) => setMargin(e.target.value)}
          />
        </div>
        <label className="checkbox">
          <input
            type="checkbox"
            checked={cutLine}
            onChange={(e) => setCutLine(e.target.checked)}
          />
          Linha de corte
        </label>
      </div>

      <div className="workspace">
        <div className="editor">
          <h3>Edição</h3>
          <canvas
            ref={editorRef}
            className={image ? "draggable" : ""}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
          />
          {!image && (
            <p className="hint">Escolhe uma imagem pra começar</p>
          )}
          {image && (
            <>
              <p className="hint">
                Arrasta pra mover, roda do mouse ou slider pra zoom
              </p>
              <div className="zoom">
                <button onClick={() => changeZoom(1 / 1.1)}>−</button>
                <input
                  type="range"
                  min={MIN_ZOOM}
                  max={MAX_ZOOM}
                  step="0.01"
                  value={transform.zoom}
                  onChange={(e) =>
                    setTransform((t) => ({
                      ...t,
                      zoom: Number(e.target.value),
                    }))
                  }
                />
                <button onClick={() => changeZoom(1.1)}>+</button>
                <span>{Math.round(transform.zoom * 100)}%</span>
              </div>
              <button
                className="secondary"
                onClick={() => setTransform({ zoom: 1, offsetX: 0, offsetY: 0 })}
              >
                Centralizar / resetar
              </button>
            </>
          )}
        </div>

        <div className="preview">
          <h3>Visualização da folha</h3>
          <canvas ref={previewRef} />
          <p className="hint">
            {layout.centers.length > 0
              ? `${layout.centers.length} ${shapeNamePlural} por folha (${layout.cols} x ${layout.rows})`
              : `Nenhum ${shapeName} cabe na folha com essas medidas`}
          </p>
          <button
            disabled={!image || layout.centers.length === 0 || exporting}
            onClick={handleExport}
          >
            {exporting ? "Gerando..." : "Baixar imagem A4"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default PapelArroz;
