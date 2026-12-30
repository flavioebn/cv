import { useEffect } from "react";

// Para onde o QR code manda. Troque aqui e faça o deploy.
// Aceita uma página do site (ex: "/mamadeiros") ou uma URL completa
// (ex: "https://instagram.com/usuario", sempre com o https://).
const DESTINO = "https://flavioebn.com/nachoecia";

function QrRedirect() {
  useEffect(() => {
    // replace: o botão "voltar" não cai de novo no redirecionamento
    window.location.replace(DESTINO);
  }, []);

  return (
    <p style={{ padding: 24, textAlign: "center" }}>
      Redirecionando... <a href={DESTINO}>Clique aqui se não abrir</a>
    </p>
  );
}

export default QrRedirect;
