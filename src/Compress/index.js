import { useEffect, useRef, useState } from "react";
import {
  compressFile,
  DEFAULT_MAX_SIDE,
  EXT_BY_TYPE,
  formatBytes,
  FORMATS,
  LEVELS,
  SIZES,
} from "./compress";

const getOutputName = (name, type) => {
  const base = name.replace(/\.[^.]+$/, "");
  return `${base}-min.${EXT_BY_TYPE[type] || "img"}`;
};

const downloadBlob = (blob, name) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

let nextId = 1;

const Compress = () => {
  const [items, setItems] = useState([]);
  const [level, setLevel] = useState("lossless");
  const [format, setFormat] = useState("auto");
  const [maxSide, setMaxSide] = useState(String(DEFAULT_MAX_SIDE));
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);

  const queueRef = useRef([]);
  const runningRef = useRef(false);
  const settingsRef = useRef({ level, format, maxSide: 0 });
  const urlsRef = useRef(new Set());

  settingsRef.current = {
    level,
    format,
    maxSide: Math.max(0, Math.round(Number(maxSide) || 0)),
  };

  const updateItem = (id, changes) =>
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...changes } : item))
    );

  const createUrl = (blob) => {
    const url = URL.createObjectURL(blob);
    urlsRef.current.add(url);
    return url;
  };

  const revokeUrl = (url) => {
    if (!url) return;
    URL.revokeObjectURL(url);
    urlsRef.current.delete(url);
  };

  // Processa uma foto por vez pra não travar o navegador
  const runQueue = async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setProcessing(true);
    while (queueRef.current.length) {
      const { id, file } = queueRef.current.shift();
      updateItem(id, { status: "processing" });
      try {
        const result = await compressFile(file, settingsRef.current);
        updateItem(id, {
          status: "done",
          result,
          resultUrl: createUrl(result.blob),
        });
      } catch (err) {
        updateItem(id, {
          status: "error",
          error: err?.message || "Não consegui abrir essa imagem",
        });
      }
    }
    runningRef.current = false;
    setProcessing(false);
  };

  const enqueue = (entries) => {
    queueRef.current.push(...entries);
    runQueue();
  };

  const addFiles = (fileList) => {
    const files = Array.from(fileList || []).filter((f) =>
      f.type.startsWith("image/")
    );
    if (!files.length) return;
    const newItems = files.map((file) => ({
      id: nextId++,
      file,
      thumbUrl: createUrl(file),
      status: "pending",
      result: null,
      resultUrl: null,
    }));
    setItems((prev) => [...prev, ...newItems]);
    enqueue(newItems.map(({ id, file }) => ({ id, file })));
  };

  const handleFile = (e) => {
    addFiles(e.target.files);
    e.target.value = "";
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    addFiles(e.dataTransfer.files);
  };

  const reprocessAll = () => {
    const pendingIds = new Set(queueRef.current.map((q) => q.id));
    const toProcess = items.filter(
      (item) => !pendingIds.has(item.id) && item.status !== "processing"
    );
    const ids = new Set(toProcess.map((item) => item.id));
    toProcess.forEach((item) => revokeUrl(item.resultUrl));
    setItems((prev) =>
      prev.map((item) =>
        ids.has(item.id)
          ? { ...item, status: "pending", result: null, resultUrl: null }
          : item
      )
    );
    enqueue(toProcess.map(({ id, file }) => ({ id, file })));
  };

  const removeItem = (id) => {
    queueRef.current = queueRef.current.filter((q) => q.id !== id);
    const item = items.find((i) => i.id === id);
    if (item) {
      revokeUrl(item.thumbUrl);
      revokeUrl(item.resultUrl);
    }
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  const clearAll = () => {
    queueRef.current = [];
    items.forEach((item) => {
      revokeUrl(item.thumbUrl);
      revokeUrl(item.resultUrl);
    });
    setItems([]);
  };

  const downloadItem = (item) =>
    downloadBlob(item.result.blob, getOutputName(item.file.name, item.result.type));

  // Baixa uma por uma com um intervalo, senão o navegador bloqueia
  const downloadAll = () => {
    items
      .filter((item) => item.status === "done")
      .forEach((item, index) => setTimeout(() => downloadItem(item), index * 300));
  };

  useEffect(() => {
    const urls = urlsRef.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const done = items.filter((item) => item.status === "done");
  const totalBefore = done.reduce((sum, item) => sum + item.file.size, 0);
  const totalAfter = done.reduce((sum, item) => sum + item.result.blob.size, 0);
  const totalSaved = totalBefore ? 1 - totalAfter / totalBefore : 0;

  return (
    <div className="compress">
      <h1>Compress</h1>
      <p className="disclaimer">
        Nada é enviado pra lugar nenhum, tudo acontece no teu navegador. Os
        metadados (EXIF, GPS) são removidos.
      </p>

      <div className="settings">
        <div className="toggle">
          <label>Compressão</label>
          <div>
            {Object.entries(LEVELS).map(([key, { label }]) => (
              <button
                key={key}
                className={level === key ? "" : "secondary"}
                onClick={() => setLevel(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="toggle">
          <label>Formato</label>
          <div>
            {Object.entries(FORMATS).map(([key, { label }]) => (
              <button
                key={key}
                className={format === key ? "" : "secondary"}
                onClick={() => setFormat(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="toggle">
          <label>Lado maior máximo (px)</label>
          <div>
            {SIZES.map((size) => (
              <button
                key={size}
                className={settingsRef.current.maxSide === size ? "" : "secondary"}
                onClick={() => setMaxSide(size ? String(size) : "")}
              >
                {size || "Original"}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label>Ou outro tamanho (px)</label>
          <input
            type="number"
            min="0"
            step="1"
            placeholder="Original"
            value={maxSide}
            onChange={(e) => setMaxSide(e.target.value)}
          />
        </div>
        {items.length > 0 && (
          <button
            className="secondary"
            disabled={processing}
            onClick={reprocessAll}
          >
            Aplicar nas fotos
          </button>
        )}
      </div>

      <label
        className={`dropzone ${dragging ? "dragging" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        <input type="file" accept="image/*" multiple onChange={handleFile} />
        <span>Arrasta as fotos aqui ou clica pra escolher</span>
        <span className="hint">
          {LEVELS[level].label}: similaridade mínima de{" "}
          {(LEVELS[level].target * 100).toFixed(0)}% com a original
        </span>
      </label>

      {items.length > 0 && (
        <>
          <div className="summary">
            <span>
              {done.length}/{items.length} prontas
              {done.length > 0 &&
                ` · ${formatBytes(totalBefore)} → ${formatBytes(totalAfter)} (−${Math.round(
                  totalSaved * 100
                )}%)`}
            </span>
            <div>
              <button disabled={!done.length} onClick={downloadAll}>
                Baixar todas
              </button>
              <button className="secondary" onClick={clearAll}>
                Limpar
              </button>
            </div>
          </div>

          <div className="files">
            {items.map((item) => {
              const { result } = item;
              const saved = result ? 1 - result.blob.size / item.file.size : 0;
              return (
                <div className="file" key={item.id}>
                  <img src={item.resultUrl || item.thumbUrl} alt={item.file.name} />
                  <div className="info">
                    <strong title={item.file.name}>{item.file.name}</strong>
                    {item.status === "pending" && (
                      <span className="hint">Na fila...</span>
                    )}
                    {item.status === "processing" && (
                      <span className="hint">Comprimindo...</span>
                    )}
                    {item.status === "error" && (
                      <span className="error">{item.error}</span>
                    )}
                    {item.status === "done" && (
                      <>
                        <span>
                          {formatBytes(item.file.size)} →{" "}
                          {formatBytes(result.blob.size)}{" "}
                          <b className={saved > 0 ? "saved" : ""}>
                            {result.unchanged
                              ? "já estava otimizada"
                              : `−${Math.round(saved * 100)}%`}
                          </b>
                        </span>
                        <span className="hint">
                          {result.width}x{result.height} ·{" "}
                          {EXT_BY_TYPE[result.type]?.toUpperCase()}
                          {result.quality !== null &&
                            ` · qualidade ${Math.round(result.quality * 100)}%`}{" "}
                          · similaridade {(result.score * 100).toFixed(1)}%
                        </span>
                      </>
                    )}
                  </div>
                  <div className="actions">
                    <button
                      disabled={item.status !== "done"}
                      onClick={() => downloadItem(item)}
                    >
                      Baixar
                    </button>
                    <button
                      className="secondary"
                      onClick={() => removeItem(item.id)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

export default Compress;
