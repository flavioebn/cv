import React from "react";
import arrowLeft from "../assets/icons/arrow-left.svg";
import arrowRight from "../assets/icons/arrow-right.svg";
import downloadIcon from "../assets/icons/download.svg";
import rotateIcon from "../assets/icons/rotate-left-solid.svg";

// Desenha a imagem girada num canvas e devolve um JPEG (rotation em graus, múltiplo de 90)
const getRotatedBlob = (src, rotation) =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const sideways = rotation % 180 !== 0;
      const canvas = document.createElement("canvas");
      canvas.width = sideways ? image.naturalHeight : image.naturalWidth;
      canvas.height = sideways ? image.naturalWidth : image.naturalHeight;
      const ctx = canvas.getContext("2d");
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((rotation * Math.PI) / 180);
      ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("toBlob falhou"))),
        "image/jpeg",
        0.95
      );
    };
    image.onerror = reject;
    image.src = src;
  });

const ImageViewer = ({ img, downloadable = false, rotatable = false }) => {
  const [open, setOpen] = React.useState(false);
  const [idx, setIdx] = React.useState(0);
  const [image, setImage] = React.useState();
  const [rotation, setRotation] = React.useState(0);

  // Cada foto abre sem rotação
  React.useEffect(() => {
    setRotation(0);
  }, [idx, open]);

  // Add keyboard navigation
  React.useEffect(() => {
    const next = () => {
      let newIndex;
      if (idx === img.images.length - 1) {
        newIndex = 0;
      } else {
        newIndex = idx + 1;
      }
      setIdx(newIndex);
      setImage(img.images[newIndex]);
    };

    const previous = () => {
      let newIndex;
      if (idx === 0) {
        newIndex = img.images.length - 1;
      } else {
        newIndex = idx - 1;
      }
      setIdx(newIndex);
      setImage(img.images[newIndex]);
    };

    const handleKeyDown = (event) => {
      if (!open) return;

      if (event.key === "ArrowRight") {
        next();
      } else if (event.key === "ArrowLeft") {
        previous();
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, idx, img.images]);

  const handleImage = (i) => {
    setIdx(i);
    setImage(img.images[i]);
    setOpen(true);
  };

  const nextImage = () => {
    let newIndex;
    if (idx === img.images.length - 1) {
      newIndex = 0;
    } else {
      newIndex = idx + 1;
    }
    setIdx(newIndex);
    setImage(img.images[newIndex]);
  };

  const previousImage = () => {
    let newIndex;
    if (idx === 0) {
      newIndex = img.images.length - 1;
    } else {
      newIndex = idx - 1;
    }
    setIdx(newIndex);
    setImage(img.images[newIndex]);
  };

  const rotate = (degrees) => setRotation((r) => (r + degrees + 360) % 360);

  const triggerDownload = (href) => {
    const link = document.createElement("a");
    link.href = href;
    link.download = `nacho-cia-photo-${idx + 1}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownload = async () => {
    if (!image) return;
    if (rotation === 0) {
      triggerDownload(image);
      return;
    }
    try {
      const blob = await getRotatedBlob(image, rotation);
      const url = URL.createObjectURL(blob);
      triggerDownload(url);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      alert("Não consegui gerar a foto girada");
    }
  };

  const sideways = rotation % 180 !== 0;

  const RenderImages = () => {
    if (!img.images || img.images.length === 0) return null;

    return img.images.map((imageUrl, index) => {
      return (
        <img
          key={index}
          className="thumb"
          onClick={() => handleImage(index)}
          src={imageUrl}
          alt={` ${index + 1}`}
        />
      );
    });
  };

  return (
    <>
      {open && (
        <div className="image-fs-container">
          <img
            src={image}
            alt={`fullscreen ${idx + 1}`}
            style={
              rotation
                ? {
                    transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                    // Girada de lado, a largura vira altura na tela
                    maxWidth: sideways ? "85vh" : undefined,
                    maxHeight: sideways ? "85vw" : undefined,
                  }
                : undefined
            }
          />
          <button onClick={nextImage} className="right">
            <img src={arrowRight} alt="right-arrow" />
          </button>
          <button onClick={previousImage} className="left">
            <img src={arrowLeft} alt="left-arrow" />
          </button>
          {rotatable && (
            <>
              <button
                className="action-button rotate-left"
                title="Girar para a esquerda"
                onClick={() => rotate(-90)}
              >
                <img src={rotateIcon} alt="rotate-left-icon" />
              </button>
              <button
                className="action-button rotate-right"
                title="Girar para a direita"
                onClick={() => rotate(90)}
              >
                <img src={rotateIcon} alt="rotate-right-icon" />
              </button>
            </>
          )}
          {downloadable && (
            <button
              className="action-button download-button"
              title="Baixar"
              onClick={handleDownload}
            >
              <img
                src={downloadIcon}
                alt="download-icon"
                className="download-icon"
              />
            </button>
          )}

          <div onClick={() => setOpen(false)} className="image-background" />
        </div>
      )}
      <RenderImages />
    </>
  );
};

export default ImageViewer;
